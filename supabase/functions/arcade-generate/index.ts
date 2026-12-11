// Curios Arcade: writes a tiny one-screen arcade game "inspired by" a video game, for the
// fixed fantasy console in src/services/games/arcade/arcadeRuntime.ts (128-512 px, 8 colors,
// touch pad + 0-4 action buttons, as many as the game needs). The model only writes init()/update() against that small API, which
// keeps output short (cheap) and the game runnable. The code is parsed (never executed)
// here; the client smoke-tests it in a sandboxed iframe and sends { repair } if it throws.
//
// Body { inspiredBy, genres, description, screenshot?, year?, platforms?, model, language, mode: '2d'|'3d', style: category id, idea? }
//   model = the client's guess of the level (luna|haiku|sonnet|sol); see "The model ladder" below.
//   The Decisions API picks the look: "code" (sprites drawn by code — old, low-res games) or
//   "art" (an AI-painted background and sprite sheet — 16-bit era and newer).
// Body { improve: { id, feedback }, model, language }  → a better version of that game (new row)
//   Both answer with Server-Sent Events: { type: 'progress', chars } while the model writes,
//   { type: 'fixing' }, then { type: 'done', game } or { type: 'error' }.
// Body { repair: { id, error }, model, language } → SSE like a build, then the fixed game.
// Body { questions: { inspiredBy, genres, description, query, can3d, styles }, language } → { questions }:
//   the studio's 1-3 questions for this game (Luna), each with options, the first one recommended.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { decide } from "../_shared/decisions.ts";
import { deleteSupabaseObjects, storeMedia } from "../_shared/cloudinary.ts";
import { modelsFrom } from "../_shared/models.ts";
import Anthropic from "npm:@anthropic-ai/sdk@1.3.0";

// @ts-ignore: Deno.env is available in Supabase Edge Functions runtime
const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY") ?? "";
// @ts-ignore: Deno.env is available in Supabase Edge Functions runtime
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
// @ts-ignore: Deno.env is available in Supabase Edge Functions runtime
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
// @ts-ignore: Deno.env is available in Supabase Edge Functions runtime
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
// @ts-ignore: Deno.env is available in Supabase Edge Functions runtime
const CLAUDE_API_KEY = Deno.env.get("CLAUDE_API_KEY") ?? "";
// @ts-ignore: Deno.env is available in Supabase Edge Functions runtime
const MODEL_IDS = modelsFrom((name) => Deno.env.get(name));

// The signed-in creator (the app sends the user's access token); guests → anonymous.
async function creatorOf(req: Request): Promise<{ creator_id: string | null; creator_name: string | null }> {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!token || token === ANON_KEY) return { creator_id: null, creator_name: null };
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: ANON_KEY, Authorization: `Bearer ${token}` } });
    if (!res.ok) return { creator_id: null, creator_name: null };
    const u = await res.json();
    const m = u.user_metadata ?? {};
    // Profile name only — never derived from the email (it would be public on the cards).
    const name = m.full_name || m.name || m.user_name || null;
    return { creator_id: u.id ?? null, creator_name: name ? String(name).slice(0, 40) : null };
  } catch {
    return { creator_id: null, creator_name: null };
  }
}

// ---- The model ladder (2026-12-09) ----
// The Decisions API rates how hard the inspiration is to squeeze into a one-screen game, and the
// level picks the writer: luna (OpenAI, easy) → haiku (Claude, simple) → sonnet (Claude,
// intermediate to complex) → sol (OpenAI, complex; paid accounts only — Pro or a credit pack —
// and capped in tokens). terra (OpenAI's middle model) is never picked: it only stands in when
// Sonnet fails or doesn't answer (it was slow in the live test: 240 s against Sonnet's 90 s). Every remake moves one level up. If a model fails (no answer, an error,
// broken JSON or code it can't fix) the next one in its chain takes over by itself.
type Level = "luna" | "haiku" | "terra" | "sonnet" | "sol";
const LEVELS: Level[] = ["luna", "haiku", "terra", "sonnet", "sol"];
// Older clients send a model id; anything unknown is a normal game.
function levelOf(v: unknown): Level {
  const s = String(v ?? "");
  if ((LEVELS as string[]).includes(s)) return s as Level;
  return /haiku/.test(s) ? "haiku" : /terra/.test(s) ? "terra" : /sonnet/.test(s) ? "sonnet" : /sol|astra|opus/.test(s) ? "sol" : /luna/.test(s) ? "luna" : "sonnet";
}
const modelId = (level: Level): string | null =>
  level === "luna" ? MODEL_IDS.openai("luna")
  : level === "terra" ? MODEL_IDS.terra()
  : level === "sol" ? MODEL_IDS.openai("sol")
  : CLAUDE_API_KEY ? MODEL_IDS.claude(level === "haiku" ? "luna" : "sol") : null;
// Relay when a level fails: a stronger model steps in first (Luna → Haiku or Sol, Haiku →
// Sonnet), Sonnet → Terra, then Sol; Sol only for paid accounts; the weaker ones are the last
// resort, so the player still gets a game.
const CHAIN: Record<Level, Level[]> = {
  luna: ["luna", "haiku", "sol", "sonnet", "terra"],
  haiku: ["haiku", "sonnet", "terra", "sol", "luna"],
  terra: ["terra", "sonnet", "sol", "haiku", "luna"],
  sonnet: ["sonnet", "terra", "sol", "haiku", "luna"],
  sol: ["sol", "sonnet", "terra", "haiku", "luna"],
};
const chainFor = (level: Level, paid: boolean) => CHAIN[paid ? level : level === "sol" ? "sonnet" : level].filter((l) => paid || l !== "sol");
// A fix goes one level up; Sol only fixes its own games (it is paid-only).
const REPAIR_UP: Record<Level, Level> = { luna: "haiku", haiku: "sonnet", terra: "sonnet", sonnet: "sonnet", sol: "sol" };
// Sol is the most expensive: a tighter output budget (its reasoning counts against it).
const SOL_MAX_TOKENS = 6000;

