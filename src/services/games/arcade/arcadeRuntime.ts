// Curios Arcade fantasy console (WASM-4-like): the fixed, hand-written half of every
// AI-made game. The model only writes init()/update() against this API (see the
// arcade-generate edge function prompt), so the console — screen, palette (4 or 8 colors),
// touch pad (modern glass, or retro joystick / arrows) + A/B, 8-bit sound effects, 60 fps loop, PRESS A / GAME OVER
// screens — is tested once and always works.
// Runs in a sandboxed iframe (allow-scripts only): no storage, cookies or app access, so
// a game can't save anything — every run starts from zero, like an arcade cabinet.
//
// Messages to the parent: { arcade: 'ready' } after the smoke test, { arcade: 'error', message },
// { arcade: 'start' } when a run starts from the title, { arcade: 'over', score } at each game over,
// { arcade: 'controls', mode } when the player switches modern / joystick / arrows, { arcade: 'volume', level }.
// From the parent: { arcadeCmd: 'restart' }, { arcadeCmd: 'key', key, down }.

export const DEFAULT_PALETTE = ['#e0f8cf', '#86c06c', '#306850', '#071821'];

/** Four (first games) or eight #rgb/#rrggbb colors, else the default palette. */
export function safePalette(palette: unknown): string[] {
  const ok = Array.isArray(palette) && (palette.length === 4 || palette.length === 8) && palette.every((c) => typeof c === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c));
  return ok ? (palette as string[]) : DEFAULT_PALETTE;
}

/** UI colors around a game (score sheet, catalog card) by role, for 4- and 8-color palettes. */
export function paletteRoles(palette: unknown): { bg: string; line: string; accent: string; accent2: string; text: string } {
  const p = safePalette(palette);
  return p.length >= 8
    ? { bg: p[0], line: p[1], accent: p[3], accent2: p[4], text: p[7] }
    : { bg: p[0], line: p[1], accent: p[2], accent2: p[2], text: p[3] };
}

/** Game code inside an inline <script>: a literal "</script" would end the tag early. */
export function scriptSafe(code: string): string {
  return code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
}

/** Tile mazes for the console (Pac-Man, Bomberman, Dig Dug…): grid movement written once and
 *  tested, so the model never writes its own grid collision (the first AI Pac-Man drew the maze
 *  16 px lower than it collided, started inside a wall and never moved). Exported for tests. */
export const MAZE_JS = String.raw`
// rows = array of strings, one char per tile of ts px, drawn from (x0, y0). '#' (or the chars in
// solid) blocks; '-' is a door only actors with door: true pass. Actors go tile to tile: they turn
// only on a tile's center, stop at walls, reverse at once and wrap through side tunnels (an open
// first/last column). Directions are the pad's: 0 LEFT 1 RIGHT 2 UP 3 DOWN.
// MAZE_ODD: rows of different lengths (a miscounted row shifts the walls) — the playtest reports it.
var MDX = [-1, 1, 0, 0], MDY = [0, 0, -1, 1], MAZE_ODD = false;
function maze(rows, ts, x0, y0, solid){
  var m = { g: rows.map(function(r){ return String(r).split(''); }), ts: ts, x0: x0 || 0, y0: y0 || 0, solid: solid || '#', v: 0 };
  m.cols = Math.max.apply(null, rows.map(function(r){ return String(r).length; })); m.rows = rows.length;
  if (rows.some(function(r){ return String(r).length !== m.cols; })) MAZE_ODD = true;
  function wrap(c){ return ((c % m.cols) + m.cols) % m.cols; }
  m.at = function(c, r){ return r < 0 || r >= m.rows ? m.solid[0] : m.g[r][wrap(c)] || ' '; };
  m.set = function(c, r, ch){ if (!m.g[r]) return; var old = m.g[r][wrap(c)]; m.g[r][wrap(c)] = ch; if (m.solid.indexOf(old) >= 0 || m.solid.indexOf(ch) >= 0) m.v++; };
  m.wall = function(c, r, door){ var ch = m.at(c, r); return m.solid.indexOf(ch) >= 0 || (ch === '-' && !door); };
  m.x = function(c){ return m.x0 + c*ts + ts/2; };
  m.y = function(r){ return m.y0 + r*ts + ts/2; };
  m.tile = function(a){ return [wrap(Math.floor((a.x - m.x0)/ts)), Math.floor((a.y - m.y0)/ts)]; };
  // Placed on a wall (models miscount rows: Sonnet's first Pac-Man started inside one), it starts
  // on the nearest open tile instead, same row first.
  m.actor = function(c, r, speed){
    for (var d = 0; d < 9 && m.wall(c, r, true); d++) for (var k = 0; k <= 2*d; k++) {
      var dr = k % 2 ? (k + 1)/2 : -k/2, dc = d - Math.abs(dr);
      if (!m.wall(c - dc, r + dr, true)) { c -= dc; r += dr; break; }
      if (!m.wall(c + dc, r + dr, true)) { c += dc; r += dr; break; }
    }
    return { x: m.x(c), y: m.y(r), c: c, r: r, dir: -1, want: -1, speed: speed || 1, door: false };
  };
  m.can = function(a, d){ return d >= 0 && d < 4 && !m.wall(a.c + MDX[d], a.r + MDY[d], a.door); };
  // (a.c, a.r) is the tile the actor is heading to (or standing on). Blocked, it keeps facing its
  // way (dir), so the ghost AI still knows where it came from.
  m.step = function(a){
    if (a.dir >= 0 && a.want === (a.dir ^ 1) && (a.x !== m.x(a.c) || a.y !== m.y(a.r))) { a.c -= MDX[a.dir]; a.r -= MDY[a.dir]; a.dir = a.want; }
    var left = a.speed;
    for (var n = 0; n < 8 && left > 0; n++) {
      var tx = m.x(a.c), ty = m.y(a.r), d = Math.abs(tx - a.x) + Math.abs(ty - a.y);
      if (d > left) { a.x += Math.sign(tx - a.x)*left; a.y += Math.sign(ty - a.y)*left; return; }
      a.x = tx; a.y = ty; left -= d;
      if (a.c < 0 || a.c >= m.cols) { a.c = wrap(a.c); a.x = m.x(a.c); }
      if (m.can(a, a.want)) a.dir = a.want;
      if (!m.can(a, a.dir)) return;
      a.c += MDX[a.dir]; a.r += MDY[a.dir];
    }
  };
  // Ghost AI: at the next crossing take the open way (never straight back) nearest the target tile.
  m.toward = function(a, tc, tr){
    var best = -1, bd = 1e9;
    for (var d = 0; d < 4; d++) {
      if ((a.dir >= 0 && d === (a.dir ^ 1)) || m.wall(a.c + MDX[d], a.r + MDY[d], a.door)) continue;
      var dx = a.c + MDX[d] - tc, dy = a.r + MDY[d] - tr;
      if (dx*dx + dy*dy < bd) { bd = dx*dx + dy*dy; best = d; }
    }
    a.want = best >= 0 ? best : a.dir >= 0 ? a.dir ^ 1 : -1;
  };
  // Walls as outlines (like the arcade mazes), drawn once into a cache until a wall tile changes;
  // dots, blinking power pellets and the door every frame.
  m.draw = function(wc, dc, doorc){
    var key = m.v + ':' + wc;
    if (m.key !== key) { m.key = key; m.cv = m.cv || document.createElement('canvas'); m.cv.width = W; m.cv.height = H; var keep = C; C = m.cv.getContext('2d'); outline(m, wc); C = keep; }
    C.drawImage(m.cv, 0, 0);
    var s = Math.max(2, ts/4|0);
    for (var r = 0; r < m.rows; r++) for (var c = 0; c < m.cols; c++) {
      var ch = m.g[r][c], x = m.x0 + c*ts, y = m.y0 + r*ts;
      if (ch === '.') rect(x + (ts - s)/2, y + (ts - s)/2, s, s, dc);
      else if (ch === 'o' && (t >> 3) % 2 === 0) circ(x + ts/2, y + ts/2, ts*0.42, dc);
      else if (ch === '-') rect(x, y + ts/2 - 1, ts, 2, doorc === undefined ? dc : doorc);
    }
  };
  return m;
}
function outline(m, wc){
  var k = m.ts, i = Math.max(1, k/4|0);
  function solid(c, r){ if (c < 0 || c >= m.cols || r < 0 || r >= m.rows) return true; var h = m.g[r][c] || ' '; return m.solid.indexOf(h) >= 0 || h === '-'; }
  for (var r = 0; r < m.rows; r++) for (var c = 0; c < m.cols; c++) {
    if (m.solid.indexOf(m.g[r][c]) < 0) continue;
    var x = m.x0 + c*k, y = m.y0 + r*k, L = !solid(c-1, r), R = !solid(c+1, r), U = !solid(c, r-1), D = !solid(c, r+1);
    var y0 = U ? y + i : y, y1 = D ? y + k - 1 - i : y + k - 1, x0 = L ? x + i : x, x1 = R ? x + k - 1 - i : x + k - 1;
    if (L) rect(x + i, y0, 1, y1 - y0 + 1, wc);
    if (R) rect(x + k - 1 - i, y0, 1, y1 - y0 + 1, wc);
    if (U) rect(x0, y + i, x1 - x0 + 1, 1, wc);
    if (D) rect(x0, y + k - 1 - i, x1 - x0 + 1, 1, wc);
    // Inner corners: both sides are wall but the diagonal is open.
    if (!L && !U && !solid(c-1, r-1)) { rect(x + i, y, 1, i, wc); rect(x, y + i, i + 1, 1, wc); }
    if (!R && !U && !solid(c+1, r-1)) { rect(x + k - 1 - i, y, 1, i, wc); rect(x + k - 1 - i, y + i, i + 1, 1, wc); }
    if (!L && !D && !solid(c-1, r+1)) { rect(x + i, y + k - i, 1, i, wc); rect(x, y + k - 1 - i, i + 1, 1, wc); }
    if (!R && !D && !solid(c+1, r+1)) { rect(x + k - 1 - i, y + k - i, 1, i, wc); rect(x + k - 1 - i, y + k - 1 - i, i + 1, 1, wc); }
  }
}
`;

