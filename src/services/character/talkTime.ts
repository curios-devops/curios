// Daily talk time with a presenter (server-enforced in the character-session function, UTC day):
// guests 1 minute, free accounts 3, Pro or a credit pack 10. A presenter only starts while time is
// left; while one is live the page spends it in ticks of TICK_SECONDS.

import { supabase } from '../../lib/supabase';

export type TalkPlan = 'guest' | 'free' | 'plus';
export const TICK_SECONDS = 10;

/** Today's talk time is used up. */
export class DailyLimitError extends Error {
  constructor(public plan: TalkPlan) { super('daily_limit'); }
}

/** character-session, with its 429 daily_limit turned into DailyLimitError. */
export async function invokeCharacter<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('character-session', { body });
  if (!error) return data as T;
  const res = (error as { context?: Response }).context;
  const detail = res && typeof res.json === 'function' ? await res.clone().json().catch(() => null) : null;
  if (detail?.error === 'daily_limit') throw new DailyLimitError(detail.plan ?? 'guest');
  throw new Error(detail?.error || error.message || 'The presenter could not start');
}

export interface TalkTime { plan: TalkPlan; secondsLeft: number; allowed?: boolean; engines?: { anam: boolean; nuance: boolean } }

/** Seconds left today (spends nothing). */
export const peekTalkTime = () => invokeCharacter<TalkTime>({ action: 'avatar-time' });

/** Spend the next TICK_SECONDS of talk; allowed=false once today's time is gone. */
export const tickTalkTime = () => invokeCharacter<TalkTime>({ action: 'avatar-time', tick: true });

/** What the presenter says when today's time is over, by plan (translation keys). */
export const LIMIT_KEYS: Record<TalkPlan, string> = {
  guest: 'charLimitGuest',
  free: 'charLimitFree',
  plus: 'charLimitPlus',
};
