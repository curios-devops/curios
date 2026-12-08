// The listener heard someone talking (or they picked the Avatar): get the Avatar page and its
// presenter ready while they finish, so the answer comes with less wait. Loads the page's code
// and, for an Anam presenter, asks for its session token (free; no talk time is spent until live).

import type { User } from '@supabase/supabase-js';
import { loadPrefs } from './characterPrefs';
import { findHalfBody } from './halfBodyCatalog';

let warmed = false;

export function prefetchPresenter(user: User | null | undefined) {
  if (warmed) return;
  warmed = true;
  setTimeout(() => { warmed = false; }, 30_000);
  void import('./pages/CharacterResults.tsx').catch(() => undefined);
  const prefs = loadPrefs(user);
  if (prefs.body !== 'half') return;
  const preset = findHalfBody(prefs.halfId);
  if (preset.engine === 'anam') void import('./anamSession').then((m) => m.prefetchAnamToken(preset)).catch(() => undefined);
}