/** What the playtest found, sent to the model that fixes the game (English, like its prompt).
 *  "input" = the game can't be played; "maze" / "sound" = it can, with a bent maze / silently. */
export const PLAYTEST_PROBLEMS = {
  input: "Playtest: holding each direction of the pad (and each button) for 4 seconds changes nothing on screen, so the player can't move or act. Check the player starts inside a corridor (not in a wall), that collisions and drawing use the same coordinates, and that the input is read every frame. For a maze or tile grid use the console's maze() helper.",
  maze: "Playtest: the rows given to maze() are not all the same length, so a miscounted row shifts the walls. Count every row: each must have exactly as many characters as the first.",
  sound: "Playtest: no sound in 10 seconds of play. Call sfx() with one of its names ('shoot','laser','hit','explode','coin','blip','jump','power','hurt','step','win') or tone() on every important event.",
};
export type PlaytestProblem = keyof typeof PLAYTEST_PROBLEMS;

const RUNTIME = String.raw`
// W x H: square, or the original game's own screen (e.g. Pac-Man's 224 x 288).
var W = __RES__, H = __H__, HALF = W/2, UI = Math.min(W, H)/160, P = __PALETTE__, LABELS = __LABELS__, OPTS = __OPTS__, C = document.getElementById('c').getContext('2d');
C.imageSmoothingEnabled = false;
var held = [0,0,0,0,0,0,0,0], prev = [0,0,0,0,0,0,0,0], t = 0, state = 'title', score = 0, overAt = 0, game = null;
// Difficulty, picked with left/right on the title screen when the game reads it: 0 EASY (default), 1 NORMAL, 2 HARD.
var DIFF = 0, DNAME = ['EASY', 'NORMAL', 'HARD'];
// A game with no buttons (Pac-Man) gets a START button in A's place, hidden while playing.
var NOBTN = !LABELS.a, START = LABELS.a || 'START';
function col(c){ var n = P.length; return P[(((c|0)%n)+n)%n]; }
function cls(c){ C.fillStyle = col(c||0); C.fillRect(0,0,W,H); }
function rect(x,y,w,h,c){ C.fillStyle = col(c); C.fillRect(x|0,y|0,w|0,h|0); }
function rectb(x,y,w,h,c){ C.strokeStyle = col(c); C.lineWidth = 1; C.strokeRect((x|0)+.5,(y|0)+.5,(w|0)-1,(h|0)-1); }
function circ(x,y,r,c){ C.fillStyle = col(c); C.beginPath(); C.arc(x,y,Math.max(0,r),0,7); C.fill(); }
function line(a,b,x,y,c){ C.strokeStyle = col(c); C.lineWidth = 1; C.beginPath(); C.moveTo((a|0)+.5,(b|0)+.5); C.lineTo((x|0)+.5,(y|0)+.5); C.stroke(); }
// 8-bit sound: a few synthesized effects and a tone() for melodies. Silent during the smoke
// test and at volume 0; the AudioContext starts on the first touch / key (browser rule).
// Volume: 0 off … 3 full, set with the console's speaker button.
var AC = null, VOL = [0, 1, 2, 3].indexOf(OPTS.volume) >= 0 ? OPTS.volume : 3, GAIN = [0, .3, .6, 1], QUIET = true, LAST = {}, NOISE = null, SOUNDS = 0;
// A touch's pointerdown is not a user gesture to the browser (only its pointerup / touchend is),
// so on phones the context must also be woken there. 'playback' lets an iPhone with the ringer
// switch on silent still sound, like a video does; the speaker button still mutes the game.
function audio(){
  if (!AC) { try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
  if (AC && AC.state !== 'running') AC.resume();
}
['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach(function(n){ addEventListener(n, audio, true); });
function live(){ return !QUIET && VOL > 0 && AC && AC.state === 'running'; }
function tone(f, ms, wave, vol, f2){
  SOUNDS++; if (!live()) return;
  var t0 = AC.currentTime, d = Math.max(.02, (ms || 100)/1000), o = AC.createOscillator(), g = AC.createGain();
  o.type = wave || 'square'; o.frequency.setValueAtTime(Math.max(20, f), t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + d);
  g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime((vol || .1)*GAIN[VOL], t0 + .005); g.gain.exponentialRampToValueAtTime(.0001, t0 + d);
  o.connect(g); g.connect(AC.destination); o.start(t0); o.stop(t0 + d + .02);
}
function noise(ms, vol, from, to){
  SOUNDS++; if (!live()) return;
  if (!NOISE) { NOISE = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); var ch = NOISE.getChannelData(0); for (var i = 0; i < ch.length; i++) ch[i] = Math.random()*2 - 1; }
  var t0 = AC.currentTime, d = ms/1000, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = NOISE; f.type = 'lowpass'; f.frequency.setValueAtTime(from, t0); f.frequency.exponentialRampToValueAtTime(to, t0 + d);
  g.gain.setValueAtTime(vol*GAIN[VOL], t0); g.gain.exponentialRampToValueAtTime(.0001, t0 + d);
  s.connect(f); f.connect(g); g.connect(AC.destination); s.start(t0); s.stop(t0 + d);
}
var SFX = {
  shoot: function(){ tone(880, 110, 'square', .07, 220); },
  laser: function(){ tone(1400, 160, 'sawtooth', .06, 300); },
  hit: function(){ noise(140, .22, 3000, 400); },
  explode: function(){ noise(450, .3, 2200, 80); },
  coin: function(){ tone(988, 60, 'square', .07); setTimeout(function(){ tone(1319, 110, 'square', .07); }, 60); },
  blip: function(){ tone(620, 45, 'square', .05); },
  jump: function(){ tone(300, 150, 'square', .07, 720); },
  power: function(){ [523, 659, 784, 1047].forEach(function(f, i){ setTimeout(function(){ tone(f, 80, 'triangle', .09); }, i*70); }); },
  hurt: function(){ tone(260, 280, 'sawtooth', .09, 60); },
  step: function(){ tone(90, 70, 'square', .1); },
  win: function(){ [523, 659, 784, 1047, 1319].forEach(function(f, i){ setTimeout(function(){ tone(f, 110, 'square', .07); }, i*90); }); }
};
function sfx(name){ var now = Date.now(); if (LAST[name] && now - LAST[name] < 35) return; LAST[name] = now; if (SFX[name]) SFX[name](); }
function gameOverJingle(){ [392, 330, 262, 196].forEach(function(f, i){ setTimeout(function(){ tone(f, 160, 'square', .07); }, i*140); }); }

var FONT = {A:11245,B:27566,C:14627,D:27502,E:31143,F:31140,G:14699,H:23533,I:29847,J:4714,K:23469,L:18727,M:24557,N:27501,O:11114,P:27556,Q:11123,R:27565,S:14478,T:29842,U:23407,V:23402,W:23549,X:23213,Y:23186,Z:29351,0:31599,1:11415,2:25255,3:25230,4:23497,5:31118,6:14831,7:29330,8:31727,9:31694,'.':2,',':20,':':1040,'!':9346,'?':25218,'-':448,'+':1488,'/':4772,"'":9216,'(':5265,')':17556,'%':21157,'=':3640,'*':2728,'<':5393,'>':17492,'#':24445,'_':7,'"':23040};
// Pixel text (3x5 glyphs, 4px per char at scale 1): crisp blocks, Minecraft-like. Accents dropped.
function text(s,x,y,c,k){
  k = k || 1; C.fillStyle = col(c);
  var str = String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  for (var i = 0; i < str.length; i++) {
    var g = FONT[str[i]];
    if (g) for (var b = 0; b < 15; b++) if (g >> (14 - b) & 1) C.fillRect((x|0) + (i*4 + b%3)*k, (y|0) + ((b/3)|0)*k, k, k);
  }
}
function textw(s,k){ return String(s).length*4*(k||1) - (k||1); }

// 3D (raycaster, Wolfenstein/DOOM-like). map: array of strings, '.' = floor, '#' or a digit = wall (digit = its color).
var ZB = new Float32Array(W), CAM = { x: 0, y: 0, a: 0, f: 1.05 }, IMG = C.createImageData(W, W), PIX = new Uint32Array(IMG.data.buffer), RGB = [];
function rgba(c){ var h = col(c).slice(1); if (h.length === 3) h = h.replace(/./g, '$&$&'); var n = parseInt(h, 16); return (255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16); }
function wall(map,x,y){ var row = map[Math.floor(y)]; var ch = row && row[Math.floor(x)]; return ch === undefined || (ch !== '.' && ch !== ' '); }
function view3d(map,px,py,a){
  CAM.x = px; CAM.y = py; CAM.a = a;
  for (var i = 0; i < P.length; i++) RGB[i] = rgba(i);
  for (var x = 0; x < W; x++) {
    var ra = a + (x/W - 0.5)*CAM.f, dx = Math.cos(ra), dy = Math.sin(ra);
    var mx = Math.floor(px), my = Math.floor(py), ddx = Math.abs(1/dx), ddy = Math.abs(1/dy);
    var sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
    var sdx = (dx < 0 ? px - mx : mx + 1 - px)*ddx, sdy = (dy < 0 ? py - my : my + 1 - py)*ddy, side = 0, ch = '3';
    for (var n = 0; n < 64; n++) {
      if (sdx < sdy) { sdx += ddx; mx += sx; side = 0; } else { sdy += ddy; my += sy; side = 1; }
      var row = map[my]; ch = row ? row[mx] : undefined;
      if (ch === undefined) { ch = '3'; break; }
      if (ch !== '.' && ch !== ' ') break;
    }
    var d = (side === 0 ? sdx - ddx : sdy - ddy)*Math.cos(ra - a); ZB[x] = d;
    var h = Math.min(W, W/Math.max(d, 0.01)), top = (HALF - h/2)|0, bot = (HALF + h/2)|0;
    var wc = RGB[/[1-9]/.test(ch) && +ch < P.length ? +ch : 2], shade = side === 1 || d > 7;
    for (var y = 0; y < W; y++) {
      var v = y < top ? RGB[0] : y >= bot ? RGB[1] : (shade && ((x + y) & 1) ? RGB[0] : wc);
      PIX[y*W + x] = v;
    }
  }
  C.putImageData(IMG, 0, 0);
}
// Billboard standing on the floor at (x,y), hidden behind walls. Returns its screen box or null.
function sprite3d(sx,sy,c,s){
  s = s || 0.5;
  var dx = sx - CAM.x, dy = sy - CAM.y, d = Math.sqrt(dx*dx + dy*dy); if (d < 0.2) return null;
  var ang = Math.atan2(dy, dx) - CAM.a; while (ang > Math.PI) ang -= 2*Math.PI; while (ang < -Math.PI) ang += 2*Math.PI;
  if (Math.abs(ang) > CAM.f/2 + 0.3) return null;
  var pd = d*Math.cos(ang), h = Math.min(2*W, W*s/pd), w = h, cx = (ang/CAM.f + 0.5)*W;
  var x0 = Math.round(cx - w/2), y0 = Math.round(HALF + HALF/pd - h), shown = false;
  C.fillStyle = col(c);
  for (var x = Math.max(0, x0); x < Math.min(W, x0 + w); x++) if (pd < ZB[x]) { C.fillRect(x, y0, 1, Math.ceil(h)); shown = true; }
  return shown ? { x: x0, y: y0, w: Math.round(w), h: Math.round(h), d: pd } : null;
}
// Pixel-art sprite: one string per row, one character per pixel — '0'-'9' and 'a'-'v' = palette
// color 0-31, '.' = transparent. Drawn k times bigger, mirrored when flip. Cached per drawing.
var SPR = {};
function spr(rows,x,y,k,flip){
  k = k || 1;
  var key = rows.join('/'), c = SPR[key];
  if (!c) {
    c = SPR[key] = document.createElement('canvas'); c.height = rows.length; c.width = Math.max.apply(null, rows.map(function(r){ return r.length; }));
    var g = c.getContext('2d');
    for (var j = 0; j < rows.length; j++) for (var i = 0; i < rows[j].length; i++) { var n = parseInt(rows[j][i], 32); if (n >= 0) { g.fillStyle = col(n); g.fillRect(i, j, 1, 1); } }
  }
  if (flip) { C.save(); C.translate((x|0) + c.width*k, y|0); C.scale(-1, 1); C.drawImage(c, 0, 0, c.width*k, c.height*k); C.restore(); }
  else C.drawImage(c, x|0, y|0, c.width*k, c.height*k);
}
// Vertical blend through palette colors with ordered dithering (skies, light, water). Cached.
var BAYER = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5], GRAD = {};
function grad(x,y,w,h,cols){
  var key = [w, h].concat(cols).join(','), c = GRAD[key];
  if (!c) {
    c = GRAD[key] = document.createElement('canvas'); c.width = Math.max(1, w|0); c.height = Math.max(1, h|0);
    var g = c.getContext('2d');
    for (var j = 0; j < c.height; j++) for (var i = 0; i < c.width; i++) {
      var p = j/c.height*(cols.length - 1), a = Math.floor(p), f = p - a;
      g.fillStyle = col(f*16 > BAYER[(j & 3)*4 + (i & 3)] ? cols[Math.min(a + 1, cols.length - 1)] : cols[a]);
      g.fillRect(i, j, 1, 1);
    }
  }
  C.drawImage(c, x|0, y|0);
}
${MAZE_JS}
// AI-painted art (when the game has it): a background and a 3x3 sheet of sprites on magenta,
// cut out once loaded. Until then (and in the smoke test) img() draws a plain box.
var SLOTS = ['hero','hero2','enemy','enemy2','boss','item','shot','tile','decor'], ART = { bg: null, spr: {} };
function loadArt(){
  var a = OPTS.art; if (!a) return;
  if (a.bg) { var b = new Image(); b.crossOrigin = 'anonymous'; b.onload = function(){
    var h = W, w = Math.round(b.width*h/b.height), c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, w, h); ART.bg = c; }; b.src = a.bg; }
  if (a.sheet) { var s = new Image(); s.crossOrigin = 'anonymous'; s.onload = function(){ cutSheet(s); }; s.src = a.sheet; }
}
function cutSheet(im){
  var cw = Math.floor(im.width/3), ch = Math.floor(im.height/3), big = document.createElement('canvas'); big.width = cw; big.height = ch;
  var g = big.getContext('2d', { willReadFrequently: true }), max = Math.round(W/6);
  SLOTS.forEach(function(name, n){
    g.clearRect(0, 0, cw, ch); g.drawImage(im, (n%3)*cw, Math.floor(n/3)*ch, cw, ch, 0, 0, cw, ch);
    var d = g.getImageData(0, 0, cw, ch), px = d.data, x0 = cw, y0 = ch, x1 = -1, y1 = -1;
    for (var i = 0; i < px.length; i += 4) {
      var r = px[i], gg = px[i+1], bb = px[i+2];
      if (r - gg > 70 && bb - gg > 70 && Math.abs(r - bb) < 90) px[i+3] = 0;
      else { var x = (i/4) % cw, y = Math.floor(i/4/cw); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return;
    g.putImageData(d, 0, 0);
    var bw = x1 - x0 + 1, bh = y1 - y0 + 1, k = Math.min(1, max/Math.max(bw, bh)), out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(bw*k)); out.height = Math.max(1, Math.round(bh*k));
    var o = out.getContext('2d'); o.imageSmoothingQuality = 'high'; o.drawImage(big, x0, y0, bw, bh, 0, 0, out.width, out.height);
    // Hard pixel edges: no half-transparent fringe.
    var od = o.getImageData(0, 0, out.width, out.height); for (var j = 3; j < od.data.length; j += 4) od.data[j] = od.data[j] < 140 ? 0 : 255; o.putImageData(od, 0, 0);
    ART.spr[name] = out;
  });
}
// Background scrolled by sx pixels (back and forth, no seam); cls() color until it loads.
function bg(sx){
  var b = ART.bg; if (!b) { cls(0); return; }
  var span = Math.max(1, b.width - W), o = ((sx || 0) % (2*span) + 2*span) % (2*span);
  C.drawImage(b, -(o > span ? 2*span - o : o)|0, 0);
}
// Sprite slot fitted in the w x h box (feet on the bottom edge), mirrored when flip.
function img(name,x,y,w,h,flip){
  var s = ART.spr[name];
  if (!s) { rect(x, y, w, h, 2 + SLOTS.indexOf(name) % 4); return; }
  var k = Math.min(w/s.width, h/s.height), dw = s.width*k, dh = s.height*k, dx = x + (w - dw)/2, dy = y + h - dh;
  if (flip) { C.save(); C.translate((dx + dw)|0, dy|0); C.scale(-1, 1); C.drawImage(s, 0, 0, dw|0, dh|0); C.restore(); }
  else C.drawImage(s, dx|0, dy|0, dw|0, dh|0);
}
loadArt();

function btn(i){ return !!held[i]; }
function btnp(i){ return !!held[i] && !prev[i]; }
function rnd(n){ return Math.random()*(n===undefined?1:n); }
function over(s){ if (state === 'play' || state === 'smoke') { score = Math.max(0, Math.floor(+s||0)); state = state === 'smoke' ? 'smoke-over' : 'over'; } }
function post(m){ parent.postMessage(Object.assign({ arcade: true }, m), '*'); }
function fail(e){ state = 'error'; post({ type: 'error', message: String(e && e.message || e).slice(0, 300) }); cls(0); center('ERROR', H/2 - 4*UI, 3, 2); }
// The console's own screens (PRESS A, GAME OVER) scale with the resolution.
function center(s,y,c,k){ k = Math.max(1, Math.round((k||1)*UI)); text(s, HALF - textw(s,k)/2, y, c, k); }
function box(lines){ var u = UI, x = HALF - 64*u, y = H/2 - 30*u; rect(x,y,128*u,60*u,0); rectb(x,y,128*u,60*u,3); rectb(x+2*u,y+2*u,124*u,56*u,2); lines.forEach(function(l,i){ center(l, y + (8 + i*16)*u, 3, i === 0 ? 2 : 1); }); }

// Smoke test: init + 600 frames with random input. Catches most runtime bugs before play.
// Then the playtest: does the game answer the controls, and does it make any sound?
function smoke(){
  game.init(); state = 'smoke';
  for (var f = 0; f < 600; f++) {
    for (var i = 0; i < 8; i++) held[i] = Math.random() < 0.3 ? 1 : 0;
    t = f; game.update(); prev = held.slice();
    if (state === 'smoke-over') { game.init(); state = 'smoke'; }
  }
  var problems = playtest();
  held = [0,0,0,0,0,0,0,0]; prev = held.slice(); t = 0; state = 'title'; QUIET = false;
  return problems;
}
// The same start played from the same random seed, once idle and once pressing one control
// (released briefly every 24 frames, for games that only read a fresh press); if no control
// ever changes the screen after 4 s, the player can't play.
// grab: called with each frame number, after the frame is drawn (the shared link's GIF).
function replay(input, grab){
  var R = Math.random, s = 7;
  Math.random = function(){ s = (s*1664525 + 1013904223) >>> 0; return s/4294967296; };
  try {
    game.init(); state = 'smoke';
    for (var f = 0; f < 240 && state === 'smoke'; f++) {
      held = [0,0,0,0,0,0,0,0]; if (input >= 0 && f % 24 < 20) held[input] = 1;
      t = f; game.update(); prev = held.slice();
      if (grab) grab(f);
    }
    return C.getImageData(0, 0, W, H).data;
  } finally { Math.random = R; }
}
// The playtest's last screen (the game in play) is the picture a shared link shows; FRAMES, every
// 8th frame of that same play (4 s at 7.5 frames a second), its GIF.
var SHOT = '', FRAMES = [];
function playtest(){
  var still = replay(-1), moved = -1;
  var inputs = (OPTS.axes === 'x' ? [0, 1] : [0, 1, 2, 3]).concat(NOBTN ? [] : ['a', 'b', 'c', 'd'].map(function(k, i){ return LABELS[k] ? 4 + i : -1; }).filter(function(i){ return i >= 0; }));
  for (var n = 0; n < inputs.length && moved < 0; n++) {
    var shot = replay(inputs[n]);
    for (var j = 0; j < shot.length; j += 4) if (shot[j] !== still[j] || shot[j+1] !== still[j+1] || shot[j+2] !== still[j+2]) { moved = inputs[n]; break; }
  }
  try { SHOT = C.canvas.toDataURL('image/png'); } catch (e) {}
  if (moved >= 0) { FRAMES = []; try { replay(moved, function(f){ if (f % 8 === 7) FRAMES.push(C.getImageData(0, 0, W, H)); }); } catch (e) { FRAMES = []; } }
  return (moved >= 0 ? [] : ['input']).concat(MAZE_ODD ? ['maze'] : [], SOUNDS ? [] : ['sound']);
}

function go(){ return btnp(4); }
function pickDiff(){ var d = DIFF + (btnp(1) ? 1 : 0) - (btnp(0) ? 1 : 0); if (d !== DIFF && d >= 0 && d <= 2) { DIFF = d; sfx('blip'); } }
var SV = null;
function startBtn(){ var v = NOBTN && state === 'play' ? 'hidden' : ''; if (v !== SV) { SV = v; document.getElementById('wA').style.visibility = v; } }
function frame(){
  try {
    if (state === 'title') { if (OPTS.diff) pickDiff(); cls(0); box(['PRESS ' + START, OPTS.diff ? '< ' + DNAME[DIFF] + ' >' : '', '']); if (go()) { game.init(); t = 0; state = 'play'; post({ type: 'start' }); } }
    else if (state === 'play') { game.update(); t++; if (state === 'over') { overAt = t; gameOverJingle(); post({ type: 'over', score: score }); } }
    else if (state === 'over') { box(['GAME OVER', 'SCORE ' + score, START + ': RETRY']); if (t - overAt > 30 && go()) { game.init(); state = 'play'; } t++; }
  } catch (e) { fail(e); }
  prev = held.slice();
  startBtn();
}

// Fixed 60 updates per second whatever the screen refresh rate.
var last = 0, acc = 0;
function loop(now){
  if (state === 'error') return;
  acc += Math.min(100, now - (last || now)); last = now;
  while (acc >= 1000/60) { frame(); acc -= 1000/60; }
  requestAnimationFrame(loop);
}

// The page's "Play again" button: restart right away from the GAME OVER screen.
addEventListener('message', function(e){
  if (e.data && e.data.arcadeCmd === 'restart' && state === 'over') { game.init(); t = 0; state = 'play'; }
  // Keys pressed while the page (not the game frame) has the focus, forwarded by the page.
  if (e.data && e.data.arcadeCmd === 'key' && e.data.key in KEYS) { held[KEYS[e.data.key]] = e.data.down ? 1 : 0; if (e.data.down) audio(); }
});
// Keyboard (desktop): arrows or WASD move, Space / Enter / Z = A, X = B, C = C, V = D.
var KEYS = { ArrowLeft: 0, ArrowRight: 1, ArrowUp: 2, ArrowDown: 3, a: 0, A: 0, d: 1, D: 1, w: 2, W: 2, s: 3, S: 3, ' ': 4, Enter: 4, z: 4, Z: 4, x: 5, X: 5, c: 6, C: 6, v: 7, V: 7 };
addEventListener('keydown', function(e){ if (e.key in KEYS) { held[KEYS[e.key]] = 1; e.preventDefault(); } });
addEventListener('keyup', function(e){ if (e.key in KEYS) held[KEYS[e.key]] = 0; });
// Controls drawn as pixel art in the game's own palette (tiny canvases scaled up, like the
// game screen), by color role so 4- and 8-color palettes both work: joystick or arrow pad
// (switchable; ◀ ▶ only for left/right games), A/B with a 1-pixel "3D" edge that sinks when
// pressed, labels in the console's pixel font.
var ROLE = P.length >= 8 ? { bg: 0, edge: 1, ring: 2, knob: 3, a: 3, b: 4, text: 7, shineA: 7, shineB: 7 }
                         : { bg: 0, edge: 1, ring: 1, knob: 2, a: 2, b: 3, text: 3, shineA: 3, shineB: 2 };
// Button shape follows the style: round (classic arcade), ring (neon outline), hex (sci-fi),
// gem (fantasy diamond), square (blocks).
var SHAPE = OPTS.shape || 'round';
function inside(dx, dy, r){
  var ax = Math.abs(dx), ay = Math.abs(dy);
  if (SHAPE === 'square') return ax <= r*.86 && ay <= r*.86;
  if (SHAPE === 'gem') return ax + ay <= r*1.15;
  if (SHAPE === 'hex') return ay <= r*.88 && ax*.88 + ay*.5 <= r*.9;
  return dx*dx + dy*dy <= r*r;
}
function disc(g, cx, cy, r, color){ g.fillStyle = color; for (var y = 0; y < g.canvas.height; y++) for (var x = 0; x < g.canvas.width; x++) if (inside(x + .5 - cx, y + .5 - cy, r)) g.fillRect(x, y, 1, 1); }
// Neon rings: the shape's outline only, dark inside.
function face(g, cx, cy, r, color){ disc(g, cx, cy, r, color); if (SHAPE === 'ring') disc(g, cx, cy, r - 2, P[ROLE.bg]); }
function drawBase(){ var g = document.getElementById('base').getContext('2d'); g.clearRect(0,0,24,24); disc(g, 12, 12, 12, P[ROLE.ring]); disc(g, 12, 12, SHAPE === 'ring' ? 11 : 10, P[ROLE.bg]); g.fillStyle = P[ROLE.ring]; [[11,2],[11,20],[2,11],[20,11]].forEach(function(q){ g.fillRect(q[0], q[1], 2, 2); }); }
function drawKnob(){ var g = document.getElementById('knob').getContext('2d'); g.clearRect(0,0,12,13); if (SHAPE !== 'ring') disc(g, 6, 7, 5.6, P[ROLE.edge]); face(g, 6, 6, 5.6, P[ROLE.knob]); if (SHAPE !== 'ring') { g.fillStyle = P[ROLE.shineA]; g.fillRect(3, 3, 2, 1); g.fillRect(3, 4, 1, 1); } }
function drawBtn(id, color, shine, down){ var g = document.getElementById(id).getContext('2d'); g.clearRect(0,0,16,18);
  if (SHAPE === 'ring') { face(g, 8, down ? 9.5 : 8.5, 7.6, color); if (down) disc(g, 8, 9.5, 5.6, color); return; }
  disc(g, 8, 9.5, 7.6, P[ROLE.edge]); disc(g, 8, down ? 9.5 : 8, 7.6, color); g.fillStyle = shine; var y = down ? 5 : 3.5; g.fillRect(4, y|0, 3, 1); g.fillRect(4, (y|0) + 1, 1, 1); }
// Arrow key: a square key with a 1-pixel edge and a pixel triangle (dir 0 ◀ 1 ▶ 2 ▲ 3 ▼).
// The triangle is drawn pointing right, then mirrored / rotated for the other directions.
var TRI = []; for (var i = 0; i < 4; i++) for (var y = 4 + i; y <= 10 - i; y++) TRI.push([5 + i, y]);
function drawArrow(id, dir, down){
  var g = document.getElementById(id).getContext('2d'), o = down ? 1 : 0;
  g.clearRect(0,0,14,15);
  g.fillStyle = P[ROLE.edge]; g.fillRect(1, 2, 12, 13);
  g.fillStyle = P[ROLE.ring]; g.fillRect(1, o, 12, 13);
  g.fillStyle = P[ROLE.text];
  TRI.forEach(function(q){
    var x = q[0], y = q[1], p = dir === 1 ? [x, y] : dir === 0 ? [13 - x, y] : dir === 2 ? [y, 13 - x] : [y, x];
    g.fillRect(p[0], p[1] - 1 + o, 1, 1);
  });
}
function drawLabel(id, s){ s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); var c = document.getElementById(id), g = c.getContext('2d'); c.width = Math.max(1, s.length*4 - 1); c.height = 5; g.clearRect(0,0,c.width,5);
  for (var i = 0; i < s.length; i++) { var f = FONT[s[i]]; if (f) for (var b = 0; b < 15; b++) if (f >> (14 - b) & 1) { g.fillStyle = P[ROLE.text]; g.fillRect(i*4 + b%3, (b/3)|0, 1, 1); } } }
var BTN = { bA: [P[ROLE.a], P[ROLE.shineA]], bB: [P[ROLE.b], P[ROLE.shineB]], bC: [P[ROLE.b], P[ROLE.shineB]], bD: [P[ROLE.a], P[ROLE.shineA]] };
drawBase(); drawKnob();
// Only the buttons the game uses (0-4): one slot each, A B C D.
var SLOTS4 = ['A', 'B', 'C', 'D'], NB = 0;
SLOTS4.forEach(function(k){
  var label = LABELS[k.toLowerCase()] || (k === 'A' ? START : '');
  document.getElementById('w' + k).style.display = label ? '' : 'none';
  if (!label) return;
  NB++; drawBtn('b' + k, BTN['b' + k][0], BTN['b' + k][1], false); drawLabel('l' + k, label);
  document.getElementById('m' + k).firstChild.textContent = label;
});
document.getElementById('ab').className = 'ab n' + NB;
document.querySelectorAll('[data-b]').forEach(function(el){
  var b = +el.getAttribute('data-b'), id = el.id;
  function on(e){ held[b] = 1; drawBtn(id, BTN[id][0], BTN[id][1], true); e.preventDefault(); }
  function off(){ held[b] = 0; drawBtn(id, BTN[id][0], BTN[id][1], false); }
  el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off); el.addEventListener('pointerleave', off);
});

// Arrow pad (held while pressed). Left/right games show only ◀ ▶.
if (OPTS.axes === 'x') { document.getElementById('dpad').classList.add('x'); }
document.querySelectorAll('[data-d]').forEach(function(el){
  var d = +el.getAttribute('data-d');
  drawArrow(el.id, d, false);
  function on(e){ held[d] = 1; drawArrow(el.id, d, true); e.preventDefault(); }
  function off(){ held[d] = 0; drawArrow(el.id, d, false); }
  el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off); el.addEventListener('pointerleave', off);
});

// Controls switch, cycling modern → retro joystick → retro arrows (the page remembers the choice
// on this device). The icon shows the next one: a solid disc (modern), a ring with a knob
// (joystick), a cross (arrows).
var NEXT = { modern: 'stick', stick: 'pad', pad: 'modern' };
function setControls(mode){
  var modern = mode === 'modern';
  document.body.classList.toggle('modern', modern);
  document.getElementById('stick').style.display = mode === 'stick' ? '' : 'none';
  document.getElementById('dpad').style.display = mode === 'pad' ? '' : 'none';
  document.getElementById('disc').style.display = modern ? '' : 'none';
  var g = document.getElementById('sw').getContext('2d'), next = NEXT[mode]; g.clearRect(0,0,9,9); g.fillStyle = P[ROLE.text];
  if (next === 'stick') { [[3,0],[4,0],[5,0],[1,1],[7,1],[0,3],[8,3],[0,4],[8,4],[0,5],[8,5],[1,7],[7,7],[3,8],[4,8],[5,8],[2,1],[6,1],[1,2],[7,2],[1,6],[7,6],[2,7],[6,7],[3,3],[4,3],[5,3],[3,4],[4,4],[5,4],[3,5],[4,5],[5,5]].forEach(function(q){ g.fillRect(q[0], q[1], 1, 1); }); }
  else if (next === 'pad') { g.fillRect(3,0,3,9); g.fillRect(0,3,9,3); }
  else { g.fillRect(2,0,5,9); g.fillRect(0,2,9,5); g.fillRect(1,1,7,7); }
  CONTROLS = mode;
}
var CONTROLS = OPTS.controls;
setControls(CONTROLS);
document.getElementById('sw').addEventListener('pointerdown', function(e){ e.preventDefault(); setControls(NEXT[CONTROLS]); post({ type: 'controls', mode: CONTROLS }); held[0] = held[1] = held[2] = held[3] = 0; lightKeys(); });

// Speaker: tap to step the volume 3 → 2 → 1 → off → 3 (the page remembers it on this device).
function drawVol(){
  var g = document.getElementById('vol').getContext('2d'); g.clearRect(0,0,11,9); g.fillStyle = P[ROLE.text];
  g.fillRect(0,3,2,3); g.fillRect(2,2,1,5); g.fillRect(3,1,1,7);
  if (VOL === 0) { [[6,2],[7,3],[8,4],[9,5],[10,6],[10,2],[9,3],[7,5],[6,6]].forEach(function(q){ g.fillRect(q[0], q[1], 1, 1); }); return; }
  for (var i = 0; i < VOL; i++) g.fillRect(5 + i*2, 5 - i*2, 1, 2 + i*2);
}
drawVol();
document.getElementById('vol').addEventListener('pointerdown', function(e){ e.preventDefault(); audio(); VOL = VOL === 0 ? 3 : VOL - 1; drawVol(); post({ type: 'volume', level: VOL }); if (VOL) sfx('blip'); });

// Joystick: drag the knob; 8 directions → LEFT/RIGHT/UP/DOWN held.
(function(){
  var stick = document.getElementById('stick'), knob = document.getElementById('knob'), id = null, R = 40;
  function move(e){
    var r = stick.getBoundingClientRect(), dx = e.clientX - (r.left + r.width/2), dy = e.clientY - (r.top + r.height/2), m = Math.sqrt(dx*dx + dy*dy);
    if (m > R) { dx = dx/m*R; dy = dy/m*R; }
    if (OPTS.axes === 'x') dy = 0;
    // Snap to the 5px art grid so the knob moves in whole "pixels".
    knob.style.transform = 'translate(' + Math.round(dx/5)*5 + 'px,' + Math.round(dy/5)*5 + 'px)';
    held[0] = dx < -R*0.35 ? 1 : 0; held[1] = dx > R*0.35 ? 1 : 0; held[2] = dy < -R*0.35 ? 1 : 0; held[3] = dy > R*0.35 ? 1 : 0;
  }
  function end(e){ if (e.pointerId !== id) return; id = null; knob.style.transform = ''; held[0] = held[1] = held[2] = held[3] = 0; }
  stick.addEventListener('pointerdown', function(e){ id = e.pointerId; stick.setPointerCapture(id); move(e); e.preventDefault(); });
  stick.addEventListener('pointermove', function(e){ if (e.pointerId === id) move(e); });
  stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
})();

// Modern pad (the default): a glass disc with four arrow keys, after a phone game controller.
// Press anywhere on it and slide: the angle from the center gives 8 directions, like the
// joystick; the keys light up with the directions held (keyboard too). A/B are glass buttons
// with the game's own labels. Glass = the palette's text color at low strength, so it reads on
// light and dark games alike.
document.documentElement.style.setProperty('--pt', P[ROLE.text]);
if (OPTS.axes === 'x') document.getElementById('disc').classList.add('x');
function lightKeys(){ for (var d = 0; d < 4; d++) document.getElementById('k' + d).classList.toggle('on', !!held[d]); }
(function(){
  var disc = document.getElementById('disc'), id = null;
  function move(e){
    var r = disc.getBoundingClientRect(), dx = e.clientX - (r.left + r.width/2), dy = OPTS.axes === 'x' ? 0 : e.clientY - (r.top + r.height/2), m = Math.sqrt(dx*dx + dy*dy);
    if (m < r.width*0.1) { held[0] = held[1] = held[2] = held[3] = 0; }
    // 0.38 ≈ sin 22.5°: eight equal slices, diagonals hold two directions.
    else { dx /= m; dy /= m; held[0] = dx < -0.38 ? 1 : 0; held[1] = dx > 0.38 ? 1 : 0; held[2] = dy < -0.38 ? 1 : 0; held[3] = dy > 0.38 ? 1 : 0; }
    lightKeys();
  }
  function end(e){ if (e.pointerId !== id) return; id = null; held[0] = held[1] = held[2] = held[3] = 0; lightKeys(); }
  disc.addEventListener('pointerdown', function(e){ id = e.pointerId; disc.setPointerCapture(id); audio(); move(e); e.preventDefault(); });
  disc.addEventListener('pointermove', function(e){ if (e.pointerId === id) move(e); });
  disc.addEventListener('pointerup', end); disc.addEventListener('pointercancel', end);
})();
addEventListener('keydown', function(e){ if (e.key in KEYS && CONTROLS === 'modern') lightKeys(); });
addEventListener('keyup', function(e){ if (e.key in KEYS && CONTROLS === 'modern') lightKeys(); });
document.querySelectorAll('[data-m]').forEach(function(el){
  var b = +el.getAttribute('data-m');
  function on(e){ held[b] = 1; el.classList.add('on'); audio(); e.preventDefault(); }
  function off(){ held[b] = 0; el.classList.remove('on'); }
  el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off); el.addEventListener('pointerleave', off);
});
`;