// Paid = a Pro subscription or credits bought in a pack.
async function isPaid(uid: string | null): Promise<boolean> {
  if (!uid) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(uid)}&select=is_pro,purchased_credits`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } });
    const [p] = res.ok ? await res.json() : [];
    return Boolean(p?.is_pro) || (p?.purchased_credits ?? 0) > 0;
  } catch {
    return false;
  }
}

// How hard this one is to make (Decisions API, ~1 s); the client's guess from the genres when it can't answer.
async function levelFor(o: { inspiredBy: string; genres: string; description: string; idea: string; mode: string }, fallback: Level): Promise<Level> {
  const answers = await decide(
    `Video game: ${o.inspiredBy}. Genres: ${o.genres || "unknown"}. ${o.description.slice(0, 300)}${o.idea ? ` Player's twist: ${o.idea}.` : ""}${o.mode === "3d" ? " Made as a first-person 3D game." : ""}`,
    [{
      type: "choice",
      name: "level",
      instructions: "How hard is it to write a fun, faithful one-screen arcade tribute to this game in about 150 lines of JavaScript?",
      choices: [
        { value: "luna", description: "Easy: one simple mechanic — Pong, Breakout, Snake, Flappy Bird, a shooting gallery, Space Invaders." },
        { value: "haiku", description: "Simple, a few rules: Galaga, Asteroids, Frogger, Night Driver." },
        { value: "sonnet", description: "Intermediate to complex, several systems working together: Pac-Man and other maze chases with enemy AI (Dig Dug, Bomberman), Rally-X, platformers with enemies, top-down adventure, racing with rivals, tower defense, fighting games, 3D first person." },
        { value: "sol", description: "Complex, deep systems that must be squeezed hard: RPGs, strategy, simulation, open worlds, Minecraft-like sandboxes." },
      ],
    }],
    3000,
  );
  const pick = answers?.level?.choice;
  return (LEVELS as string[]).includes(String(pick)) && pick !== "terra" ? pick as Level : fallback;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

// Style categories (src/services/games/arcade/arcadeStyles.ts): the mood the player picked.
const STYLE: Record<string, string> = {
  retro_arcade: "RETRO ARCADE — classic 80s arcade cabinet: bold saturated colors on black, chunky sprites, waves of enemies and score chasing.",
  sandbox: "SANDBOX & BUILDING — blocky Minecraft-like tiles on a grid (dig, place, collect), earthy greens and browns under a sky blue.",
  cyberpunk: "CYBERPUNK & NEON — neon on near-black: 0 near-black, 1 deep blue/purple, 2 and 3 neon tones; thin outlines with rectb/line, glowing accents, minimal shapes.",
  fantasy: "FANTASY & RPG — dungeon or forest tones, gold treasure, magic sparks; sword or spell attacks against monsters.",
  platformer: "PLATFORMER — side view: bright sky, solid ground tiles, coins, jumps and obstacles.",
  roguelike: "ROGUELIKE & SURVIVAL — dark ground, swarms of enemies, pickups that power you up during the run; survive as long as possible.",
  racing: "RACING & SPORTS — road or track with speed lines, rivals and obstacles to dodge, bold contrasting colors.",
  puzzle: "PUZZLE & BRAIN — clean geometric shapes on a clear grid, calm cool colors; logic and skill against a timer.",
  cozy: "COZY & LIFE SIM — soft pastels and warm light, gentle pace: grow, collect or tend things; the run ends by a gentle timer or meter.",
  horror: "HORROR & MYSTERY — near-black with a small circle of light, muted colors and one blood-red accent, creatures closing in from the dark.",
  scifi: "SCI-FI & SPACE — deep space blues and a starfield, ships or aliens, cyan and magenta highlights, thin outlines.",
  party: "PARTY — candy-bright colors, bouncy round shapes, silly fast challenges.",
};
const OLD_STYLES: Record<string, string> = { retro: "retro_arcade", cyberpunk: "cyberpunk" };
const styleId = (v: unknown) => (typeof v === "string" && STYLE[v] ? v : OLD_STYLES[String(v)] ?? "retro_arcade");

// Screen size by style (and 3D): 224 for retro arcade (the width of the original Pac-Man /
// Space Invaders boards — 160 was too coarse for a maze), more detail for richer worlds, 320
// for neon / sci-fi and first-person 3D. Never above 512. Remakes keep their size.
const RES_BY_STYLE: Record<string, number> = {
  retro_arcade: 224, platformer: 240, puzzle: 240, racing: 240, horror: 240, party: 240, roguelike: 240,
  fantasy: 256, sandbox: 256, cozy: 256, cyberpunk: 320, scifi: 320,
};
const resFor = (style: string, mode: string) => Math.min(512, mode === "3d" ? Math.max(320, RES_BY_STYLE[style] ?? 240) : RES_BY_STYLE[style] ?? 240);
const textScale = (res: number) => Math.max(1, Math.round(res / 120));

// 2D games drawn with code get the original's own screen (portrait for most 80s cabinets), so
// the tribute is laid out like the original; anything else — and modern games — the console's
// biggest, 224x288 (Pac-Man's). The size travels in the game's code as a first line
// "// screen WxH" (src/services/games/arcade/arcadeRuntime.ts reads it); square games have none.
const SCREENS: Record<string, [number, number]> = {
  tall: [224, 288], vertical: [224, 256], wide: [288, 224], console: [256, 224], handheld: [160, 144],
};
async function screenFor(o: { inspiredBy: string; year: string; platforms: string }): Promise<[number, number]> {
  const answers = await decide(
    `Video game: ${o.inspiredBy}${o.year ? ` (${o.year})` : ""}. Platforms: ${o.platforms || "unknown"}.`,
    [{
      type: "choice",
      name: "screen",
      instructions: "Which screen shape is closest to this game's original screen? For modern or high-resolution games, pick tall.",
      choices: [
        { value: "tall", description: "224x288 portrait: Namco-style vertical arcade cabinets (Pac-Man, Ms. Pac-Man, Galaga, Galaxian, Dig Dug, Xevious, Mappy); also any modern or high-resolution game." },
        { value: "vertical", description: "224x256 portrait: other vertical arcade cabinets (Space Invaders, Donkey Kong, Frogger, Centipede, 1942, Burger Time)." },
        { value: "wide", description: "288x224 landscape arcade cabinets (Rally-X, Bosconian, Defender, Joust, Robotron, Asteroids, Street Fighter)." },
        { value: "console", description: "256x224 landscape home consoles: Atari, NES, SNES, Genesis, Master System (Super Mario Bros., Zelda, Sonic, Mega Man, Tetris NES)." },
        { value: "handheld", description: "160x144 Game Boy games (Pokémon Red, Tetris for Game Boy, Kirby's Dream Land)." },
      ],
    }],
    3000,
  );
  return SCREENS[String(answers?.screen?.choice)] ?? SCREENS.tall;
}
const SCREEN_LINE = /^\/\/ screen (\d+)x(\d+)\n/;
const screenOfCode = (code: unknown): [number, number] | null => {
  const m = SCREEN_LINE.exec(String(code ?? ""));
  return m ? [+m[1], +m[2]] : null;
};
const bareCode = (code: unknown) => String(code ?? "").replace(SCREEN_LINE, "");
const withScreen = (code: string, spec: Spec) => (spec.h !== spec.res ? `// screen ${spec.res}x${spec.h}\n` : "") + bareCode(code);
// Painted art needs room for detail.
const ART_RES = 320;

