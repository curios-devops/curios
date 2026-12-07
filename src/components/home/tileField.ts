/**
 * The Home tile wall's geometry and motion, read from motionsites.ai's own tile wall
 * (createTileWall, 2026-12). Shared by both renderers: WebGL (Modern) and CSS (every other theme),
 * so the tiles sit, lift and tilt the same way everywhere.
 *
 * World units: one unit ≈ 63 px on desktop (≈ 56 px on a 390 px phone); the origin is the light
 * (the headline's centre), x to the right, y up, z out of the screen.
 */
export const WALL = { tile: 0.99, radius: 0.14, step: 1.05, cameraZ: 12, lift: 1, sigma: 0.9 };
export const RIPPLE = { speed: 10, width: 0.55, height: 0.45, fade: 10 };

/** Pixels per world unit for a wall `width` px wide (motionsites' sizing). */
export function unitPx(width: number): number {
  const span = width > 639 ? 408 : 274 + Math.min(71.04, Math.max(36, (width - 56) * 0.156)) * 1.6;
  return Math.min(width, span) / 6.43;
}

export interface Frame { width: number; height: number; lightX: number; lightY: number }

export interface Field {
  key: string;
  x: Float32Array;
  y: Float32Array;
  lift: Float32Array;
  tiltX: Float32Array;
  tiltY: Float32Array;
}

/** Every tile needed to cover the frame, in rows and columns counted from the light. */
export function buildField(f: Frame): Field {
  const u = unitPx(f.width) * WALL.step;
  const cols = [Math.floor(-f.lightX / u) - 1, Math.ceil((f.width - f.lightX) / u) + 1];
  const rows = [Math.floor(-(f.height - f.lightY) / u) - 1, Math.ceil(f.lightY / u) + 1];
  const n = (cols[1] - cols[0] + 1) * (rows[1] - rows[0] + 1);
  const field: Field = {
    key: `${cols}:${rows}`,
    x: new Float32Array(n), y: new Float32Array(n),
    lift: new Float32Array(n), tiltX: new Float32Array(n), tiltY: new Float32Array(n),
  };
  let i = 0;
  for (let c = cols[0]; c <= cols[1]; c++) {
    for (let r = rows[0]; r <= rows[1]; r++) {
      field.x[i] = c * WALL.step;
      field.y[i] = r * WALL.step;
      i++;
    }
  }
  return field;
}

/** Seconds the load ripple needs to run off the farthest tile. */
export function rippleDuration(field: Field): number {
  let far = 0;
  for (let i = 0; i < field.x.length; i++) far = Math.max(far, Math.hypot(field.x[i], field.y[i]));
  return (far + 3 * RIPPLE.width * WALL.sigma) / (RIPPLE.speed * WALL.sigma);
}

/**
 * One frame. Near the pointer (`target`, world units) the tiles are pulled out of the screen — a
 * gaussian bump `hover` (0–1) strong — and tilted like a dome; `ripple` is the radius of the load
 * wave (world units) or null. Eases toward the target. Returns whether anything still moves.
 */
export function stepField(field: Field, target: { x: number; y: number }, hover: number, ripple: number | null, dt: number): boolean {
  const { lift, sigma } = WALL;
  const k = 1 - Math.exp(-dt * 9);
  let moving = hover > 0.001;
  for (let i = 0; i < field.x.length; i++) {
    const x = field.x[i];
    const y = field.y[i];
    const dx = x - target.x;
    const dy = y - target.y;
    const bump = lift * Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma)) * hover;
    const p = Math.hypot(x, y) || 1e-6;
    let wave = 0;
    if (ripple !== null) {
      const w = RIPPLE.width * sigma;
      const d = p - ripple;
      wave = RIPPLE.height * lift * Math.exp(-(d * d) / (2 * w * w)) * Math.exp(-p / (RIPPLE.fade * sigma));
    }
    const goal = bump + wave;
    field.lift[i] += (goal - field.lift[i]) * k;
    const g = ripple === null ? 0 : (p - ripple) / p;
    const sum = goal || 1;
    const vx = (dx * bump + x * g * wave) / sum;
    const vy = (dy * bump + y * g * wave) / sum;
    const b = (field.lift[i] / (sigma * sigma)) * 0.45;
    field.tiltY[i] += (vx * b - field.tiltY[i]) * k;
    field.tiltX[i] += (-vy * b - field.tiltX[i]) * k;
    if (field.lift[i] > 5e-4) moving = true;
  }
  return moving;
}
