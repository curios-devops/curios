import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Session } from '@supabase/supabase-js';

// In-memory localStorage so the guest path runs exactly as in the browser.
const store = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = globalThis;
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
} as Storage;

// spend_credits / credits-recharge stand-ins: `db` plays the server's all-or-nothing rule.
const db = { dayLeft: 50, weekLeft: 250, monthLeft: 1000, purchased: 0, autoRecharge: false, rechargeWorks: false };
const calls: string[] = [];
const row = (ok: boolean) => ({
  ok, tier: 'free', daily: 50, weekly: 250, monthly: 1000,
  day_left: db.dayLeft, week_left: db.weekLeft, month_left: db.monthLeft,
  purchased: db.purchased, auto_recharge: db.autoRecharge, can_recharge: db.autoRecharge,
});
vi.mock('../lib/supabase.ts', () => ({
  supabase: {
    rpc: async (_fn: string, { amount }: { amount: number }) => {
      calls.push(`spend ${amount}`);
      const plan = Math.min(db.dayLeft, db.weekLeft, db.monthLeft);
      const fromPlan = Math.min(amount, plan);
      if (amount - fromPlan > db.purchased) return { data: row(false), error: null };
      db.dayLeft -= fromPlan; db.weekLeft -= fromPlan; db.monthLeft -= fromPlan; db.purchased -= amount - fromPlan;
      return { data: row(true), error: null };
    },
    functions: {
      invoke: async () => {
        calls.push('recharge');
        if (db.rechargeWorks) db.purchased += 10000;
        return { data: { recharged: db.rechargeWorks } };
      },
    },
  },
}));

import { getUserTier, getCreditState, spendCredits, spendGuest, toState, initialState } from './proCreditsService.ts';
import { videoCost, audioCost, GUEST_PLAN } from '../config/proCredits.ts';

const session = { user: { id: 'u1' } } as unknown as Session;

beforeEach(() => {
  store.clear();
  calls.length = 0;
  Object.assign(db, { dayLeft: 50, weekLeft: 250, monthLeft: 1000, purchased: 0, autoRecharge: false, rechargeWorks: false });
});

describe('what things cost (the user\'s price list: action 1, avatar/audio 1 per 5 s, video 1 per 2 s)', () => {
  it('a 6–10 s generated video costs one credit per started 2 seconds', () => {
    expect(videoCost(2)).toBe(1);
    expect(videoCost(5)).toBe(3);
    expect(videoCost(6)).toBe(3);
    expect(videoCost(10)).toBe(5);
  });
  it('a one-minute song costs 12; a few seconds of audio still cost one', () => {
    expect(audioCost(60)).toBe(12);
    expect(audioCost(3)).toBe(1);
  });
});

describe('tier', () => {
  it('Pro comes from the subscription; an account without one is free; no account is a guest', () => {
    expect(getUserTier(session, { isActive: true } as never)).toBe('pro');
    expect(getUserTier(session, null)).toBe('free');
    expect(getUserTier(null, null)).toBe('guest');
  });
});

describe('the usable balance is the tightest of day / week / month, plus purchased credits', () => {
  it('a week nearly spent caps the day even when the day is untouched', () => {
    const s = toState({ tier: 'free', limits: { daily: 50, weekly: 250, monthly: 1000 }, dayLeft: 50, weekLeft: 7, monthLeft: 900, purchased: 0 });
    expect(s.remaining).toBe(7);
    expect(s.warning).toBe('warning');
  });
  it('purchased credits keep a user going after the plan runs out', () => {
    const s = toState({ tier: 'free', limits: { daily: 50, weekly: 250, monthly: 1000 }, dayLeft: 0, weekLeft: 200, monthLeft: 900, purchased: 300 });
    expect(s.planLeft).toBe(0);
    expect(s.remaining).toBe(300);
    expect(s.canUse).toBe(true);
  });
});

describe('guests (counted on the device)', () => {
  it('10 a day: the 11th credit is refused and nothing is taken', () => {
    expect(spendGuest(9).ok).toBe(true);
    expect(spendGuest(2).ok).toBe(false); // all or nothing
    const last = spendGuest(1);
    expect(last.ok).toBe(true);
    expect(last.state.remaining).toBe(0);
  });
  it('a new day refills the day, but the week (25) still caps it', () => {
    const mon = new Date(2026, 11, 7, 10), tue = new Date(2026, 11, 8, 10), wed = new Date(2026, 11, 9, 10);
    expect(spendGuest(10, mon).ok).toBe(true);
    expect(spendGuest(10, tue).ok).toBe(true);
    const w = spendGuest(0, wed).state;
    expect(w.dayLeft).toBe(GUEST_PLAN.daily);
    expect(w.remaining).toBe(5);
  });
  it('a new week starts on Monday', () => {
    const sun = new Date(2026, 11, 13, 10), mon = new Date(2026, 11, 14, 10);
    spendGuest(10, new Date(2026, 11, 11, 10)); spendGuest(10, new Date(2026, 11, 12, 10)); spendGuest(5, sun);
    expect(spendGuest(0, sun).state.remaining).toBe(0);
    expect(spendGuest(0, mon).state.remaining).toBe(10);
  });
});

describe('signed-in users (spend_credits on the server)', () => {
  it('reads the state without spending', async () => {
    const s = await getCreditState('free', session);
    expect(calls).toEqual(['spend 0']);
    expect(s.remaining).toBe(50);
  });
  it('spends the plan, then refuses what the plan and purchases cannot cover', async () => {
    const cur = initialState('free');
    expect((await spendCredits('free', session, 48, cur)).ok).toBe(true);
    const r = await spendCredits('free', session, 6, cur);
    expect(r.ok).toBe(false);
    expect(r.state.remaining).toBe(2);
  });
  it('out of credits with auto-recharge: buys a pack and tries once more', async () => {
    Object.assign(db, { dayLeft: 0, autoRecharge: true, rechargeWorks: true });
    const r = await spendCredits('free', session, 6, initialState('free'));
    expect(calls).toEqual(['spend 6', 'recharge', 'spend 6']);
    expect(r.ok).toBe(true);
    expect(r.state.purchased).toBe(9994);
  });
  it('a failed recharge (card declined) refuses the action, no second spend', async () => {
    Object.assign(db, { dayLeft: 0, autoRecharge: true, rechargeWorks: false });
    const r = await spendCredits('free', session, 6, initialState('free'));
    expect(r.ok).toBe(false);
    expect(calls).toEqual(['spend 6', 'recharge', 'spend 0']);
  });
});