// "plain" = clients from before spr()/img() (no v: 2 in the body): the old prompt.
type Gfx = "plain" | "code" | "art";
// res = width, h = height (the same for square screens).
interface Spec { language: string; mode: "2d" | "3d"; style: string; res: number; h: number; gfx: Gfx }

// Code or painted art for this inspiration. The release year settles clear cases (8-bit era →
// code, 16-bit era and newer → art); the Decisions API only answers the 8→16-bit transition
// (1989-1992) or an unknown year. 3D always draws with code (the raycaster).
async function gfxFor(o: { inspiredBy: string; year: string; platforms: string; genres: string; style: string; mode: string }): Promise<Gfx> {
  const year = +o.year || 0;
  if (o.mode === "3d" || o.style === "retro_arcade" || (year && year < 1989)) return "code";
  if (year >= 1993) return "art";
  const fallback: Gfx = year && year < 1991 ? "code" : "art";
  const answers = await decide(
    `Video game: ${o.inspiredBy}${o.year ? ` (${o.year})` : ""}. Platforms: ${o.platforms || "unknown"}. Genres: ${o.genres || "unknown"}. Chosen style: ${o.style}.`,
    [{
      type: "choice",
      name: "gfx",
      instructions: "How should a small 2D tribute game to this video game look to feel true to the original?",
      choices: [
        { value: "code", description: "Low-resolution early look: Atari, 80s arcade cabinets, NES / Game Boy era (before about 1990), or minimal abstract games like Tetris or Pong. Simple pixel sprites are the authentic look." },
        { value: "art", description: "Detailed look: 16-bit era (SNES, Genesis) or newer — rich worlds and characters like Zelda, Hollow Knight, Celeste, Stardew Valley, or a modern game reimagined as detailed 16-bit pixel art." },
      ],
    }],
    3000,
  );
  const pick = answers?.gfx?.choice;
  return pick === "code" || pick === "art" ? pick : fallback;
}

// ---- Painted art (gfx "art"): Nano Banana 2 Lite via the gemini-image function ----
const SLOTS = ["hero", "hero2", "enemy", "enemy2", "boss", "item", "shot", "tile", "decor"] as const;
type ArtPlan = { scene: string } & Record<(typeof SLOTS)[number], string>;

async function paint(prompt: string, aspectRatio: string, name: string, reference?: string): Promise<string | null> {
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/gemini-image`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${SERVICE_KEY}` },
      body: JSON.stringify({ prompt, aspectRatio, referenceImageUrl: reference, storageBucket: "movie-assets", storagePath: `arcade/${crypto.randomUUID()}-${name}.png` }),
      signal: AbortSignal.timeout(90_000),
    });
    if (!res.ok) { console.error("arcade paint failed", name, res.status, (await res.text()).slice(0, 200)); return null; }
    const url: string | null = (await res.json()).url ?? null;
    return url ? await moveToCloudinary(url, name) : null;
  } catch (err) {
    console.error("arcade paint threw", name, String(err));
    return null;
  }
}

// gemini-image saves to Supabase Storage; the game keeps its art in Cloudinary instead.
// If the copy fails the Supabase file stays (the game still works).
async function moveToCloudinary(url: string, name: string): Promise<string> {
  try {
    const moved = await storeMedia(url, { folder: "games", publicId: `${crypto.randomUUID()}-${name}`, resourceType: "image" });
    await deleteSupabaseObjects([url], SUPABASE_URL, SERVICE_KEY).catch((e) => console.error("arcade art delete failed", String(e)));
    return moved;
  } catch (err) {
    console.error("arcade art to Cloudinary failed", name, String(err));
    return url;
  }
}

// Background and a 3x3 sprite sheet on magenta (the console cuts the sprites out), in parallel.
async function paintArt(plan: ArtPlan, inspiredBy: string, style: string, screenshot?: string) {
  const look = `detailed 16-bit pixel art (SNES era), rich colors and shading, crisp pixels, inspired by the look and mood of the video game "${inspiredBy}" (${STYLE[style].split(" — ")[0]})`;
  const [bg, sheet] = await Promise.all([
    paint(`Video game background, ${look}: ${plan.scene}. Side view, layered depth (sky, far scenery, near scenery), open readable ground area at the bottom. No characters, no text, no UI, no logos.${screenshot ? " Use the reference image only for colors and atmosphere." : ""}`, "16:9", "bg", screenshot),
    paint(`Sprite sheet for a 2D video game, ${look}. Exactly 9 separate sprites in a 3x3 grid on a flat pure magenta (#FF00FF) background, each one centered in its own cell with plenty of magenta around it; no grid lines, no text, no shadows on the background, no magenta inside the sprites. Side view, characters facing right, dark outlines. Row 1: ${plan.hero}; ${plan.hero2}; ${plan.enemy}. Row 2: ${plan.enemy2}; ${plan.boss}; ${plan.item}. Row 3: ${plan.shot}; ${plan.tile}; ${plan.decor}.`, "1:1", "sheet"),
  ]);
  return { bg, sheet, plan };
}

