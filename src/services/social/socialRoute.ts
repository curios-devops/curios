// How strongly Auto saw social intent (classify-intent's `social` predicate):
//   ≥ 0.5  → the Social page;
//   ≥ 0.25 → Search, with the Social tab (asked in the background, shown only if it finds posts);
//   below  → nothing social, so ordinary searches never call the social providers.
export const SOCIAL_PAGE_THRESHOLD = 0.5;
export const SOCIAL_TAB_THRESHOLD = 0.25;

export function socialLevel(probability: number | null | undefined): 'page' | 'tab' | null {
  const p = probability ?? 0;
  return p >= SOCIAL_PAGE_THRESHOLD ? 'page' : p >= SOCIAL_TAB_THRESHOLD ? 'tab' : null;
}
