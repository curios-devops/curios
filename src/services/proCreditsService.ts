// proCreditsService — the SINGLE authority for credit decisions (v2, 2026-12-06).
//
// No feature implements its own credit logic. This service owns tier resolution, the credit
// state (what is left today, this week, this month, plus purchased credits) and spending.
//
// Storage:
//   guest      → localStorage (no account), GUEST_PLAN limits, counted per local day/week/month
//   free / pro → the database: spend_credits(amount) spends the plan allowance first, then the
//                purchased credits, all or nothing. amount 0 reads the state. The browser can't
//                write these columns (trigger protect_credit_columns).
// When a signed-in user with auto-recharge runs out, credits-recharge buys one more pack with
// the saved card and the spend is tried once more.

import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase.ts';
import type { Subscription } from '../hooks/useSubscription.ts';
import { GUEST_PLAN, FREE_PLAN_FALLBACK, WARNING_SHARE, type PlanLimits } from '../config/proCredits.ts';

export type ProTier = 'guest' | 'free' | 'pro';
export type BatteryLevel = 'full' | 'medium' | 'low' | 'empty';
export type WarningState = 'none' | 'warning' | 'exhausted';

export interface CreditState {
  tier: ProTier;
  /** Credits usable right now: what the plan still allows today + purchased credits. */
  remaining: number;
  /** The plan's daily allowance (the indicator's full scale). */
  max: number;
  /** Plan allowance left today (the smallest of day, week and month). */
  planLeft: number;
  dayLeft: number;
  weekLeft: number;
  monthLeft: number;
  limits: PlanLimits;
  /** Bought credits: never expire, spent after the plan allowance. */
  purchased: number;
  autoRecharge: boolean;
  /** A card is saved from a pack purchase, so auto-recharge can be switched on. */
  canRecharge: boolean;
  warning: WarningState;
  battery: BatteryLevel;
  canUse: boolean;
}

const GUEST_STORAGE_KEY = 'curios_credits_guest_v2';

// ── Local periods (guests): the user's own midnight, Monday weeks, calendar months ─────────
const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function weekKey(d: Date): string {
  const monday = new Date(d);
  monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dayKey(monday);
}
const monthKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

// ── Pure derivations ─────────────────────────────────────────────────────────

/** Resolve the user's tier. Subscription is the source of truth for Pro. */
export function getUserTier(session: Session | null, subscription: Subscription | null): ProTier {
  if (subscription?.isActive) return 'pro';
  if (session?.user) return 'free';
  return 'guest';
}

export function getWarningState(remaining: number, daily: number): WarningState {
  if (remaining <= 0) return 'exhausted';
  if (remaining <= Math.floor(daily * WARNING_SHARE)) return 'warning';
  return 'none';
}

export function getBatteryState(remaining: number, max: number): BatteryLevel {
  if (remaining <= 0 || max <= 0) return 'empty';
  const ratio = remaining / max;
  if (ratio > 0.5) return 'full';
  if (ratio > 0.2) return 'medium';
  return 'low';
}

export interface RawState {
  tier: ProTier;
  limits: PlanLimits;
  dayLeft: number;
  weekLeft: number;
  monthLeft: number;
  purchased: number;
  autoRecharge?: boolean;
  canRecharge?: boolean;
}

export function toState(r: RawState): CreditState {
  const planLeft = Math.max(0, Math.min(r.dayLeft, r.weekLeft, r.monthLeft));
  const purchased = Math.max(0, r.purchased);
  const remaining = planLeft + purchased;
  return {
    tier: r.tier,
    remaining,
    max: r.limits.daily,
    planLeft,
    dayLeft: Math.max(0, r.dayLeft),
    weekLeft: Math.max(0, r.weekLeft),
    monthLeft: Math.max(0, r.monthLeft),
    limits: r.limits,
    purchased,
    autoRecharge: !!r.autoRecharge,
    canRecharge: !!r.canRecharge,
    warning: getWarningState(remaining, r.limits.daily),
    battery: getBatteryState(remaining, r.limits.daily),
    canUse: remaining > 0,
  };
}

/** The state shown before the real one has loaded: a full allowance for the tier. */
export function initialState(tier: ProTier): CreditState {
  const limits = tier === 'guest' ? GUEST_PLAN : FREE_PLAN_FALLBACK;
  return toState({ tier, limits, dayLeft: limits.daily, weekLeft: limits.weekly, monthLeft: limits.monthly, purchased: 0 });
}

// ── Guests (localStorage) ────────────────────────────────────────────────────
interface GuestRecord { day: string; dayUsed: number; week: string; weekUsed: number; month: string; monthUsed: number }

