import { describe, it, expect } from 'vitest';
import { arcadeModel, arcadeTier, nextArcadeModel } from './arcadeService';
import { buildArcadeHtml, DEFAULT_PALETTE, safeLabels, safePalette, screenOf, scriptSafe } from './arcadeRuntime';

describe('arcade model by perceived difficulty', () => {
  // The client's first guess (the server's Decisions call decides): deep systems (strategy,
  // RPG) → the strongest writer; purely simple genres stay on the cheapest one.
  it('guesses Sol when any genre is complex', () => {
    expect(arcadeTier(['Action', 'RPG'])).toBe('complex');
    expect(arcadeModel(['Strategy'])).toBe('sol');
  });
  it('guesses Luna only when every genre is simple', () => {
    expect(arcadeModel(['Puzzle', 'Arcade'])).toBe('luna');
    expect(arcadeModel(['Puzzle', 'Shooter'])).toBe('sonnet');
  });
  it('defaults to Sonnet (unknown or missing genres)', () => {
    expect(arcadeModel([])).toBe('sonnet');
  });
});

describe('remake uses a stronger model', () => {
  // The player didn't like the game: the remake must not run on the same model again,
  // and there is nothing above Sol.
  // Terra is only Sonnet's stand-in (it was slow), never a step of its own; a game Terra wrote
  // is remade by Sonnet's next step.
  it('moves Luna → Haiku → Sonnet → Sol and stays on Sol', () => {
    expect(nextArcadeModel('luna')).toBe('haiku');
    expect(nextArcadeModel('haiku')).toBe('sonnet');
    expect(nextArcadeModel('terra')).toBe('sol');
    expect(nextArcadeModel('sonnet')).toBe('sol');
    expect(nextArcadeModel('sol')).toBe('sol');
  });
});