/** On-screen controls: the modern glass pad (default) or the retro pixel joystick / arrows. */
export type ControlMode = 'modern' | 'stick' | 'pad';
export const safeControls = (v: unknown): ControlMode => (v === 'stick' || v === 'pad' ? v : 'modern');

/** Self-contained page for <iframe sandbox="allow-scripts" srcdoc=…>. */
export type ArcadeStyle = 'retro' | 'cyberpunk';
/** On-screen joystick and button shape, by style category. */
export type ButtonShape = 'round' | 'ring' | 'hex' | 'gem' | 'square';
const SHAPES: ButtonShape[] = ['round', 'ring', 'hex', 'gem', 'square'];

export type ButtonLabels = { a: string; b: string; c: string; d: string };
/** Button labels from the model ("DISPARA"), plain uppercase text only, in slots A B C D;
 *  "" = the game doesn't use that button. Games made before C/D ({ a, b }) always show A. */
export function safeLabels(buttons: unknown): ButtonLabels {
  const clean = (v: unknown, fallback: string) => {
    const s = typeof v === 'string' ? v.toUpperCase().replace(/[^\p{L}\p{N} !?.-]/gu, '').trim().slice(0, 8) : '';
    return s || fallback;
  };
  if (!buttons) return { a: 'A', b: 'B', c: '', d: '' };
  const b = buttons as { a?: unknown; b?: unknown; c?: unknown; d?: unknown };
  const four = 'c' in b || 'd' in b;
  const out = { a: clean(b.a, four ? '' : 'A'), b: clean(b.b, ''), c: clean(b.c, ''), d: clean(b.d, '') };
  // Slots fill in order: no B without A, no C without B…
  if (!out.a) return { a: '', b: '', c: '', d: '' };
  if (!out.b) out.c = '';
  if (!out.c) out.d = '';
  return out;
}