// The console's tested grid movement (src/services/games/arcade/arcadeRuntime.ts MAZE_JS).
const MAZE_API = `MAZES: for EVERY maze or tile-grid game (Pac-Man, Bomberman, Dig Dug, Boulder Dash…) use the console's maze() — never write your own grid collision or movement.
m = maze(rows,ts,x0,y0): rows = array of strings, one char per ts-px tile ('#' wall, '.' dot, 'o' power pellet, '-' ghost-house door, ' ' empty; an open first and last column = a side tunnel), drawn from x0,y0.
m.draw(wallColor,dotColor,doorColor) draws the outlined walls, dots, blinking pellets and door. m.at(c,r) / m.set(c,r,ch) read / change a tile (eat a dot: m.set(c,r,' ')). m.tile(a) → [c,r] an actor is on.
a = m.actor(c,r,speed) → { x, y, c, r, dir, want, speed, door } centered on tile c,r (c,r = the tile it is heading to). m.step(a) moves it one frame: it turns to a.want on a tile center when that way is open, stops at walls, reverses at once, wraps through tunnels.
Directions are the pad's: 0 LEFT 1 RIGHT 2 UP 3 DOWN — the player: for each d, if (btn(d)) a.want = d (a buffered turn, like the arcade).
m.toward(a,c,r) sets a.want toward a target tile at the next crossing, never straight back (ghost AI: chase = the player's tile, ambush = 4 tiles ahead of it, frightened = a random tile, eaten = back home); a.door = true lets it pass '-' (leaving or returning to the house).
Draw each actor centered on a.x, a.y (spr at a.x - width/2).
`;

const SYSTEM = ({ language, mode, style, res, h, gfx }: Spec) => `You write tiny one-screen arcade games for the Curios Arcade fantasy console (like WASM-4), played on phones.
Screen ${res}x${h} pixels (W = ${res} wide, H = ${h} tall)${h !== res ? " — the original game's own screen: lay the playfield and the HUD out like the original (e.g. Pac-Man: score at the top, lives at the bottom)" : ""}, 8 colors, 60 fps. Use the detail: sprites about ${Math.round(res / 16)}-${Math.round(res / 10)} px with a few details (eyes, stripes, outlines). Global API:
cls(c) rect(x,y,w,h,c) rectb(x,y,w,h,c) circ(x,y,r,c) line(x0,y0,x1,y1,c)
text(s,x,y,c,k) pixel font, uppercase, 4px per char and 5px tall at scale k=1 — use k=${textScale(res)} for normal text and k=${textScale(res) + 1} for titles
btn(i) held / btnp(i) just pressed: 0 LEFT 1 RIGHT 2 UP 3 DOWN (an on-screen pad) 4 A 5 B 6 C 7 D (up to four action buttons; the pad shows only the ones the game uses)
rnd(n) random float 0..n; over(score) ends the run (the console shows GAME OVER and restarts).
DIFF = the difficulty the player picked on the console's title screen: 0 EASY (the default), 1 NORMAL, 2 HARD. Read it (never assign it) to set speeds, enemy counts and spawn rates.
${gfx === "art" ? `PAINTED ART: this game has a painted pixel-art background and 9 painted sprites. Describe them in "art": scene = the background setting in one sentence (no characters); then one short visual description per sprite slot, true to the inspiration: hero, hero2 (the same hero in an action pose: attack or jump), enemy, enemy2, boss, item (pickup), shot (projectile or effect), tile (one ground/platform block), decor (a scenery prop).
bg(scrollX) draws the background (scroll it slowly with the camera for parallax) — call it first each frame instead of cls.
img(slot,x,y,w,h,flip) draws a sprite fitted in that box, feet on its bottom edge; sprites face right, flip=true faces left. Use img for EVERY character, enemy, item and platform block (characters about ${Math.round(res / 9)}-${Math.round(res / 6)} px tall, tiles ${Math.round(res / 14)}-${Math.round(res / 10)} px; alternate hero/hero2 to animate). Use rect/circ/text only for the HUD, bars and small particles.
` : gfx === "plain" ? "" : `PIXEL SPRITES: draw characters, enemies and items with spr(rows,x,y,k,flip) — rows = array of equal-length strings, one character per pixel: '0'-'7' a palette color, '.' transparent; drawn k times bigger, flip mirrors it. Design them 10-16 px wide with an outline, a highlight and eyes or other details, 2 frames for walking/animations (define the row arrays once, outside update), and draw them with k so characters are about ${Math.round(res / 9)} px tall on screen — never tiny.
grad(x,y,w,h,[colors]) fills a dithered vertical gradient through those palette colors (skies, water, light).
`}Colors c = 0..7: 0 background (darkest), 1 dark (ground, walls), 2-5 four clearly different strong colors (player, enemies, items, effects), 6 light, 7 brightest (text, highlights). Keep high contrast against 0.
Sound (use it for every important event): sfx(name) with 'shoot','laser','hit','explode','coin','blip','jump','power','hurt','step','win'; tone(freq,ms,wave) for melodies or marches (wave 'square'|'triangle'|'sawtooth'), e.g. Space Invaders' march = a low tone(110,70) … cycling 4 descending notes as the aliens step; Pac-Man = sfx('blip') per dot, sfx('power') on a pellet, sfx('explode') eating a ghost, sfx('hurt') when caught.
${mode === "3d" ? "" : MAZE_API}${mode === "3d" ? `3D (first person, like DOOM/Wolfenstein) — use it for this game:
var map = array of strings ('.' floor, '#' wall, a digit 2-7 = a wall of that color), at least 12x12 with corridors and rooms.
view3d(map,x,y,angle) draws the 3D view (ceiling 0, floor 1, walls in their colors); call it first each frame instead of cls.
sprite3d(x,y,c,size) draws an enemy/item standing on the floor (size 0.3-0.8), hidden by walls; returns its screen box {x,y,w,h} or null — draw eyes or details on that box with rect().
wall(map,x,y) is true inside walls: use it for collisions (keep 0.2 from walls).
Controls: joystick left/right turns (about 0.05 rad per frame), up/down walks (about 0.05 per frame), A shoots: an enemy is hit when it is within 0.15 rad of the view angle and nearer than the wall in that direction. Draw a crosshair and the HUD with rect/text after the 3D view.
` : ""}Style: ${STYLE[style]}
Colors: ${style === "retro_arcade" ? "use the original game's own colors, as exact as the 8 roles allow (e.g. Pac-Man: 0 black, 1 maze blue #2121de, 2 yellow #ffff00, then the ghosts red #ff0000, pink #ffb8ff, cyan #00ffff, orange #ffb852, 7 white; Space Invaders: black with white and green)" : "start from the inspiration's own colors (the screenshot) and shift them toward this mood, so the game still looks like its inspiration"}.
Write plain JavaScript (no imports, DOM, timers, storage, network, async or while loops) that defines:
function init() — resets ALL game state (called at start and after every game over)
function update() — called 60 times per second: input, logic, then draw the whole frame${mode === "3d" ? " (view3d first)" : " starting with cls(0)"}.
Never declare or assign variables with the console's names (${["P", "W", "H", "C", "state", "game", "DIFF"].join(", ")} or any API function above such as spr, img, rect, text): use your own names (player, foes, shots…).
Rules: one screen; no saves or menus (the console has the title screen, the difficulty choice and GAME OVER); difficulty rises with time; a run lasts 2-5 minutes; draw the score with text(). Use only the buttons the game needs.
Lives: the player has 3 lives, like the arcade originals (unless the original has none, e.g. Pong plays to a score): show them in the HUD as small icons; when hit, lose one, a short pause with the player blinking, respawn safely; call over(score) when none are left.
Speed (per frame, 60 fps): calm, playable on a phone. The player crosses the screen in about 4 s. On EASY enemies move at about 70% of the player's speed and attack rarely, NORMAL about 90%, HARD about 105%.
Simple shapes, under ${mode === "3d" ? 200 : 220} lines, no comments, readable: one statement per line, never minified. Use ONE coordinate system consistently (if the world is a tile grid, convert to pixels only when drawing) and make sure the player is on screen from the first frame.
Stay true to the inspiration's spirit: keep its core mechanic, perspective, setting and kind of enemies (a DOOM-like stays a demon shooter; never turn it into a different classic such as Pac-Man). Keep its iconic visual details too, mapped onto the palette — e.g. Pac-Man's four ghosts each in their own color (red, pink, cyan, orange) that turn blue when frightened, with eyes looking where they move, and Pac-Man's chomping mouth.
Recreate the original's signature layout as closely as the screen allows — e.g. Pac-Man's maze with maze(): the classic symmetric 28x31 layout (ts 8 from y0 24 on a 224x288 screen; scale ts to the screen), ghost house with a '-' door in the middle, side tunnels, a power pellet near each corner, dots in every corridor; check every row has the same length.
If the player gives an idea, build the game around it as long as it fits a one-screen arcade game.
Return JSON: title (short and original, not the inspiration's name), howTo (one short sentence in language "${language}" naming the controls: the pad and the button labels), buttons ({ a, b, c, d }: what each button does as ONE short uppercase word in language "${language}", max 7 letters, e.g. DISPARA / SALTA; "" for every button the game doesn't use. Use as many as the original needs, filled in order (A is the main action): Pac-Man none (a, b, c, d all ""; , the console then shows a START button), Galaga or Rally-X one (FIRE / SMOKE), a fighting game up to four), axes ("x" if the player only moves left/right, like Space Invaders or Galaga, else "xy"), palette (8 hex colors in the roles above), code.`;
// Claude has no strict schema here: the same JSON, asked for in words.
const JSON_ONLY = "\nReply with only that JSON object (keys: title, howTo, buttons {a,b,c,d}, axes, palette, code, plus art when the game has painted art) — no code fences, no text before or after.";

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "howTo", "buttons", "axes", "palette", "code"],
  properties: {
    title: { type: "string" },
    howTo: { type: "string" },
    buttons: {
      type: "object",
      additionalProperties: false,
      required: ["a", "b", "c", "d"],
      properties: { a: { type: "string" }, b: { type: "string" }, c: { type: "string" }, d: { type: "string" } },
    },
    axes: { type: "string", enum: ["x", "xy"] },
    palette: { type: "array", items: { type: "string" }, minItems: 8, maxItems: 8 },
    code: { type: "string" },
  },
};