function readGuest(now = new Date()): GuestRecord {
  let r: Partial<GuestRecord> = {};
  try { r = JSON.parse(localStorage.getItem(GUEST_STORAGE_KEY) || '{}'); } catch { /* fresh record */ }
  const d = dayKey(now), w = weekKey(now), m = monthKey(now);
  return {
    day: d, dayUsed: r.day === d ? r.dayUsed ?? 0 : 0,
    week: w, weekUsed: r.week === w ? r.weekUsed ?? 0 : 0,
    month: m, monthUsed: r.month === m ? r.monthUsed ?? 0 : 0,
  };
}

const guestState = (g: GuestRecord) => toState({
  tier: 'guest', limits: GUEST_PLAN, purchased: 0,
  dayLeft: GUEST_PLAN.daily - g.dayUsed, weekLeft: GUEST_PLAN.weekly - g.weekUsed, monthLeft: GUEST_PLAN.monthly - g.monthUsed,
});

/** Spend `amount` guest credits on this device; all or nothing. */
export function spendGuest(amount: number, now = new Date()): { ok: boolean; state: CreditState } {
  const g = readGuest(now);
  const state = guestState(g);
  if (amount > state.remaining) return { ok: false, state };
  const next = { ...g, dayUsed: g.dayUsed + amount, weekUsed: g.weekUsed + amount, monthUsed: g.monthUsed + amount };
  try { localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
  return { ok: true, state: guestState(next) };
}

// ── Signed-in users (spend_credits RPC) ──────────────────────────────────────
interface SpendRow {
  ok: boolean; tier: 'free' | 'pro'; daily: number; weekly: number; monthly: number;
  day_left: number; week_left: number; month_left: number; purchased: number;
  auto_recharge: boolean; can_recharge: boolean;
}

const fromRow = (r: SpendRow) => toState({
  tier: r.tier, limits: { daily: r.daily, weekly: r.weekly, monthly: r.monthly },
  dayLeft: r.day_left, weekLeft: r.week_left, monthLeft: r.month_left, purchased: r.purchased,
  autoRecharge: r.auto_recharge, canRecharge: r.can_recharge,
});

async function rpcSpend(amount: number): Promise<{ ok: boolean; state: CreditState } | null> {
  const { data, error } = await supabase.rpc('spend_credits', { amount });
  if (error || !data) { console.warn('spend_credits failed', error); return null; }
  const row = data as SpendRow;
  return { ok: row.ok, state: fromRow(row) };
}

/** Read the current credit state. */
export async function getCreditState(tier: ProTier, session: Session | null): Promise<CreditState> {
  if (tier === 'guest' || !session?.user) return guestState(readGuest());
  return (await rpcSpend(0))?.state ?? initialState(tier);
}

/**
 * Spend `amount` credits (all or nothing). For a signed-in user with auto-recharge on, running
 * out buys one more pack and tries once more. A database error lets the action through (the
 * credit system must never block the product when it is the one failing).
 */
export async function spendCredits(
  tier: ProTier,
  session: Session | null,
  amount: number,
  current: CreditState,
): Promise<{ ok: boolean; state: CreditState }> {
  if (amount <= 0) return { ok: true, state: current };
  if (tier === 'guest' || !session?.user) return spendGuest(amount);

  const first = await rpcSpend(amount);
  if (!first) return { ok: true, state: current };
  if (first.ok || !first.state.autoRecharge) return first;

  const { data } = await supabase.functions.invoke('credits-recharge', { body: {} });
  if (!(data as { recharged?: boolean } | null)?.recharged) {
    // Fresh state (the failed recharge may have switched auto-recharge off), still refused.
    return { ok: false, state: (await rpcSpend(0))?.state ?? first.state };
  }
  return (await rpcSpend(amount)) ?? first;
}

/** Switch auto-recharge on or off (on needs a card saved by an earlier pack purchase). */
export async function setAutoRecharge(enabled: boolean): Promise<boolean> {
  const { data, error } = await supabase.rpc('set_auto_recharge', { enabled });
  if (error) throw error;
  return !!data;
}

/** After a pack checkout: have the server verify the Stripe session and add its credits once. */
export async function claimCreditPack(checkoutSessionId: string): Promise<boolean> {
  const { data, error } = await supabase.functions.invoke('credits-claim', { body: { sessionId: checkoutSessionId } });
  if (error) { console.warn('credits-claim failed', error); return false; }
  return !!(data as { claimed?: boolean } | null)?.claimed;
}