// Cabinet look around the screen: RETRO = flat, Atari-like; CYBERPUNK = the same pixel art
// with a neon glow and scanlines.
const STYLE_CSS: Record<ArcadeStyle, string> = {
  retro: `
#screen canvas{box-shadow:0 0 0 4px var(--p1)}`,
  cyberpunk: `
#screen canvas{box-shadow:0 0 0 2px var(--p3),0 0 22px color-mix(in srgb,var(--p3) 60%,transparent)}
#pad canvas{filter:drop-shadow(0 0 6px color-mix(in srgb,var(--p3) 70%,transparent))}
#scan{position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(to bottom,rgba(0,0,0,.28) 0 1px,transparent 1px 3px)}`,
};

/** Screen size: 128–512 in steps of 16 (set per game by its style); anything else → 160. */
export function safeRes(res: unknown): number {
  return typeof res === 'number' && Number.isInteger(res) && res >= 128 && res <= 512 && res % 16 === 0 ? res : 160;
}

/** The screen, W x H: the game's first line "// screen WxH" (2D games made at the original's own
 *  size, 128-320 in steps of 8), else the square res. */
export function screenOf(code: string, res: unknown): [number, number] {
  const m = /^\/\/ screen (\d+)x(\d+)\n/.exec(code);
  const ok = (n: number) => n >= 128 && n <= 320 && n % 8 === 0;
  if (m && ok(+m[1]) && ok(+m[2])) return [+m[1], +m[2]];
  const r = safeRes(res);
  return [r, r];
}

