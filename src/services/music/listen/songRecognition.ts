// Song recognition client — posts a few seconds of mic audio to the song-recognize edge function
// (Apify's Shazam actor) and says which Music page to open for the song it heard.
import { supabase } from '../../../lib/supabase.ts';

export interface HeardSong {
  title: string;
  artist: string;
  album: string | null;
  year: string | null;
  genre: string | null;
  coverUrl: string | null;
  isrc: string | null;
  shazamKey: string | null;
  appleMusicUrl: string | null;
  previewUrl: string | null;
  /** Where in the song the clip plays. */
  offsetSec: number | null;
}

export type Recognition =
  | { status: 'found'; song: HeardSong }
  | { status: 'missed' }
  | { status: 'limit'; signIn: boolean }
  | { status: 'error' };

/** When the listener sends what it has heard so far: a quick try, then the full clip (a miss is free). */
export const TRY_AT_MS = [6000, 12000] as const;

/** Never throws: a dropped connection is an 'error' the listener can offer to retry. */
export async function recognizeSong(clip: Blob): Promise<Recognition> {
  const { data, error } = await supabase.functions.invoke('song-recognize', {
    body: clip,
    headers: { 'x-audio-type': clip.type || 'audio/webm' },
  }).catch(() => ({ data: null, error: new Error('network') }));
  if (error) {
    // The function's own error code (sign_in_required, daily_limit…) travels in the response body;
    // a network failure has no response.
    const ctx = (error as { context?: unknown }).context;
    const code = String(((ctx instanceof Response ? await ctx.json().catch(() => null) : null) as { error?: unknown } | null)?.error ?? '');
    return code === 'sign_in_required' || code === 'daily_limit' ? { status: 'limit', signIn: code === 'sign_in_required' } : { status: 'error' };
  }
  return data?.found ? { status: 'found', song: data.song as HeardSong } : { status: 'missed' };
}

/** The Music page for exactly this song (kind + artist + title, no free-text guessing), with the album and year it was heard from. */
export function songPage(song: Pick<HeardSong, 'title' | 'artist' | 'album' | 'year'>): string {
  const p = new URLSearchParams({ q: `${song.title} ${song.artist}`, kind: 'track', artist: song.artist, title: song.title });
  if (song.album) p.set('album', song.album);
  if (song.year) p.set('year', song.year);
  return `/music-results?${p}`;
}

/** Speech-to-text marks sounds in brackets ("(music)", "[Música]"), and Whisper makes up a subtitle
 *  credit for noise: neither is words anyone said. Quotes around the whole line (detecting the
 *  language, it sometimes adds them) go too. */
export function spokenWords(text: string): string {
  const said = text.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^["“”«»']+|["“”«»']+$/g, '').trim();
  return /amara\.org/i.test(said) ? '' : said;
}

/** What listening in Auto opens: the song if one was recognized (lyrics are words too), else the
 *  Character with what the person said as their first line, else nothing (the listener just closes). */
export function heardPage(song: HeardSong | null, transcript: string): string | null {
  if (song) return songPage(song);
  const said = spokenWords(transcript);
  return said ? `/character?q=${encodeURIComponent(said)}` : null;
}

/** Loudness readings (RMS) the listener takes, one every LEVEL_MS. */
export const LEVEL_MS = 100;

/**
 * Someone talking, from the last ~2.5 s of loudness: speech comes in syllables and words, so it
 * keeps dipping to near-quiet between them (several times a second); a song holds its sound.
 * Needs real sound too (not a quiet room).
 */
export function speechLikely(levels: number[]): boolean {
  const recent = levels.slice(-25);
  if (recent.length < 12) return false;
  const peak = Math.max(...recent);
  if (peak < 0.03) return false;
  const quiet = peak * 0.3;
  let dips = 0;
  for (let i = 1; i < recent.length; i++) if (recent[i] < quiet && recent[i - 1] >= quiet) dips++;
  const loud = recent.filter((l) => l >= quiet).length;
  return dips >= 3 && loud >= recent.length * 0.3;
}

/**
 * Music playing, from the same readings: real sound held for ~2 s with no more than one dip (a song
 * or a melody doesn't pause between syllables). Talk and a quiet room are not music.
 */
export function musicLikely(levels: number[]): boolean {
  const recent = levels.slice(-25);
  if (recent.length < 20) return false;
  const peak = Math.max(...recent);
  if (peak < 0.03) return false;
  const quiet = peak * 0.3;
  let dips = 0;
  for (let i = 1; i < recent.length; i++) if (recent[i] < quiet && recent[i - 1] >= quiet) dips++;
  return dips <= 1 && recent.filter((l) => l >= quiet).length >= recent.length * 0.85;
}
