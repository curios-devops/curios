// Narrator voice for "Listen" and videos (ElevenLabs). Same storage pattern as Character prefs:
// localStorage for everyone + the account (auth user_metadata) for signed-in users,
// so the chosen narrator follows them across devices. Default: "Same as avatar" — the avatar's own
// ElevenLabs voice when it has one of ours, else a narrator of the avatar's gender (Mia → Sarah).

import type { User } from '@supabase/supabase-js';
import { supabase } from '../../../lib/supabase';
import { VOICES } from '../../character/voices';
import { loadPrefs, type CharacterPrefs } from '../../character/characterPrefs';
import { findCharacter } from '../../character/characterCatalog';
import { findHalfBody } from '../../character/halfBodyCatalog';

const KEY = 'curios_narrator_voice';

// Narration-friendly subset of the ElevenLabs premade voices we already use.
const NARRATOR_IDS = [
  'EXAVITQu4vr4xnSDxMaL', // Sarah — default
  'Xb7hH8MSUJpSbSDYk0k2', // Alice
  'pFZP5JQG7iQjIQuC4Bku', // Lily
  'JBFqnCBsd6RMkjVDRZzb', // George
  'iP95p4xoKVk53GoZ742B', // Chris
  'bIHbv24MWmeRgasZH58o', // Will
];
export const NARRATOR_VOICES = NARRATOR_IDS.map((id) => VOICES.find((v) => v.id === id)!).filter(Boolean);
export const DEFAULT_NARRATOR_VOICE = NARRATOR_IDS[0];
/** The narrator follows the avatar picked in Settings. */
export const SAME_AS_AVATAR = 'avatar';
const NARRATOR_BY_GENDER = { female: 'EXAVITQu4vr4xnSDxMaL', male: 'JBFqnCBsd6RMkjVDRZzb' } as const; // Sarah, George

const valid = (id: unknown): id is string => typeof id === 'string' && NARRATOR_IDS.includes(id);

/** The avatar's narrator: its own ElevenLabs voice when that's one of the narrators (full-body
 *  presenters speak with ours), else the narrator of its gender (Anam and Nuance voices aren't
 *  narrators: Mia → Sarah). Always one of NARRATOR_VOICES, so every narrator menu can show it. */
export function narratorForAvatar(prefs: CharacterPrefs): string {
  if (prefs.body === 'full') {
    const voice = findCharacter(prefs.fullId).voiceId;
    return valid(voice) ? voice : NARRATOR_BY_GENDER[narratorGender(voice)];
  }
  return NARRATOR_BY_GENDER[findHalfBody(prefs.halfId).gender];
}

/** What Settings shows: a narrator's id, or SAME_AS_AVATAR (the default). */
export function loadNarratorChoice(user: User | null | undefined): string {
  const fromAccount = user?.user_metadata?.narrator_voice;
  if (valid(fromAccount) || fromAccount === SAME_AS_AVATAR) return fromAccount;
  try {
    const local = localStorage.getItem(KEY);
    if (valid(local)) return local;
  } catch { /* storage blocked */ }
  return SAME_AS_AVATAR;
}

/** The ElevenLabs voice to narrate with: the chosen narrator, or the avatar's. */
export function loadNarratorVoice(user: User | null | undefined): string {
  const choice = loadNarratorChoice(user);
  return choice === SAME_AS_AVATAR ? narratorForAvatar(loadPrefs(user)) : choice;
}

export function saveNarratorVoice(voiceId: string, user: User | null | undefined) {
  if (!valid(voiceId) && voiceId !== SAME_AS_AVATAR) return;
  try { localStorage.setItem(KEY, voiceId); } catch { /* storage blocked */ }
  if (user) void supabase.auth.updateUser({ data: { narrator_voice: voiceId } }).then(undefined, () => undefined);
}

export function narratorGender(voiceId: string): 'female' | 'male' {
  return VOICES.find((v) => v.id === voiceId)?.gender === 'male' ? 'male' : 'female';
}
