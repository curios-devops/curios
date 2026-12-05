// Reads the map model's streamed reply as it grows. The reply is prose (the answer, with
// area / place names in [[double brackets]]), then a line "@@", then one record per line:
//   AREA|name|lat|lng|radius_m|icon|note|lat,lng;lat,lng;…   (area view: a zone, then its corners)
//   PLACE|name|lat|lng|icon|kind|note                         (details view: a spot)
//   LINE|name|lat,lng;lat,lng;…|note                          (details view: a street or walk)
//   NOTE|index|note                                           (nearby: a note for grounded place #index)
// An AREA shows as a dot as soon as its centre is complete, and gets its shape when the line
// ends: progressive disclosure while tokens stream.

import type { LngLat } from './geometry';

export interface AreaRec { name: string; center: LngLat; radiusM: number; icon: string; note: string; corners: LngLat[]; complete: boolean }
export interface PlaceRec { name: string; at: LngLat; icon: string; kind: string; note: string }
export interface LineRec { name: string; path: LngLat[]; note: string }

export interface MapStream {
  answer: string;
  areas: AreaRec[];
  places: PlaceRec[];
  lines: LineRec[];
  notes: Record<number, string>;
}

const num = (s: string | undefined) => {
  const n = Number((s ?? '').trim());
  return Number.isFinite(n) ? n : null;
};
const lngLat = (lat: number | null, lng: number | null): LngLat | null =>
  lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lng, lat] : null;

/** "lat,lng;lat,lng" → [[lng,lat],…] (bad pairs dropped). */
export function parsePath(s: string | undefined): LngLat[] {
  return (s ?? '').split(';').map((pair) => {
    const [a, b] = pair.split(',');
    return lngLat(num(a), num(b));
  }).filter((p): p is LngLat => p !== null);
}

const RECORD = /^(AREA|PLACE|LINE|NOTE)\|/;

export function parseMapStream(text: string): MapStream {
  const cut = text.indexOf('\n@@');
  // Models sometimes skip the "@@": records still start at the first record line.
  const firstRecord = text.search(/(^|\n)(AREA|PLACE|LINE|NOTE)\|/);
  const split = cut >= 0 ? cut : firstRecord >= 0 ? firstRecord : -1;
  const answer = (split >= 0 ? text.slice(0, split) : text).replace(/\n@?$/, '').trim();
  const body = split >= 0 ? text.slice(split).replace(/^\n?@@\n?/, '') : '';
  const out: MapStream = { answer, areas: [], places: [], lines: [], notes: {} };
  const rows = body.split('\n');
  rows.forEach((row, i) => {
    const line = row.trim();
    if (!RECORD.test(line)) return;
    const complete = i < rows.length - 1; // the last row may still be streaming
    const f = line.split('|');
    switch (f[0]) {
      case 'AREA': {
        const center = lngLat(num(f[2]), num(f[3]));
        if (!f[1] || !center) return;
        out.areas.push({
          name: f[1].trim(), center, radiusM: Math.min(Math.max(num(f[4]) ?? 800, 150), 200000),
          icon: (f[5] ?? '').trim(), note: complete ? (f[6] ?? '').trim() : '',
          corners: complete ? parsePath(f[7]) : [], complete,
        });
        return;
      }
      case 'PLACE': {
        const at = lngLat(num(f[2]), num(f[3]));
        if (!complete || !f[1] || !at) return;
        out.places.push({ name: f[1].trim(), at, icon: (f[4] ?? '').trim(), kind: (f[5] ?? '').trim(), note: (f[6] ?? '').trim() });
        return;
      }
      case 'LINE': {
        const path = parsePath(f[2]);
        if (!complete || !f[1] || path.length < 2) return;
        out.lines.push({ name: f[1].trim(), path, note: (f[3] ?? '').trim() });
        return;
      }
      case 'NOTE': {
        const idx = num(f[1]);
        if (complete && idx !== null && f[2]) out.notes[idx] = f[2].trim();
        return;
      }
    }
  });
  return out;
}

/** Split prose into text and [[name]] marks, for underlined names that fly to their place. */
export function answerParts(answer: string): { text: string; mark: boolean }[] {
  const parts: { text: string; mark: boolean }[] = [];
  const re = /\[\[([^\]]{1,80})\]\]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(answer))) {
    if (m.index > last) parts.push({ text: answer.slice(last, m.index), mark: false });
    parts.push({ text: m[1], mark: true });
    last = m.index + m[0].length;
  }
  // A half-written "[[Nam" at the end is hidden until it closes.
  const tail = answer.slice(last).replace(/\[\[[^\]]*$/, '');
  if (tail) parts.push({ text: tail, mark: false });
  return parts;
}
