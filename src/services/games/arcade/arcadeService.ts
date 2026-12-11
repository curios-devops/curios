// Curios Arcade client: create a mini game inspired by a video game (arcade-generate edge
// function), load a shared one, and the leaderboard (today's podium + all-time Hall of Fame).
import { supabase } from '../../../lib/supabase.ts';
import { logger } from '../../../utils/logger.ts';
import type { QuestionTier } from '../../auto/modelTier.ts';
import { safeControls, type ControlMode } from './arcadeRuntime.ts';

export interface ArcadeGame {
  id: string;
  title: string;
  howTo: string;
  palette: string[];
  code: string;
  inspiredBy: string;
  mode?: ArcadeMode;
  /** Style category id (arcadeStyles.ts); old rows: 'retro' / 'cyberpunk'. */
  style?: string;
  /** What A / B do ("DISPARA"); b = '' when unused. */
  /** Action button labels in slots A-D ("" = unused); older games have only { a, b }. */
  buttons?: { a: string; b: string; c?: string; d?: string } | null;
  idea?: string | null;
  /** Screen size (128-512, set by style). */
  res?: number;
  /** 'x' = left/right only (arrow pad shows ◀ ▶). */
  axes?: 'x' | 'xy';
  /** AI-painted background and sprite sheet (16-bit era and newer); null = drawn by code. */
  art?: { bg?: string | null; sheet?: string | null; shot?: string | null; gif?: string | null } | null;
  votesUp?: number;
  votesDown?: number;
  /** The model level that wrote it (the server picks by difficulty; remakes go one up). */
  level?: ArcadeLevel;
}

export type ArcadeMode = '2d' | '3d';

// 3D (first person) is offered only where it fits: shooters and dungeon RPGs, or when the
// player asked for it. Code, not a model call: instant and free.
export function offers3D(genres: string[], query: string): boolean {
  return genres.some((g) => g === 'Shooter' || g === 'RPG') || /\b3d\b|first[- ]person|primera persona/i.test(query);
}

// Perceived difficulty of squeezing the inspiration into a one-screen arcade game, from its
// genres (code, not a model call): simple genres → Luna, deep systems → Astra, else Sol.
const EASY_GENRES = ['Arcade', 'Puzzle', 'Casual', 'Platformer', 'Card', 'Board Games', 'Family', 'Educational'];
const COMPLEX_GENRES = ['Strategy', 'RPG', 'Simulation', 'Massively Multiplayer'];

export function arcadeTier(genres: string[]): QuestionTier {
  if (genres.some((g) => COMPLEX_GENRES.includes(g))) return 'complex';
  if (genres.length > 0 && genres.every((g) => EASY_GENRES.includes(g))) return 'easy';
  return 'normal';
}

export type ArcadeLevel = 'luna' | 'haiku' | 'terra' | 'sonnet' | 'sol';
// Terra isn't a step: it only stands in when Sonnet fails (server relay), and remakes go on from Sonnet.
const LADDER: ArcadeLevel[] = ['luna', 'haiku', 'sonnet', 'sol'];

/** The client's first guess of the writer (the server's Decisions call has the last word):
 *  simple genres → Luna, deep systems → Sol (paid accounts; free ones get Sonnet), else Sonnet. */
export function arcadeModel(genres: string[]): ArcadeLevel {
  const tier = arcadeTier(genres);
  return tier === 'easy' ? 'luna' : tier === 'complex' ? 'sol' : 'sonnet';
}

/** Each remake uses the next model up: Luna → Haiku → Sonnet → Sol (Sol stays; Terra counts as Sonnet). */
export function nextArcadeModel(level: string): ArcadeLevel {
  const i = LADDER.indexOf((level === 'terra' ? 'sonnet' : level) as ArcadeLevel);
  return LADDER[Math.min(LADDER.length - 1, i < 0 ? 2 : i + 1)];
}

export type BuildEvent = { type: 'progress'; chars: number } | { type: 'fixing' } | { type: 'painting' };

/** The server writes something at least every 15 s (progress, or a ": ping" line); this long
 *  without a byte, the stream is dead (phone asleep, network gone) and the studio says so. */
export const STREAM_STALL_MS = 45_000;

