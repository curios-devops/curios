// Credits (v2, 2026-12-06): what each thing costs and the guest allowance. Signed-in plans
// (free / pro) live in the database table credit_plans and are enforced by spend_credits();
// guests are counted on the device, with the guest row of that table copied here.
//
// One credit per action. Media that runs is charged by its length: avatar and audio (songs,
// Listen) one credit per 10 seconds, generated video one per 5 seconds. Plain searches are free.

export interface PlanLimits {
  monthly: number;
  weekly: number;
  daily: number;
}

/** Guests: same numbers as credit_plans 'guest' (supabase/migrations/20261206120000_credits_v2.sql). */
export const GUEST_PLAN: PlanLimits = { monthly: 100, weekly: 25, daily: 10 };

/** Used until the database answers (and if it can't): the free plan of credit_plans. */
export const FREE_PLAN_FALLBACK: PlanLimits = { monthly: 1000, weekly: 250, daily: 50 };

export const CREDIT_COSTS = {
  action: 1,
  avatarSecondsPerCredit: 10,
  audioSecondsPerCredit: 10,
  videoSecondsPerCredit: 5,
};

/** Credits for `seconds` of media at `perCredit` seconds a credit (never less than one). */
const bySeconds = (seconds: number, perCredit: number) => Math.max(1, Math.ceil(seconds / perCredit));

export const videoCost = (seconds: number) => bySeconds(seconds, CREDIT_COSTS.videoSecondsPerCredit);
export const audioCost = (seconds: number) => bySeconds(seconds, CREDIT_COSTS.audioSecondsPerCredit);

/** Below this share of the daily allowance the indicator turns to its warning colour. */
export const WARNING_SHARE = 0.2;