// Painted-art games also describe their art.
const ART_SCHEMA = {
  ...SCHEMA,
  required: [...SCHEMA.required, "art"],
  properties: {
    ...SCHEMA.properties,
    art: {
      type: "object",
      additionalProperties: false,
      required: ["scene", ...SLOTS],
      properties: Object.fromEntries(["scene", ...SLOTS].map((k) => [k, { type: "string" }])),
    },
  },
};

interface ArcadeGame { title: string; howTo: string; buttons: { a: string; b: string; c?: string; d?: string }; axes: string; palette: string[]; code: string; art?: ArtPlan }

function requestBody(model: string, user: unknown[], spec: Spec, stream: boolean) {
  return JSON.stringify({
    model,
    input: [{ role: "system", content: SYSTEM(spec) }, { role: "user", content: user }],
    max_output_tokens: model === MODEL_IDS.openai("sol") ? SOL_MAX_TOKENS : 9000,
    // A little reasoning even on Luna: without it, it wrote 25 minified lines with the player
    // spawning off-screen (pixel vs tile coordinates).
    reasoning: { effort: "low" },
    text: { format: { type: "json_schema", name: "arcade_game", strict: true, schema: spec.gfx === "art" ? ART_SCHEMA : SCHEMA } },
    stream,
  });
}