describe('arcade console page', () => {
  // Model-written code goes inside an inline <script>; "</script>" in it would end the tag
  // and the rest of the code would render as page text.
  it('escapes a closing script tag in game code', () => {
    const html = buildArcadeHtml('function init(){} function update(){ text("</script>",0,0,1) }', DEFAULT_PALETTE);
    expect(html).not.toContain('text("</script>"');
    expect(scriptSafe('a</SCRIPT>b')).toBe('a<\\/SCRIPT>b');
  });
  // On phones a touch's pointerdown is not a user gesture (its pointerup / touchend is): waking the
  // audio only on pointerdown left every phone game silent.
  it('wakes the sound on the touch end too, and plays with an iPhone on silent', () => {
    const html = buildArcadeHtml('function init(){} function update(){}', DEFAULT_PALETTE);
    expect(html).toMatch(/\['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'\]\.forEach\(function\(n\)\{ addEventListener\(n, audio, true\)/);
    expect(html).toContain("navigator.audioSession.type = 'playback'");
  });
  // A shared link shows the game in play: the playtest's last screen and, for previews that play
  // GIFs, frames of that same play (only when a control moved the game, so it isn't a still loop).
  it('sends the playtest screen and its frames with ready', () => {
    const html = buildArcadeHtml('function init(){} function update(){}', DEFAULT_PALETTE);
    expect(html).toContain("post({ type: 'ready', problems: smoke(), shot: SHOT, frames: FRAMES })");
    expect(html).toContain('if (moved >= 0) { FRAMES = []; try { replay(moved, function(f){ if (f % 8 === 7) FRAMES.push(C.getImageData(0, 0, W, H)); }); }');
  });
  // The palette is injected into the page as code: only plain hex colors may get through.
  it('only accepts four hex colors as palette', () => {
    expect(safePalette(['#000', '#111111', '#abc', '#fff'])).toEqual(['#000', '#111111', '#abc', '#fff']);
    expect(safePalette(['red', '#000', '#000', '#000'])).toEqual(DEFAULT_PALETTE);
    expect(safePalette(['#000', '#000', '#000', '#000"];alert(1);//'])).toEqual(DEFAULT_PALETTE);
    expect(safePalette(undefined)).toEqual(DEFAULT_PALETTE);
    // New games use 8 colors (more contrast); the first ones keep 4.
    const eight = ['#000', '#111', '#222', '#333', '#444', '#555', '#666', '#fff'];
    expect(safePalette(eight)).toEqual(eight);
    expect(safePalette(eight.slice(0, 6))).toEqual(DEFAULT_PALETTE);
  });
  // The size is injected into the console page as code, and old games' code assumes 160.
  it('renders between 128 and 512 (never HD), else 160', () => {
    const canvas = (res: unknown) => buildArcadeHtml('function init(){} function update(){}', null, { res: res as number }).match(/<canvas id="c" width="(\d+)"/)?.[1];
    expect(canvas(240)).toBe('240');
    expect(canvas(320)).toBe('320');
    expect(canvas(512)).toBe('512');
    expect(canvas(undefined)).toBe('160');
    expect(canvas('240;alert(1)')).toBe('160');
    expect(canvas(1024)).toBe('160');
    expect(canvas(250)).toBe('160');
  });
    // Button labels come from the model and are shown on the controls: text only, short.
  it('keeps button labels short and plain', () => {
    expect(safeLabels({ a: 'dispara<img src=x>', b: '' })).toEqual({ a: 'DISPARAI', b: '', c: '', d: '' });
    expect(safeLabels({ a: 'saltar', b: 'golpe' })).toEqual({ a: 'SALTAR', b: 'GOLPE', c: '', d: '' });
    expect(safeLabels(null)).toEqual({ a: 'A', b: 'B', c: '', d: '' });
  });
  // The pad shows only the buttons the game uses: Pac-Man none (a START button instead), Galaga
  // and Rally-X one, a fighter up to four. Old games ({ a, b }) keep their A button.
  it('shows only the buttons the game uses (0-4), in order', () => {
    expect(safeLabels({ a: '', b: '', c: '', d: '' })).toEqual({ a: '', b: '', c: '', d: '' });
    expect(safeLabels({ a: 'humo', b: '', c: '', d: '' })).toEqual({ a: 'HUMO', b: '', c: '', d: '' });
    expect(safeLabels({ a: 'p', b: 'k', c: 'salta', d: 'bloq' })).toEqual({ a: 'P', b: 'K', c: 'SALTA', d: 'BLOQ' });
    expect(safeLabels({ a: 'p', b: '', c: 'x', d: 'y' })).toEqual({ a: 'P', b: '', c: '', d: '' });
    expect(safeLabels({ a: '', b: 'golpe' })).toEqual({ a: 'A', b: 'GOLPE', c: '', d: '' });
  });
  // A game with no buttons can't start by moving (left/right picks the difficulty on the title
  // screen), so the console gives it a START button; the difficulty choice only appears when the
  // game reads DIFF — older games ignore it and must not offer a choice that does nothing.
  it('no-button games get START; the difficulty choice only when the game uses DIFF', () => {
    const pac = buildArcadeHtml('function init(){} function update(){ var s = 1 + DIFF; }', null, { buttons: { a: '', b: '', c: '', d: '' } });
    expect(pac).toContain("START = LABELS.a || 'START'");
    expect(pac).toContain('"diff":true');
    expect(pac).not.toContain('MOVE TO START');
    const old = buildArcadeHtml('function init(){} function update(){}', null, { buttons: { a: 'fire', b: '', c: '', d: '' } });
    expect(old).toContain('"diff":false');
  });
});

describe('the original screen', () => {
  // 2D games are made at the original's own screen size (Pac-Man 224 x 288) so they look like
  // it; the size rides in the code's first line. Old games have none and stay square, and a
  // forged line can't make a huge or odd canvas.
  it('reads the screen line, else the square res', () => {
    expect(screenOf('// screen 224x288\nfunction init(){}', 224)).toEqual([224, 288]);
    expect(screenOf('// screen 288x224\nfunction init(){}', 288)).toEqual([288, 224]);
    expect(screenOf('function init(){}', 240)).toEqual([240, 240]);
    expect(screenOf('// screen 4000x288\nx', 224)).toEqual([224, 224]);
    expect(screenOf('// screen 225x288\nx', 224)).toEqual([224, 224]);
    const page = buildArcadeHtml('// screen 224x288\nfunction init(){} function update(){}', null, { res: 224 });
    expect(page).toContain('width="224" height="288"');
    expect(page).toContain('aspect-ratio:224/288');
  });
});

describe('the console maze (grid movement the models reuse)', async () => {
  // The first AI Pac-Man wrote its own grid collision, started inside a wall and never moved,
  // and its ghosts crossed walls. maze() is the console's tested movement: whatever the input
  // and speed, an actor stays in the corridors, turns only on tile centers and uses the tunnels.
  const { MAZE_JS } = await import('./arcadeRuntime');
  type Actor = { x: number; y: number; c: number; r: number; dir: number; want: number; speed: number; door: boolean };
  type Maze = { actor(c: number, r: number, s: number): Actor; step(a: Actor): void; toward(a: Actor, c: number, r: number): void;
    tile(a: Actor): [number, number]; wall(c: number, r: number, door?: boolean): boolean; x(c: number): number; y(r: number): number };
  const maze = new Function(`${MAZE_JS}; return maze;`)() as (rows: string[], ts: number, x0?: number, y0?: number) => Maze;
  const ROWS = [
    '#########',
    '#.......#',
    '#.##.##.#',
    '   .-.   ',
    '#.##.##.#',
    '#.......#',
    '#########',
  ];
  it('never lets an actor into a wall, whatever the input or speed', () => {
    const m = maze(ROWS, 8, 0, 24);
    let seed = 3;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (const speed of [0.7, 1, 1.5, 2.3]) {
      const a = m.actor(1, 1, speed);
      for (let f = 0; f < 3000; f++) {
        if (f % 7 === 0) a.want = Math.floor(rand() * 4);
        m.step(a);
        const [c, r] = m.tile(a);
        expect(m.wall(c, r)).toBe(false);
        // Always on a corridor's center line: never cutting a corner.
        expect(a.x === m.x(c) || a.y === m.y(r)).toBe(true);
      }
    }
  });
  // Sonnet's first maze() Pac-Man put Pac-Man and Blinky on wall tiles (it miscounted rows).
  it('an actor placed on a wall starts on the nearest open tile', () => {
    const m = maze(ROWS, 8, 0, 24);
    const a = m.actor(2, 2, 1); // '#', open tiles left (1,2) and above (2,1)
    expect(m.wall(a.c, a.r)).toBe(false);
    expect(Math.abs(a.c - 2) + Math.abs(a.r - 2)).toBe(1);
    expect(m.tile(m.actor(4, 3, 1))).toEqual([4, 3]); // on the door: kept (ghosts may start there)
    expect(m.tile(m.actor(1, 1, 1))).toEqual([1, 1]);
  });
  // Sonnet's second Pac-Man had one 30-char row among 28: the walls on the right bent.
  it('flags maze rows of different lengths for the playtest', () => {
    const odd = (rows: string[]) => new Function(`${MAZE_JS}; maze(${JSON.stringify(rows)}, 8); return MAZE_ODD;`)();
    expect(odd(ROWS)).toBe(false);
    expect(odd([...ROWS, '#..##..#'])).toBe(true);
  });
  it('a held direction moves the player; a wall stops it; a turn waits for the crossing', () => {
    const m = maze(ROWS, 8, 0, 24);
    const a = m.actor(1, 1, 1);
    a.want = 0; // left: a wall
    for (let f = 0; f < 20; f++) m.step(a);
    expect(m.tile(a)).toEqual([1, 1]);
    a.want = 1; // right: open
    for (let f = 0; f < 12; f++) m.step(a);
    expect(a.x).toBeGreaterThan(m.x(2));
    a.want = 3; // down, buffered: (2,2) is wall, so it turns at column 4
    for (let f = 0; f < 40; f++) m.step(a);
    expect(m.tile(a)[0]).toBe(4);
    expect(a.y).toBeGreaterThan(m.y(1));
  });
  it('wraps through the side tunnel, and only door actors pass the door', () => {
    const m = maze(ROWS, 8, 0, 24);
    const a = m.actor(1, 3, 2);
    a.want = 0;
    for (let f = 0; f < 12; f++) m.step(a);
    expect(m.tile(a)[0]).toBeGreaterThan(4); // came out on the right side
    const g = m.actor(3, 3, 1);
    g.want = 1;
    for (let f = 0; f < 30; f++) m.step(g);
    expect(m.tile(g)).toEqual([3, 3]); // stopped at the door
    g.door = true;
    for (let f = 0; f < 30; f++) m.step(g);
    expect(m.tile(g)[0]).toBeGreaterThan(4);
  });
  // Like the arcade ghosts: never straight back unless in a dead end (with the door open there is none).
  it('ghost AI reaches its target without going straight back', () => {
    const m = maze(ROWS, 8, 0, 24);
    const g = m.actor(1, 1, 1);
    g.door = true;
    let reversed = false;
    for (let f = 0; f < 400 && m.tile(g).join() !== '7,5'; f++) {
      const before = g.dir;
      m.toward(g, 7, 5);
      m.step(g);
      if (before >= 0 && g.dir === (before ^ 1)) reversed = true;
    }
    expect(m.tile(g)).toEqual([7, 5]);
    expect(reversed).toBe(false);
  });
});

describe('style categories follow the game genres', async () => {
  const { relevantCategories, lookOf, shapeOf } = await import('./arcadeStyles');
  const ids = (genres: string[]) => relevantCategories(genres).map((c) => c.id);
  // The choice must keep the inspiration's spirit: a DOOM-like shooter is offered arcade,
  // sci-fi or horror moods — never cozy farming or party minigames.
  it('a shooter gets action moods, not cozy ones', () => {
    expect(ids(['Action', 'Shooter']).slice(0, 3)).toEqual(['retro_arcade', 'cyberpunk', 'scifi']);
    expect(ids(['Action', 'Shooter'])).not.toContain('cozy');
    expect(ids(['Action', 'Shooter'])).not.toContain('party');
  });
  it('a farming sim gets cozy first', () => {
    expect(ids(['Simulation', 'RPG', 'Indie'])[0]).toBe('fantasy');
    expect(ids(['Simulation', 'Casual'])[0]).toBe('cozy');
  });
  // RAWG tags many games Casual / Family; those generic genres must not bury the one that
  // defines the game (Pac-Man is Arcade first, not a party game).
  it('Pac-Man (Arcade, Casual, Family) leads with Retro Arcade', () => {
    expect(ids(['Arcade', 'Casual', 'Family'])[0]).toBe('retro_arcade');
    expect(ids(['Casual', 'Family'])).toEqual(expect.arrayContaining(['cozy', 'party']));
  });
  // The carousel always has five clearly different moods to choose from.
  it('always five distinct styles, even for unknown genres', () => {
    for (const g of [['Indie'], ['Puzzle'], ['Action', 'Shooter'], []]) {
      expect(new Set(ids(g)).size).toBe(5);
    }
    expect(ids(['Indie'])).toEqual(['retro_arcade', 'scifi', 'cyberpunk', 'fantasy', 'platformer']);
  });
  // The controls follow the style too, so neon and retro games don't share the same buttons.
  it('buttons take the style shape', () => {
    expect(shapeOf('cyberpunk')).toBe('ring');
    expect(shapeOf('scifi')).toBe('hex');
    expect(shapeOf('retro_arcade')).not.toBe(shapeOf('cyberpunk'));
    expect(shapeOf('retro')).toBe('round');
  });
  // The modern glass pad is the standard; the retro joystick / arrows stay one tap away. Anything
  // unknown (an old saved value, a bad message from the frame) must land on the modern pad.
  it('controls default to the modern pad, retro on request', async () => {
    const { safeControls } = await import('./arcadeRuntime');
    expect(safeControls(undefined)).toBe('modern');
    expect(safeControls('joystick')).toBe('modern');
    expect(safeControls('stick')).toBe('stick');
    expect(safeControls('pad')).toBe('pad');
    const opts = (html: string) => JSON.parse(html.match(/OPTS = (\{[^\n]*?\}), C =/)?.[1] ?? '{}');
    expect(opts(buildArcadeHtml('function init(){} function update(){}', null)).controls).toBe('modern');
    expect(opts(buildArcadeHtml('function init(){} function update(){}', null, { controls: 'stick' })).controls).toBe('stick');
  });
  it('old rows keep their look', () => {
    expect(lookOf('cyberpunk')).toBe('cyberpunk');
    expect(lookOf('scifi')).toBe('cyberpunk');
    expect(lookOf('retro')).toBe('retro');
    expect(lookOf('cozy')).toBe('retro');
  });
});

describe('"Creative" relevance', async () => {
  const { sortCatalog } = await import('./arcadeService');
  const now = Date.parse('2026-10-11T12:00:00Z');
  const game = (id: string, votesUp: number, plays: number, daysAgo: number) => ({
    id, title: id, inspiredBy: '', palette: [], style: 'retro_arcade', mode: '2d' as const, genres: [],
    votesUp, plays, creatorId: null, creatorName: null, createdAt: new Date(now - daysAgo * 86_400_000).toISOString(), bg: null,
  });
  // A vote is a stronger signal than a play, and a fresh game should surface over an old one
  // with the same numbers — otherwise new creations never get seen.
  it('weighs votes over plays and favors fresh games', () => {
    const ids = (sort: 'relevance' | 'popular' | 'new' | 'top_rated') =>
      sortCatalog([game('played', 0, 5, 1), game('voted', 3, 0, 1), game('old', 3, 0, 30)], sort, now).map((g) => g.id);
    expect(ids('relevance')).toEqual(['voted', 'played', 'old']);
    expect(ids('popular')[0]).toBe('played');
    expect(ids('new')[2]).toBe('old');
    expect(ids('top_rated').slice(0, 2)).toEqual(['voted', 'old']);
  });
});
