// Map geometry for the AI map: distances, and the clean-up the model's rough area outlines
// go through before they are drawn (as drawn → merged/offset → grown to tap size → smoothed).
// Points are [lng, lat] like GeoJSON.

export type LngLat = [number, number];
export type BBox = [number, number, number, number]; // west, south, east, north

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres. */
export function distanceM(a: LngLat, b: LngLat): number {
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "650 m" / "1.2 km" / "38 km". */
export function formatDistance(m: number): string {
  if (m < 950) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return m < 20000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 1000)} km`;
}

/** Walking minutes at ~4.8 km/h (80 m/min); null when too far to walk (> 90 min). */
export function walkMinutes(m: number): number | null {
  const min = Math.max(1, Math.round(m / 80));
  return min > 90 ? null : min;
}

/** Metres → degrees at a latitude (for building shapes in metres). */
const mToLat = (m: number) => m / 111320;
const mToLng = (m: number, lat: number) => m / (111320 * Math.max(0.2, Math.cos(rad(lat))));

/** Deterministic 0..1 noise from a string (same name → same hand-drawn blob). */
function seeded(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** A soft irregular outline around a centre: the shape when the model gave no corners. */
export function blob(center: LngLat, radiusM: number, seed: string, corners = 7): LngLat[] {
  const rnd = seeded(seed);
  const start = rnd() * Math.PI * 2;
  return Array.from({ length: corners }, (_, i) => {
    const a = start + (i / corners) * Math.PI * 2;
    const r = radiusM * (0.78 + rnd() * 0.4);
    return [center[0] + mToLng(Math.cos(a) * r, center[1]), center[1] + mToLat(Math.sin(a) * r)] as LngLat;
  });
}

export function centroid(poly: LngLat[]): LngLat {
  const n = poly.length || 1;
  return [poly.reduce((s, p) => s + p[0], 0) / n, poly.reduce((s, p) => s + p[1], 0) / n];
}

/** Scale an outline about a centre (t = 0 → a point, 1 → as is). */
export function scale(poly: LngLat[], c: LngLat, t: number): LngLat[] {
  return poly.map(([x, y]) => [c[0] + (x - c[0]) * t, c[1] + (y - c[1]) * t]);
}

export function translate(poly: LngLat[], from: LngLat, to: LngLat): LngLat[] {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  return poly.map(([x, y]) => [x + dx, y + dy]);
}

/** Chaikin corner cutting on a closed ring: straight model corners → hand-drawn curves. */
export function smooth(poly: LngLat[], iterations = 3): LngLat[] {
  let pts = poly;
  for (let k = 0; k < iterations; k++) {
    const next: LngLat[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    pts = next;
  }
  return pts;
}

/** Grow thin or tiny outlines so each one stays a comfortable tap target (minimum radius in metres). */
export function growToMin(poly: LngLat[], minRadiusM: number): LngLat[] {
  const c = centroid(poly);
  return poly.map((p) => {
    const d = distanceM(c, p);
    if (d >= minRadiusM || d === 0) return p;
    const k = minRadiusM / d;
    return [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k] as LngLat;
  });
}

export function pointInPolygon(p: LngLat, poly: LngLat[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi || 1e-12) + xi) inside = !inside;
  }
  return inside;
}

const overlaps = (a: LngLat[], b: LngLat[]) => a.some((p) => pointInPolygon(p, b)) || b.some((p) => pointInPolygon(p, a));

/** Shrink overlapping outlines toward their centres until they no longer overlap (a few rounds). */
export function separate(polys: LngLat[][], rounds = 24): LngLat[][] {
  const out = polys.map((p) => p.slice());
  for (let r = 0; r < rounds; r++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        if (!overlaps(out[i], out[j])) continue;
        out[i] = scale(out[i], centroid(out[i]), 0.88);
        out[j] = scale(out[j], centroid(out[j]), 0.88);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return out;
}

export function bboxOf(points: LngLat[]): BBox {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Diagonal of a box in metres. */
export const bboxSizeM = (b: BBox) => distanceM([b[0], b[1]], [b[2], b[3]]);

export const inBbox = (p: LngLat, b: BBox, padFrac = 0) => {
  const px = (b[2] - b[0]) * padFrac;
  const py = (b[3] - b[1]) * padFrac;
  return p[0] >= b[0] - px && p[0] <= b[2] + px && p[1] >= b[1] - py && p[1] <= b[3] + py;
};

/** Is it a sane box (finite, west<east, south<north, inside the world)? */
export function validBbox(b: unknown): b is BBox {
  return Array.isArray(b) && b.length === 4 && b.every((v) => typeof v === 'number' && Number.isFinite(v)) &&
    b[0] < b[2] && b[1] < b[3] && b[0] >= -180 && b[2] <= 180 && b[1] >= -90 && b[3] <= 90;
}

/** Box of a circle (metres) around a point. */
export function bboxAround(c: LngLat, radiusM: number): BBox {
  const dx = mToLng(radiusM, c[1]);
  const dy = mToLat(radiusM);
  return [c[0] - dx, c[1] - dy, c[0] + dx, c[1] + dy];
}