async function openai(body: string): Promise<Response> {
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${OPENAI_API_KEY}` },
    body,
    signal: AbortSignal.timeout(140_000),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}

async function ask(model: string, user: unknown[], spec: Spec): Promise<ArcadeGame> {
  const data = await (await openai(requestBody(model, user, spec, false))).json();
  const text = data.output_text ?? data.output?.flatMap((o: any) => o.content ?? []).map((c: any) => c.text ?? "").join("") ?? "";
  return JSON.parse(text);
}

// Streamed: reports how much the model has written so far (real progress for the UI).
async function askStreaming(model: string, user: unknown[], spec: Spec, onChars: (n: number) => void): Promise<ArcadeGame> {
  const res = await openai(requestBody(model, user, spec, true));
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "", text = "", reported = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      try {
        const ev = JSON.parse(line.slice(6));
        if (ev.type === "response.output_text.delta") text += ev.delta ?? "";
      } catch { /* keep-alive or partial line */ }
    }
    if (text.length - reported >= 150) { reported = text.length; onChars(reported); }
  }
  return JSON.parse(text);
}

// Claude (Haiku / Sonnet), streamed so the progress bar moves like with OpenAI. Low effort keeps
// it fast; the answer must finish (no max_tokens cut) and parse.
const claudeContent = (user: unknown[]) => (user as any[]).map((c) =>
  c.type === "input_image" ? { type: "image", source: { type: "url", url: c.image_url } } : { type: "text", text: String(c.text ?? "") });
async function askClaude(model: string, user: unknown[], spec: Spec, onChars?: (n: number) => void): Promise<ArcadeGame> {
  const client = new Anthropic({ apiKey: CLAUDE_API_KEY, maxRetries: 0 });
  // Not answering = nothing written (text or thinking) within 45 s: give up so the relay moves on.
  const silent = new AbortController();
  const watchdog = setTimeout(() => silent.abort(new Error("claude not responding")), 45_000);
  const stream = client.messages.stream({
    model, max_tokens: 9000, system: SYSTEM(spec) + JSON_ONLY, messages: [{ role: "user", content: claudeContent(user) }],
    output_config: { effort: "low" }, ...(model.includes("haiku") ? { thinking: { type: "disabled" } } : {}),
  } as never, { signal: AbortSignal.any([silent.signal, AbortSignal.timeout(120_000)]) });
  stream.on("streamEvent", (ev: { type: string }) => { if (ev.type === "content_block_delta") clearTimeout(watchdog); });
  let written = 0, reported = 0;
  stream.on("text", (delta: string) => { written += delta.length; if (onChars && written - reported >= 150) { reported = written; onChars(written); } });
  const message = await stream.finalMessage().finally(() => clearTimeout(watchdog));
  if (message.stop_reason !== "end_turn") throw new Error(`claude stopped: ${message.stop_reason}`);
  const text = message.content.flatMap((b: any) => (b.type === "text" ? [b.text] : [])).join("");
  return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
}

// One level's writer: Claude for haiku/sonnet, OpenAI for luna/terra/sol. Throws if that level is off.
function writer(level: Level) {
  const id = modelId(level);
  if (!id) throw new Error(`${level} is off`);
  const claude = level === "haiku" || level === "sonnet";
  return {
    id,
    ask: (user: unknown[], spec: Spec) => (claude ? askClaude(id, user, spec) : ask(id, user, spec)),
    stream: (user: unknown[], spec: Spec, onChars: (n: number) => void) => (claude ? askClaude(id, user, spec, onChars) : askStreaming(id, user, spec, onChars)),
  };
}

// Down the chain until one model returns a game whose code parses (each gets its one fix).
async function withFallback(chain: Level[], run: (w: ReturnType<typeof writer>) => Promise<ArcadeGame>): Promise<{ game: ArcadeGame; model: string }> {
  let last: unknown = null;
  for (const level of chain) {
    try {
      const w = writer(level);
      return { game: await run(w), model: w.id };
    } catch (err) {
      last = err;
      console.error(`arcade-generate: ${level} failed, next model`, err instanceof Error ? err.message : err);
    }
  }
  throw last ?? new Error("no model available");
}

// Names the game must not redeclare or overwrite (the console's API and its own state).
const API_NAMES = ["cls", "rect", "rectb", "circ", "line", "text", "btn", "btnp", "rnd", "over", "spr", "grad", "img", "bg", "sfx", "tone", "view3d", "sprite3d", "wall", "maze"];
const CONSOLE_GLOBALS = ["P", "W", "H", "C", "HALF", "UI", "held", "prev", "state", "game", "DIFF"];

// Parse only (new Function compiles, it doesn't run the code), the two required functions, no
// clash with the console's names, not minified.
function codeProblem(code: string): string | null {
  try {
    new Function(code);
  } catch (e) {
    return `SyntaxError: ${e instanceof Error ? e.message : String(e)}`;
  }
  if (!/function\s+init\s*\(/.test(code)) return "function init() is missing";
  if (!/function\s+update\s*\(/.test(code)) return "function update() is missing";
  // Haiku once wrote `const spr = …` (then spr() threw) and `P = {…}` (the console's palette).
  const shadow = code.match(new RegExp(`\\b(?:const|let|var|function)\\s+(${API_NAMES.join("|")})\\b`));
  if (shadow) return `"${shadow[1]}" is a console function: rename your variable (never reuse ${API_NAMES.join(", ")})`;
  // Its own `let state` is fine (scoped to the game); a bare `state = …` overwrites the console's.
  const global = CONSOLE_GLOBALS.map((n) => code.match(new RegExp(`(?:^|[;{}\\s])(${n})\\s*=(?!=)`)))
    .find((m) => m && !new RegExp(`\\b(?:const|let|var)\\s+${m[1]}\\b`).test(code));
  if (global) return `"${global[1]}" is the console's own variable: keep your state in your own names (never assign ${CONSOLE_GLOBALS.join(", ")})`;
  if (code.length > 1500 && code.split("\n").length < 15) return "the code is minified on a few lines: write it readable, one statement per line";
  return null;
}

const fixRequest = (game: unknown, problem: string) => [{
  type: "input_text",
  text: `This game fails with: ${problem}\nFix it and return the full JSON again (same idea, same palette).\n${JSON.stringify(game)}`,
}];

// One repair attempt when the code doesn't even parse.
async function checked(game: ArcadeGame, w: ReturnType<typeof writer>, spec: Spec, onFixing: () => void): Promise<ArcadeGame> {
  const problem = codeProblem(game.code);
  if (!problem) return game;
  onFixing();
  const fixed = await w.ask(fixRequest(game, problem), spec);
  const again = codeProblem(fixed.code);
  if (again) throw new Error(again);
  return fixed;
}