/** AI-painted art: https image URLs only ({ bg, sheet }), else none. */
export function safeArt(art: unknown): { bg?: string; sheet?: string } | null {
  const a = (art ?? {}) as { bg?: unknown; sheet?: unknown };
  const url = (v: unknown) => (typeof v === 'string' && /^https:\/\/[^\s"'<>]+$/.test(v) ? v : undefined);
  const out = { bg: url(a.bg), sheet: url(a.sheet) };
  return out.bg || out.sheet ? out : null;
}

/** Self-contained page for <iframe sandbox="allow-scripts" srcdoc=…>. */
export function buildArcadeHtml(
  code: string,
  palette: unknown,
  opts: { style?: ArcadeStyle; buttons?: unknown; res?: number; axes?: 'x' | 'xy'; controls?: ControlMode; volume?: number; art?: unknown; shape?: ButtonShape } = {},
): string {
  const pal = safePalette(palette);
  const [res, h] = screenOf(code, opts.res);
  const style: ArcadeStyle = opts.style === 'cyberpunk' ? 'cyberpunk' : 'retro';
  const runtime = RUNTIME.replace('__RES__', String(res)).replace('__H__', String(h)).replace('__PALETTE__', JSON.stringify(pal)).replace('__LABELS__', JSON.stringify(safeLabels(opts.buttons)))
    .replace('__OPTS__', JSON.stringify({ axes: opts.axes === 'x' ? 'x' : 'xy', controls: safeControls(opts.controls), volume: opts.volume ?? 3, art: safeArt(opts.art), shape: SHAPES.includes(opts.shape as ButtonShape) ? opts.shape : 'round', diff: /\bDIFF\b/.test(code) }).replace(/</g, '\\u003c'));
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
<style>
:root{--p0:${pal[0]};--p1:${pal[1]};--p2:${pal[2]};--p3:${pal[3]}}
html,body{margin:0;height:100%;overflow:hidden;background:var(--p0);touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
#w{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px}
#screen{position:relative;width:min(100vw,${(56 * res / h).toFixed(2)}vh);aspect-ratio:${res}/${h}}
canvas{display:block;image-rendering:pixelated}
#screen canvas{width:100%;height:100%}
#pad{width:min(100vw,56vh);display:flex;justify-content:space-between;align-items:center;padding:0 22px;box-sizing:border-box}
#left{position:relative;width:140px;height:130px;display:flex;align-items:center;justify-content:center}
#stick{position:relative;width:120px;height:120px;touch-action:none}
#dpad{display:grid;grid-template-columns:repeat(3,42px);grid-template-rows:repeat(3,42px)}
#dpad.x{grid-template-columns:repeat(2,62px);grid-template-rows:62px;gap:10px}
#dpad.x #d2,#dpad.x #d3,#dpad.x .sp{display:none}
#dpad canvas{width:100%;height:100%;touch-action:none}
#sw{position:absolute;left:-4px;top:-10px;width:30px;height:30px;padding:6px;opacity:.85;z-index:2;touch-action:none}
#vol{position:absolute;right:0;top:-40px;width:33px;height:27px;padding:6px;opacity:.85;z-index:2;touch-action:none}
.ab{position:relative}
#base{width:120px;height:120px}
#knob{position:absolute;left:30px;top:27px;width:60px;height:65px;pointer-events:none}
.ab{display:flex;gap:18px;align-items:flex-end}
.bw{display:flex;flex-direction:column;align-items:center;gap:8px}
.btn{width:80px;height:90px;touch-action:none;-webkit-tap-highlight-color:transparent}
#bB{width:64px;height:72px}
.lbl{height:10px}
#disc{position:relative;width:136px;height:136px;border-radius:50%;touch-action:none}
#disc,.mb,body.modern #sw,body.modern #vol{background:color-mix(in srgb,var(--pt) 9%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--pt) 16%,transparent),inset 0 1px 0 color-mix(in srgb,var(--pt) 14%,transparent)}
#disc .k{position:absolute;width:40px;height:40px;margin:-20px 0 0 -20px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:var(--pt);background:color-mix(in srgb,var(--pt) 8%,transparent);transition:background .08s,transform .08s;pointer-events:none}
#disc .k.on{background:color-mix(in srgb,var(--pt) 26%,transparent);transform:scale(.92)}
#k0{left:24%;top:50%}#k1{left:76%;top:50%}#k2{left:50%;top:24%}#k3{left:50%;top:76%}
#disc.x #k2,#disc.x #k3{display:none}
#disc i{position:absolute;left:50%;top:50%;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:3px;background:color-mix(in srgb,var(--pt) 14%,transparent)}
#disc svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
.mb{width:68px;height:68px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:var(--pt);font:600 12px/1 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.04em;touch-action:none;-webkit-tap-highlight-color:transparent;transition:background .08s,transform .08s}
.mb span{max-width:60px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;pointer-events:none}
#wB{margin-bottom:20px}
.n2 #mB{width:56px;height:56px;font-size:11px}
.n1 #wA .btn{width:88px;height:99px}
.n1 .mb{width:76px;height:76px}
.n3,.n4{display:grid;grid-template-columns:repeat(3,52px);grid-template-rows:repeat(3,48px);gap:0;align-items:center;justify-items:center}
.n3 .bw,.n4 .bw{margin:0}
.n3 #wA,.n4 #wA{grid-area:2/3}.n3 #wB,.n4 #wB{grid-area:3/2}.n3 #wC,.n4 #wC{grid-area:2/1}.n4 #wD{grid-area:1/2}
.n3 .btn,.n4 .btn,.n3 #bB,.n4 #bB{width:48px;height:54px}.n3 .lbl,.n4 .lbl{display:none}
.n3 .mb,.n4 .mb{width:52px;height:52px;font-size:8.5px;letter-spacing:-.01em}
.n3 .mb span,.n4 .mb span{max-width:48px}
body.modern .bw canvas{display:none}
body:not(.modern) .mb{display:none}
.mb.on{background:color-mix(in srgb,var(--pt) 26%,transparent);transform:scale(.92)}
body.modern #sw{border-radius:50%;box-sizing:border-box;width:32px;height:32px;padding:9px;left:-10px;top:-14px}
body.modern #vol{border-radius:50%;box-sizing:border-box;width:32px;height:32px;padding:9px 7px;top:-46px}
${STYLE_CSS[style]}
</style></head><body><div id="w"><div id="screen"><canvas id="c" width="${res}" height="${h}"></canvas>${style === 'cyberpunk' ? '<div id="scan"></div>' : ''}</div>
<div id="pad"><div id="left"><canvas id="sw" width="9" height="9"></canvas><div id="stick"><canvas id="base" width="24" height="24"></canvas><canvas id="knob" width="12" height="13"></canvas></div>
<div id="dpad"><span class="sp"></span><canvas id="d2" data-d="2" width="14" height="15"></canvas><span class="sp"></span><canvas id="d0" data-d="0" width="14" height="15"></canvas><span class="sp"></span><canvas id="d1" data-d="1" width="14" height="15"></canvas><span class="sp"></span><canvas id="d3" data-d="3" width="14" height="15"></canvas><span class="sp"></span></div><div id="disc"><span class="k" id="k2"><svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg></span><span class="k" id="k0"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></span><span class="k" id="k1"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></span><span class="k" id="k3"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></span><i></i></div></div>
<div class="ab" id="ab"><canvas id="vol" width="11" height="9"></canvas><div class="bw" id="wD"><canvas class="btn" id="bD" data-b="7" width="16" height="18"></canvas><canvas class="lbl" id="lD"></canvas><div class="mb" id="mD" data-m="7"><span></span></div></div><div class="bw" id="wC"><canvas class="btn" id="bC" data-b="6" width="16" height="18"></canvas><canvas class="lbl" id="lC"></canvas><div class="mb" id="mC" data-m="6"><span></span></div></div><div class="bw" id="wB"><canvas class="btn" id="bB" data-b="5" width="16" height="18"></canvas><canvas class="lbl" id="lB"></canvas><div class="mb" id="mB" data-m="5"><span></span></div></div><div class="bw" id="wA"><canvas class="btn" id="bA" data-b="4" width="16" height="18"></canvas><canvas class="lbl" id="lA"></canvas><div class="mb" id="mA" data-m="4"><span></span></div></div></div></div></div>
<script>${runtime}</script>
<script>
try {
  game = (function(){
${scriptSafe(code)}
;return { init: init, update: update };
  })();
  post({ type: 'ready', problems: smoke(), shot: SHOT, frames: FRAMES }); requestAnimationFrame(loop);
} catch (e) { fail(e); }
</script></body></html>`;
}