// v: 2 = this console has spr() / grad() / painted art (older app versions get the old prompt).
async function streamArcade(body: object, onEvent: (e: BuildEvent) => void): Promise<ArcadeGame> {
  // The user's token when signed in, so the game is credited to them ("Creative" cards).
  const { data: { session } } = await supabase.auth.getSession();
  const stall = new AbortController();
  let timer = setTimeout(() => stall.abort(), STREAM_STALL_MS);
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => stall.abort(), STREAM_STALL_MS); };
  try {
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/arcade-generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        Authorization: `Bearer ${session?.access_token ?? import.meta.env.VITE_SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify({ ...body, v: 2 }),
      signal: stall.signal,
    });
    if (!res.ok || !res.body) throw new Error(`arcade-generate ${res.status}`);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      alive();
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split('\n\n');
      buffer = events.pop() ?? '';
      for (const raw of events) {
        if (!raw.startsWith('data: ')) continue;
        const ev = JSON.parse(raw.slice(6));
        if (ev.type === 'done') return ev.game as ArcadeGame;
        if (ev.type === 'error') throw new Error('arcade-generate failed');
        onEvent(ev);
      }
    }
    throw new Error('arcade-generate: stream ended');
  } finally {
    clearTimeout(timer);
  }
}

/** Streams the generation: progress events (characters written so far) while the model works. */
export function generateArcadeGame(
  input: {
    inspiredBy: string; genres: string[]; description: string; screenshot: string | null;
    year: string; platforms: string[]; language: string; mode: ArcadeMode; style: string; idea: string; model: string;
  },
  onEvent: (e: BuildEvent) => void,
): Promise<ArcadeGame> {
  return streamArcade(input, onEvent);
}


// The studio's questions, asked like Claude does: 1-3 questions for this game, each with 2-4
// options and the first one recommended (written by Luna for this game; the studio has fixed
// ones if this fails). Each option says what it means for the build.
export type ArcadeOption = { label: string; description: string; mode: ArcadeMode; style: string; idea: string };
export type ArcadeQuestion = { header: string; question: string; options: ArcadeOption[] };

export async function fetchArcadeQuestions(
  o: { inspiredBy: string; genres: string[]; description: string; query: string; can3d: boolean; styles: string[] },
  language: string,
): Promise<ArcadeQuestion[]> {
  const key = `curios_arcade_questions:${language}:${o.inspiredBy}:${o.query}`;
  try {
    const cached = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (Array.isArray(cached)) return cached;
  } catch { /* storage blocked */ }
  const { data, error } = await supabase.functions.invoke('arcade-generate', { body: { questions: o, language } });
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const questions: ArcadeQuestion[] = (!error && Array.isArray(data?.questions) ? data.questions as Record<string, unknown>[] : [])
    .map((q) => ({
      header: text(q.header),
      question: text(q.question),
      options: (Array.isArray(q.options) ? q.options as Record<string, unknown>[] : []).map((x) => ({
        label: text(x.label), description: text(x.description), mode: (x.mode === '3d' && o.can3d ? '3d' : '2d') as ArcadeMode,
        style: o.styles.includes(text(x.style)) ? text(x.style) : '', idea: text(x.idea),
      })).filter((x) => x.label).slice(0, 4),
    }))
    .filter((q) => q.question && q.options.length >= 2)
    .slice(0, 3);
  try { if (questions.length) sessionStorage.setItem(key, JSON.stringify(questions)); } catch { /* storage blocked */ }
  return questions;
}

/** "Remake": a better version of the game from the player's feedback, with a stronger model. */
export function improveArcadeGame(id: string, feedback: string, model: string, language: string, onEvent: (e: BuildEvent) => void): Promise<ArcadeGame> {
  return streamArcade({ improve: { id, feedback }, model, language }, onEvent);
}

/** The game threw (smoke test or mid-play) or failed its playtest → one server-side fix of the
 *  stored game, streamed like a build. */
export function repairArcadeGame(id: string, error: string, model: string, language: string, onEvent: (e: BuildEvent) => void): Promise<ArcadeGame> {
  return streamArcade({ repair: { id, error }, model, language }, onEvent);
}

/** The playtest's screen, scaled up with crisp pixels to a 1200x630 card on the game's
 *  background color, becomes the picture of the game's shared link (stored once per game). */
/** The shared link's pictures, from the first good playtest: the still (1200×630 JPEG, every
 *  preview) and, from its frames, a short GIF (previews that animate; arcadeGif.ts). Only what the
 *  game is missing is sent; a GIF too big to build is skipped (the still stays). */
export async function saveArcadeShot(game: Pick<ArcadeGame, 'id' | 'art'>, png: string, bg: string, frames: ImageData[] = []): Promise<void> {
  const body: { id: string; image?: string; gif?: string } = { id: game.id };
  if (!game.art?.shot && png.startsWith('data:image/png')) {
    const img = new Image();
    img.src = png;
    await img.decode();
    const card = document.createElement('canvas');
    card.width = 1200; card.height = 630;
    const c = card.getContext('2d');
    if (c && img.width && img.height) {
      c.fillStyle = bg; c.fillRect(0, 0, 1200, 630);
      c.imageSmoothingEnabled = false;
      const k = Math.min(1200 / img.width, 630 / img.height);
      const w = Math.round(img.width * k), h = Math.round(img.height * k);
      c.drawImage(img, (1200 - w) >> 1, (630 - h) >> 1, w, h);
      body.image = card.toDataURL('image/jpeg', 0.85);
    }
  }
  if (!game.art?.gif && frames.length > 1) {
    const { encodeGif } = await import('./arcadeGif.ts');
    const bytes = encodeGif(frames);
    if (bytes) {
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      body.gif = `data:image/gif;base64,${btoa(bin)}`;
    }
  }
  if (body.image || body.gif) await supabase.functions.invoke('arcade-generate', { body: { shot: body } });
}

export async function fetchArcadeGame(id: string): Promise<ArcadeGame | null> {
  const { data, error } = await supabase
    .from('arcade_games')
    .select('id, title, how_to, palette, code, inspired_by, mode, style, buttons, idea, votes_up, votes_down, res, axes, art')
    .eq('id', id)
    .maybeSingle();
  if (error || !data) {
    if (error) logger.warn('[arcade] load failed', { error: error.message });
    return null;
  }
  return {
    id: data.id, title: data.title, howTo: data.how_to ?? '', palette: data.palette ?? [], code: data.code,
    inspiredBy: data.inspired_by ?? '', mode: data.mode === '3d' ? '3d' : '2d', style: data.style, buttons: data.buttons, idea: data.idea, res: data.res, axes: data.axes === 'x' ? 'x' : 'xy', art: data.art, votesUp: data.votes_up, votesDown: data.votes_down,
  };
}

// ---- Leaderboard ------------------------------------------------------------------

export interface ArcadeScore { player: string; score: number }

const BOARD_SIZE = 10;

export async function postScore(gameId: string, player: string, score: number): Promise<boolean> {
  const { error } = await supabase.from('arcade_scores').insert({ game_id: gameId, player: player.trim().slice(0, 16), score });
  if (error) logger.warn('[arcade] score not saved', { error: error.message });
  return !error;
}

/** Today = since the player's local midnight; Hall of Fame = all time. */
export async function fetchBoards(gameId: string): Promise<{ today: ArcadeScore[]; allTime: ArcadeScore[] }> {
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const board = (since?: string) => {
    let q = supabase.from('arcade_scores').select('player, score').eq('game_id', gameId);
    if (since) q = q.gte('created_at', since);
    return q.order('score', { ascending: false }).order('created_at', { ascending: true }).limit(BOARD_SIZE);
  };
  const [today, allTime] = await Promise.all([board(midnight.toISOString()), board()]);
  return { today: (today.data ?? []) as ArcadeScore[], allTime: (allTime.data ?? []) as ArcadeScore[] };
}

// ---- Votes (👍/👎) and saved games: remembered on this device -----------------------

const VOTES_KEY = 'curios_arcade_votes';
const SAVED_KEY = 'curios_arcade_saved';

function readJson<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? '') as T; } catch { return fallback; }
}
function writeJson(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ }
}

export const myVote = (gameId: string): -1 | 0 | 1 => readJson<Record<string, -1 | 1>>(VOTES_KEY, {})[gameId] ?? 0;

/** Tapping the same thumb again removes the vote. Returns the new counters. */
export async function voteArcadeGame(gameId: string, vote: -1 | 1): Promise<{ up: number; down: number; mine: -1 | 0 | 1 } | null> {
  const prev = myVote(gameId);
  const next = prev === vote ? 0 : vote;
  const { data, error } = await supabase.rpc('arcade_vote', { game: gameId, vote: next, prev });
  if (error || !data?.[0]) return null;
  const votes = readJson<Record<string, -1 | 1>>(VOTES_KEY, {});
  if (next) votes[gameId] = next; else delete votes[gameId];
  writeJson(VOTES_KEY, votes);
  return { up: data[0].votes_up, down: data[0].votes_down, mine: next };
}

export interface SavedArcadeGame { id: string; title: string; inspiredBy: string }

export const savedArcadeGames = (): SavedArcadeGame[] => readJson<SavedArcadeGame[]>(SAVED_KEY, []);
export const isArcadeSaved = (id: string) => savedArcadeGames().some((g) => g.id === id);

/** "Save to play later" (the link, not any game state). Returns whether it is now saved. */
export function toggleSavedArcade(game: ArcadeGame): boolean {
  const list = savedArcadeGames();
  const saved = list.some((g) => g.id === game.id);
  writeJson(SAVED_KEY, saved ? list.filter((g) => g.id !== game.id) : [{ id: game.id, title: game.title, inspiredBy: game.inspiredBy }, ...list].slice(0, 30));
  return !saved;
}

// ---- "Creative" catalog ---------------------------------------------------------

export interface ArcadeCard {
  id: string;
  title: string;
  inspiredBy: string;
  palette: string[];
  style: string;
  mode: ArcadeMode;
  genres: string[];
  votesUp: number;
  plays: number;
  creatorId: string | null;
  creatorName: string | null;
  createdAt: string;
  /** Painted background (art games), shown on the card. */
  bg: string | null;
  /** Made with AI also lists songs, movies and shared stories (no 2D/3D or game style). */
  kind?: 'song' | 'movie' | 'story';
}

/** The latest games (sorting and filtering happen on the page — the catalog is small). */
export async function fetchArcadeCatalog(limit = 200): Promise<ArcadeCard[]> {
  const { data, error } = await supabase
    .from('arcade_games')
    .select('id, title, inspired_by, palette, style, mode, genres, votes_up, plays, creator_id, creator_name, created_at, bg:art->>bg')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) { logger.warn('[arcade] catalog failed', { error: error.message }); return []; }
  return (data ?? []).map((g) => ({
    id: g.id, title: g.title, inspiredBy: g.inspired_by ?? '', palette: g.palette ?? [], style: g.style ?? 'retro_arcade',
    mode: g.mode === '3d' ? '3d' : '2d', genres: g.genres ?? [], votesUp: g.votes_up ?? 0, plays: g.plays ?? 0,
    creatorId: g.creator_id, creatorName: g.creator_name, createdAt: g.created_at, bg: g.bg ?? null,
  }));
}

export type CatalogSort = 'relevance' | 'popular' | 'new' | 'top_rated';

// Relevance: votes weigh most, plays count, and newer games get a boost that fades in days.
export function sortCatalog(games: ArcadeCard[], sort: CatalogSort, now = Date.now()): ArcadeCard[] {
  const age = (g: ArcadeCard) => Math.max(0, (now - new Date(g.createdAt).getTime()) / 86_400_000);
  const score: Record<CatalogSort, (g: ArcadeCard) => number> = {
    relevance: (g) => (g.votesUp * 3 + g.plays + 1) / Math.pow(age(g) + 2, 0.8),
    popular: (g) => g.plays,
    new: (g) => -age(g),
    top_rated: (g) => g.votesUp,
  };
  return [...games].sort((a, b) => score[sort](b) - score[sort](a) || age(a) - age(b));
}

/** One play, when a run starts (once per page view). */
export function countArcadePlay(id: string) {
  void supabase.rpc('arcade_play', { game: id }).then(undefined, () => undefined);
}

// ---- Player preferences on this device: volume, joystick or arrows -------------------

const MUTED_KEY = 'curios_arcade_muted';
const VOLUME_KEY = 'curios_arcade_volume';
// v2: the modern pad became the default (2026-12-08); a new key so everyone starts on it once.
const CONTROLS_KEY = 'curios_arcade_controls_v2';

/** 0 (off) … 3 (full); players who had muted the old sound toggle start at 0. */
export const arcadeVolume = (): number => {
  const v = readJson<number>(VOLUME_KEY, readJson<boolean>(MUTED_KEY, false) === true ? 0 : 3);
  return [0, 1, 2, 3].includes(v) ? v : 3;
};
export const setArcadeVolume = (level: number) => writeJson(VOLUME_KEY, level);
export const arcadeControls = (): ControlMode => safeControls(readJson<string>(CONTROLS_KEY, 'modern'));
export const setArcadeControls = (mode: ControlMode) => writeJson(CONTROLS_KEY, mode);