async function db(path: string, init: RequestInit): Promise<any> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json", Prefer: "return=representation" },
  });
  if (!res.ok) throw new Error(`DB ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

const getRow = async (id: unknown) => (await db(`arcade_games?id=eq.${encodeURIComponent(String(id))}&select=*`, { method: "GET" }))[0];

const out = (row: any) => ({
  id: row.id, title: row.title, howTo: row.how_to, palette: row.palette, code: row.code, inspiredBy: row.inspired_by,
  mode: row.mode, style: row.style, idea: row.idea, buttons: row.buttons, votesUp: row.votes_up, votesDown: row.votes_down,
  creatorName: row.creator_name, res: row.res, axes: row.axes, level: levelOf(row.model), art: row.art ? { bg: row.art.bg, sheet: row.art.sheet } : null,
});

const specOf = (row: any, language: string, v2: boolean): Spec => {
  const res = Number.isInteger(row.res) && row.res >= 128 && row.res <= 512 ? row.res : 160;
  const screen = screenOfCode(row.code);
  return {
    language,
    gfx: !v2 ? "plain" : row.art ? "art" : "code",
    res: screen ? screen[0] : res,
    h: screen ? screen[1] : res,
    mode: row.mode === "3d" ? "3d" : "2d",
    style: styleId(row.style),
  };
};

// SSE: model progress while it writes, then the stored game.
function streamGame(
  chain: Level[], user: unknown[], spec: Spec,
  save: (game: ArcadeGame, model: string) => Promise<any>,
  painter?: (plan: ArtPlan) => Promise<unknown>,
): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      // A comment line every 15 s: the connection never looks dead (between models, while one
      // thinks), so the client can tell a stalled stream from a slow model.
      const ping = setInterval(() => { try { controller.enqueue(encoder.encode(": ping\n\n")); } catch { /* closed */ } }, 15_000);
      try {
        const { game, model } = await withFallback(chain, async (w) =>
          checked(await w.stream(user, spec, (chars) => send({ type: "progress", chars })), w, spec, () => send({ type: "fixing" })));
        if (painter && game.art) {
          send({ type: "painting" });
          (game as any).painted = await painter(game.art);
        }
        send({ type: "done", game: out(await save(game, model)) });
      } catch (err) {
        console.error("arcade-generate stream error", err);
        send({ type: "error" });
      }
      clearInterval(ping);
      controller.close();
    },
  });
  return new Response(stream, { headers: { ...corsHeaders, "Content-Type": "text/event-stream", "Cache-Control": "no-cache" } });
}

const buttonLabels = (b: { a?: string; b?: string; c?: string; d?: string } | undefined) => ({
  a: String(b?.a ?? "").toUpperCase().slice(0, 8),
  b: String(b?.b ?? "").toUpperCase().slice(0, 8),
  c: String(b?.c ?? "").toUpperCase().slice(0, 8),
  d: String(b?.d ?? "").toUpperCase().slice(0, 8),
});

// @ts-ignore: Deno.serve is the entry point for Supabase Edge Functions
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (!OPENAI_API_KEY) return json({ error: "OPENAI_API_KEY not configured" }, 500);

  try {
    const body = await req.json().catch(() => ({}));
    const asked = levelOf(body?.model);
    const language = typeof body?.language === "string" ? body.language.slice(0, 5) : "en";
    // A shared link's pictures: the first player whose playtest passes sends the game's screen
    // (JPEG, every preview) and a few seconds of it in play (GIF, previews that animate). Each is
    // stored once per game; what's already there is kept. No model, no credit.
    if (body?.shot?.id) {
      const image = body.shot.image == null ? "" : String(body.shot.image);
      const gif = body.shot.gif == null ? "" : String(body.shot.gif);
      if (image && (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(image) || image.length > 400_000)) return json({ error: "Bad image" }, 400);
      if (gif && (!/^data:image\/gif;base64,[A-Za-z0-9+/=]+$/.test(gif) || gif.length > 2_100_000)) return json({ error: "Bad gif" }, 400);
      if (!image && !gif) return json({ error: "Bad image" }, 400);
      const row = await getRow(body.shot.id);
      if (!row) return json({ error: "Not found" }, 404);
      const art = row.art ?? {};
      const [shot, anim] = await Promise.all([
        art.shot || !image ? art.shot ?? null : storeMedia(image, { folder: "games", publicId: `${row.id}-shot`, resourceType: "image" }),
        art.gif || !gif ? art.gif ?? null : storeMedia(gif, { folder: "games", publicId: `${row.id}-gif`, resourceType: "image" }).catch(() => null),
      ]);
      if (shot !== (art.shot ?? null) || anim !== (art.gif ?? null)) {
        await db(`arcade_games?id=eq.${row.id}`, { method: "PATCH", body: JSON.stringify({ art: { ...art, shot, gif: anim } }) });
      }
      return json({ shot, gif: anim });
    }
    const creator = body?.repair || body?.questions ? null : await creatorOf(req);
    const v2 = body?.v === 2;

    // The studio's questions for this game, asked like Claude does: 1-3 short questions, each
    // with 2-4 options and the first one recommended (Luna, no credit). Each option carries what
    // it means for the build: 2D/3D, a style, and a line for the game writer.
    if (body?.questions?.inspiredBy) {
      const q = body.questions;
      const styles = (Array.isArray(q.styles) ? q.styles : []).filter((x: unknown) => typeof x === "string" && STYLE[x as string]).slice(0, 6) as string[];
      const can3d = q.can3d === true;
      const option = {
        type: "object", additionalProperties: false, required: ["label", "description", "mode", "style", "idea"],
        properties: {
          label: { type: "string" }, description: { type: "string" },
          mode: { type: "string", enum: can3d ? ["2d", "3d"] : ["2d"] },
          style: { type: "string", enum: ["", ...styles] },
          idea: { type: "string" },
        },
      };
      const schema = {
        type: "object", additionalProperties: false, required: ["questions"],
        properties: { questions: { type: "array", items: { type: "object", additionalProperties: false, required: ["header", "question", "options"], properties: { header: { type: "string" }, question: { type: "string" }, options: { type: "array", items: option } } } } },
      };
      const data = await (await openai(JSON.stringify({
        model: MODEL_IDS.openai("luna"),
        input: [{
          role: "user",
          content: `A player wants a tiny one-screen arcade game inspired by "${String(q.inspiredBy).slice(0, 80)}" (${Array.isArray(q.genres) ? q.genres.slice(0, 4).join(", ") : ""}). ${String(q.description ?? "").replace(/\s+/g, " ").slice(0, 300)}${q.query ? `\nWhat they searched: "${String(q.query).slice(0, 120)}"` : ""}
Before building it, ask them 1 to 3 short questions, like a game designer would, in language "${language}". Only ask what really changes the game.
The first question is always which version to make; its first option is the faithful classic, e.g. "${String(q.inspiredBy).slice(0, 40)} 2D clásico" (in the player's language)${can3d ? "; a first-person 3D version (mode 3d) may be another option" : ""}. Other questions may offer a twist (setting, character, a fun rule), specific to this game. Every option says concretely what the player gets: a twist names exactly what changes (e.g. "The ghosts are cats; catnip pellets make them run away"), never a vague "with a twist" or "a new idea".
Each question: header (max 12 characters), question (one short sentence), 2 to 4 options. The FIRST option of every question is the one you recommend (the most faithful or most fun) — don't write "recommended" in it.
Each option: label (max 28 characters), description (max 70 characters, what the player gets), mode ("2d" unless it is the 3D version), style (one of: ${styles.join(", ") || "none"} — the look that fits that option, or ""), idea (one sentence in English telling the game writer what to build for this option; "" for the faithful classic).
Never ask about difficulty, lives or controls: the console already has them.`,
        }],
        max_output_tokens: 1500,
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "questions", strict: true, schema } },
      }))).json();
      const text = data.output_text ?? data.output?.flatMap((o: any) => o.content ?? []).map((c: any) => c.text ?? "").join("") ?? "";
      const cut = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
      const questions = ((JSON.parse(text).questions ?? []) as any[]).slice(0, 3).map((x) => ({
        header: cut(x.header, 16),
        question: cut(x.question, 120),
        options: ((x.options ?? []) as any[]).slice(0, 4).map((o) => ({
          label: cut(o.label, 40), description: cut(o.description, 90),
          mode: o.mode === "3d" && can3d ? "3d" : "2d", style: styles.includes(o.style) ? o.style : "", idea: cut(o.idea, 200),
        })).filter((o) => o.label),
      })).filter((x) => x.question && x.options.length >= 2);
      return json({ questions });
    }

    // The game threw (smoke test or mid-play), or its playtest found it can't be played or is
    // silent → one fix of the stored game, by the next model up (the one that wrote it missed it).
    // Streamed like a build: a whole game rewritten by a bigger model can take minutes, and a
    // silent request hung the studio on "fixing a detail".
    if (body?.repair?.id) {
      const row = await getRow(body.repair.id);
      if (!row) return json({ error: "Not found" }, 404);
      const spec = specOf(row, language, v2);
      const current = { title: row.title, howTo: row.how_to, buttons: row.buttons, axes: row.axes, palette: row.palette, code: bareCode(row.code) };
      const level = REPAIR_UP[levelOf(row.model)];
      return streamGame(chainFor(level, level === "sol"), fixRequest(current, String(body.repair.error ?? "").slice(0, 800)), spec, async (fixed, model) => (await db(`arcade_games?id=eq.${row.id}`, {
        method: "PATCH",
        body: JSON.stringify({ code: withScreen(fixed.code, spec), palette: fixed.palette, buttons: buttonLabels(fixed.buttons), axes: fixed.axes === "x" ? "x" : "xy", model }),
      }))[0]);
    }

    // Remake: the player said what to improve → a better version (stronger model), new row.
    if (body?.improve?.id) {
      const row = await getRow(body.improve.id);
      if (!row) return json({ error: "Not found" }, 404);
      const spec = specOf(row, language, v2);
      const feedback = String(body.improve.feedback ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
      const previous = { title: row.title, howTo: row.how_to, buttons: row.buttons, axes: row.axes, palette: row.palette, code: bareCode(row.code), ...(row.art ? { art: row.art.plan } : {}) };
      const user = [{
        type: "input_text",
        text: `Inspiration: ${row.inspired_by}.${row.idea ? ` Player's idea: ${row.idea}.` : ""}
The player didn't like this version. What to improve: ${feedback || "make it more fun and closer to the inspiration"}.
Rewrite the game to fix that, keeping what works${row.art ? " (the painted art stays: return the same art)" : ""}. Return the full JSON.
${JSON.stringify(previous)}`,
      }];
      return streamGame(chainFor(asked, await isPaid(creator?.creator_id ?? null)), user, spec, async (game, model) => (await db("arcade_games", {
        method: "POST",
        body: JSON.stringify({
          title: game.title.slice(0, 60), inspired_by: row.inspired_by, how_to: game.howTo.slice(0, 200),
          palette: game.palette, code: withScreen(game.code, spec), model, mode: spec.mode, style: spec.style, idea: row.idea,
          buttons: buttonLabels(game.buttons), parent_id: row.id, genres: row.genres ?? [], res: spec.res, ...creator,
          axes: game.axes === "x" ? "x" : "xy", art: row.art ?? null,
        }),
      }))[0]);
    }

    const inspiredBy = String(body?.inspiredBy ?? "").slice(0, 80);
    if (!inspiredBy) return json({ error: "Missing inspiredBy" }, 400);
    const genres = Array.isArray(body?.genres) ? body.genres.slice(0, 4).join(", ") : "";
    const description = String(body?.description ?? "").replace(/\s+/g, " ").slice(0, 600);
    const mode = body?.mode === "3d" ? "3d" : "2d", style = styleId(body?.style);
    const idea0 = String(body?.idea ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
    const [gfx, level, paid, screen] = await Promise.all([
      !v2 ? Promise.resolve<Gfx>("plain") : gfxFor({
        inspiredBy, mode, style, genres,
        year: String(body?.year ?? "").slice(0, 4),
        platforms: Array.isArray(body?.platforms) ? body.platforms.slice(0, 6).join(", ") : "",
      }),
      levelFor({ inspiredBy, genres, description, idea: idea0, mode }, asked),
      isPaid(creator?.creator_id ?? null),
      v2 && mode === "2d" ? screenFor({ inspiredBy, year: String(body?.year ?? "").slice(0, 4), platforms: Array.isArray(body?.platforms) ? body.platforms.slice(0, 6).join(", ") : "" }) : Promise.resolve(null),
    ]);
    // Painted art and 3D stay square; 2D code games take the original's screen.
    const [res, h] = gfx === "art" ? [ART_RES, ART_RES] : gfx === "code" && screen ? screen : [resFor(style, mode), resFor(style, mode)];
    const spec: Spec = { language, mode, style, gfx, res, h };
    const idea = idea0;

    const user: unknown[] = [{
      type: "input_text",
      text: `Inspiration: ${inspiredBy} (${genres}). ${description}${idea ? `\nPlayer's idea: ${idea}` : ""}`,
    }];
    // The inspiration's look (low detail, ~85 tokens): palette and mood.
    const screenshot = typeof body?.screenshot === "string" && body.screenshot.startsWith("https://") ? body.screenshot : undefined;
    if (screenshot) user.push({ type: "input_image", image_url: screenshot, detail: "low" });

    return streamGame(chainFor(level, paid), user, spec, async (game, model) => (await db("arcade_games", {
      method: "POST",
      body: JSON.stringify({
        title: game.title.slice(0, 60), inspired_by: inspiredBy, how_to: game.howTo.slice(0, 200),
        palette: game.palette, code: withScreen(game.code, spec), model, mode: spec.mode, style: spec.style, idea: idea || null,
        buttons: buttonLabels(game.buttons),
        axes: game.axes === "x" ? "x" : "xy",
        res: spec.res,
        genres: Array.isArray(body?.genres) ? body.genres.slice(0, 6).map((g: unknown) => String(g).slice(0, 40)) : [],
        art: (game as any).painted ?? null,
        ...creator,
      }),
    }))[0], gfx === "art" ? (plan) => paintArt(plan, inspiredBy, style, screenshot) : undefined);
  } catch (err) {
    console.error("arcade-generate error", err);
    return json({ error: "Could not create the game" }, 500);
  }
});
