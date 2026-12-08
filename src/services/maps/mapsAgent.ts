// The AI map harness. One question → one map turn:
//   1. Frame (small model, JSON): which view, the place and a rough box, near me?, an OSM kind,
//      how many hours ahead. The camera flies there while the rest runs.
//   2. Ground the frame: GPS / IP for "near me", the geocoder (Mapbox, Photon) for the place's real box; weather and
//      the place's clock from Open-Meteo.
//   3. Draw (large model, streamed): the answer's words, then one record per area / place. Each
//      record shows as soon as its centre arrives (a dot), and its shape when the line ends.
//      Every name is grounded by the geocoder; what can't be placed is dropped.
//   "nearby" is data-first: real places (with opening hours) come from Mapbox / OpenStreetMap, and the
//   model only chooses and annotates them.

import { appSettings } from '../../config/appSettings';
import { streamLLMText } from '../search/providers/llmProvider';
import { logger } from '../../utils/logger';
import { bboxAround, centroid, distanceM, inBbox, translate, validBbox, type BBox, type LngLat } from './geometry';
import { AREA_LAYERS, findNearby, geocode, readerPosition, weatherAt, type NearbyPlace, type ReaderPosition, type Weather } from './geoData';
import { clock, isOpenAt, placeTime } from './openingHours';
import { parseMapStream, type LineRec } from './mapStream';

export const MAP_ICONS = ['food', 'coffee', 'bar', 'wine', 'museum', 'landmark', 'park', 'beach', 'shopping', 'nightlife', 'hotel', 'music', 'art', 'view', 'hiking', 'family', 'market', 'church', 'castle', 'island', 'surf', 'train', 'ferry', 'home', 'school', 'star'] as const;

export type MapView = 'areas' | 'nearby' | 'places' | 'route';

export interface Frame {
  view: MapView;
  title: string;
  place: string;
  bbox: BBox | null;
  nearMe: boolean;
  osm: string;
  cuisine: string;
  hoursAhead: number;
  radiusM: number;
  /** Route questions: the named start; '' = where the reader is. */
  from: string;
}

export interface MapArea { name: string; center: LngLat; radiusM: number; icon: string; note: string; corners: LngLat[]; complete: boolean; color: number }

export interface MapPlace {
  id: string;
  name: string;
  at: LngLat;
  icon: string;
  kind: string;
  note: string;
  color: number;
  /** Nearby data (Mapbox / OpenStreetMap). */
  distanceM?: number;
  open?: boolean | null;
  hours?: string;
  address?: string;
  website?: string;
  phone?: string;
  /** Terrace / patio (OSM outdoor_seating); undefined when unknown. */
  outdoor?: boolean;
}

export interface MapTurn {
  query: string;
  phase: 'framing' | 'searching' | 'drawing' | 'done' | 'error';
  view: MapView;
  title: string;
  place: string;
  bbox: BBox | null;
  answer: string;
  areas: MapArea[];
  places: MapPlace[];
  lines: LineRec[];
  weather: Weather | null;
  me: ReaderPosition | null;
  /** The time the question is about (place's wall clock), when it asked about later. */
  targetTime: string;
  localTime: string;
  error: string;
  /** The area this details turn zooms into (tap). */
  parentArea?: string;
  /** Route questions: where the route starts (the reader, or the place they named). */
  origin?: LngLat | null;
}

export interface MapContext { language: string; previous?: { title: string; place: string } }

const SMALL = appSettings.models.luna;
const LARGE = appSettings.models.sol;

const now = () => new Date();
const fmtBbox = (b: BBox) => `west ${b[0].toFixed(4)}, south ${b[1].toFixed(4)}, east ${b[2].toFixed(4)}, north ${b[3].toFixed(4)}`;
const weatherText = (w: Weather | null) => (w ? `${w.kind}, ${Math.round(w.tempC)}°C${w.later ? `; later ${w.later.kind}, ${Math.round(w.later.tempC)}°C` : ''}` : 'unknown');

// Weather turns into one practical tip, like a friend would: umbrella, jacket, sunscreen.
const WEATHER_ADVICE = `Weather: when it matters for the plan, end the answer with one short practical tip from the forecast for the time asked: rain while walking → an umbrella; under about 10°C → a jacket; sunny and warm at a beach or outdoors → sunglasses and sunscreen; strong cold, heat or storm → say it plainly. When the weather favours it, prefer places with outdoor seating (terrace, patio) or indoor ones. No tip when the weather is unknown or unremarkable.`;

const OSM_KINDS = 'amenity=restaurant, amenity=cafe, amenity=bar, amenity=pub, amenity=fast_food, amenity=ice_cream, amenity=pharmacy, amenity=atm, amenity=fuel, amenity=hospital, shop=supermarket, shop=bakery, tourism=hotel, tourism=museum, leisure=park, leisure=playground';

function parseFrame(text: string, query: string): Frame {
  let j: Record<string, unknown> = {};
  try {
    j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  } catch {
    logger.warn('[Maps] frame JSON unreadable', { text: text.slice(0, 200) });
  }
  const view = j.view === 'nearby' || j.view === 'places' || j.view === 'route' ? j.view : 'areas';
  const osm = typeof j.osm === 'string' && /^[a-z_]+=[a-z_]+$/.test(j.osm) ? j.osm : '';
  return {
    view: view === 'nearby' && !osm ? 'places' : view,
    title: String(j.title ?? '').slice(0, 40) || query.slice(0, 40),
    place: String(j.place ?? '').slice(0, 120),
    bbox: validBbox(j.bbox) ? j.bbox : null,
    nearMe: j.near_me === true,
    osm,
    cuisine: String(j.cuisine ?? '').slice(0, 30),
    hoursAhead: Math.min(Math.max(Number(j.hours_ahead) || 0, 0), 72),
    radiusM: Math.min(Math.max(Number(j.radius_m) || 1200, 300), 5000),
    from: String(j.from ?? '').slice(0, 120),
  };
}

async function frameQuestion(query: string, ctx: MapContext, me: ReaderPosition): Promise<Frame> {
  const t = now();
  const prompt = `You frame a map that answers a question. Reply with one JSON object only, no prose:
{"view":"areas|nearby|places|route","title":"…","place":"…","bbox":[west,south,east,north],"near_me":false,"osm":"","cuisine":"","hours_ahead":0,"radius_m":1200,"from":""}

- view "route": the question asks how to get, go or walk to ONE specific destination, the way or directions there ("¿cómo llego a la Sagrada Familia?", "how do I get to JFK from Times Square", "ruta al Camp Nou"). place: the destination, geocodable with its city and country (the reader's city when the question doesn't name one). from: the start only when the question names one, else "" (= where the reader is). title: the destination in 1–4 words.
- view "nearby": the reader wants businesses or amenities around them or around a named spot (restaurants, cafes, bars, pharmacies, supermarkets, ATMs…), often "open now / later". Set osm to the closest OpenStreetMap tag from: ${OSM_KINDS}. cuisine: one word if asked (sushi, pizza, vegan…), else "".
- view "areas" (the default for discovering a city, region or country): what to see or do, where to stay, live or eat, which neighbourhoods, islands, regions, a trip or road trip. The answer is a set of zones.
- view "places": only when the question asks for one specific kind of named spot within a small place (the best museums in the Louvre area, beaches in Kauai, viewpoints in Lisbon's Alfama).
- near_me: true when the question says near me / nearby / around here / cerca / cercanos / por aquí / a mi alrededor, or asks for nearby things without naming a place.
- hours_ahead: when the question is about later ("in two hours", "tonight at 21:00", "más rato"), how many hours from now; else 0.
- title: 1–4 words naming the place, in the question's language (e.g. "NEW YORK CITY", "NEAR YOU").
- place: a geocodable place name with its country, in English or its local name ("Lower Manhattan, New York, USA"), "" when near_me.
- bbox: a tight box around the part of the place that answers the question, as [west_longitude, south_latitude, east_longitude, north_latitude].
- radius_m: for nearby, a walkable search radius (600–3000).

Reader: ${me.city || 'unknown city'}, ${me.country || 'unknown country'}; local time ${t.toString().slice(0, 21)}.${ctx.previous ? `\nThe map currently shows ${ctx.previous.title} (${ctx.previous.place}); a follow-up without a place stays there.` : ''}
Question: ${query}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = await streamLLMText(prompt, 400, () => {}, 20000, attempt ? LARGE : SMALL, 'minimal').catch(() => '');
    const f = parseFrame(text, query);
    if (f.place || f.bbox || f.nearMe) return f;
  }
  return parseFrame('', query);
}

/** The place's real box: GPS / IP circle for near me, else the geocoder's extent, else the model's box. */
async function groundBox(f: Frame, me: ReaderPosition): Promise<BBox | null> {
  if ((f.nearMe || !f.place) && me.at) return bboxAround(me.at, f.view === 'nearby' ? f.radiusM : 4000);
  if (!f.place) return f.bbox;
  const [hit] = await geocode(f.place, { limit: 1, layers: AREA_LAYERS });
  if (hit?.bbox && validBbox(hit.bbox)) {
    // The model's box is often tighter around what matters (central Paris, not the whole
    // department) — trusted only when it sits inside the real extent.
    const m = f.bbox;
    const inside = m && inBbox([m[0], m[1]], hit.bbox, 0.15) && inBbox([m[2], m[3]], hit.bbox, 0.15);
    return inside ? m : hit.bbox;
  }
  if (hit) return f.bbox && inBbox(hit.at, f.bbox, 0.2) ? f.bbox : bboxAround(hit.at, f.view === 'nearby' ? f.radiusM : 6000);
  return f.bbox;
}

const pad = (b: BBox, frac: number): BBox => {
  const dx = (b[2] - b[0]) * frac;
  const dy = (b[3] - b[1]) * frac;
  return [b[0] - dx, b[1] - dy, b[2] + dx, b[3] + dy];
};

/** Snap a named point to the geocoder inside the box; null when it can't be placed. */
async function groundPoint(name: string, place: string, guess: LngLat, box: BBox, layers?: string[]): Promise<LngLat | null> {
  const within = pad(box, 0.35);
  const hits = await geocode(place ? `${name}, ${place}` : name, { within, near: guess, limit: 1, layers });
  const hit = hits[0] ?? (await geocode(name, { within, near: guess, limit: 1, layers }))[0];
  if (hit) return hit.at;
  return inBbox(guess, box, 0.1) ? guess : null;
}

function areasPrompt(query: string, f: Frame, box: BBox, ctx: MapContext, w: Weather | null, me: ReaderPosition): string {
  return `You draw an AI map that answers: "${query}"
Place: ${f.place || me.city}. Map box: ${fmtBbox(box)}.
Reader: ${me.city || 'unknown'}; local time ${clock(now())}; weather there: ${weatherText(w)}.
Write in ${ctx.language}.

1) The answer: 2 short paragraphs, at most 70 words in all, warm and concrete. Wrap every area you mention in [[double brackets]], spelled exactly as in its record.
2) A line with only @@
3) 4 to 8 records, one per line, most useful first:
AREA|name|lat|lng|radius_m|icon|note|corners
- name: the real name of the neighbourhood, district, island, town or stop.
- lat|lng: its real centre in decimal degrees (4 decimals), inside the box.
- radius_m: its rough size in metres.
- icon: one of ${MAP_ICONS.join(', ')}.
- note: 2 to 6 words that answer the question for this area (e.g. "cafés, boutiques, brownstones").
- corners: 5 to 8 points "lat,lng" separated by ";" tracing the area's real outline.
${WEATHER_ADVICE}
No markdown, nothing after the records.`;
}

function placesPrompt(query: string, f: Frame, box: BBox, ctx: MapContext, area: string | undefined): string {
  return `You draw the detailed view of an AI map that answers: "${query}"
${area ? `Zoomed into: ${area} (${f.place}).` : `Place: ${f.place}.`} Map box: ${fmtBbox(box)}.
Write in ${ctx.language}.

1) 1 or 2 sentences, at most 40 words. Wrap every place you mention in [[double brackets]], spelled exactly as in its record.
2) A line with only @@
3) 6 to 10 records, one per line, the best first, all inside the box:
PLACE|name|lat|lng|icon|kind|note
- name: the real name as on a map. lat|lng: its real position (5 decimals).
- icon: one of ${MAP_ICONS.join(', ')}. kind: 1 or 2 words (e.g. "Food", "Museum", "Street").
- note: 3 to 8 words on why it fits the question.
Then at most 2 streets or walks worth following:
LINE|name|lat,lng;lat,lng;…|note   (2 to 6 points along the real street)
No markdown, nothing after the records.`;
}

function nearbyPrompt(query: string, ctx: MapContext, places: MapPlace[], me: ReaderPosition, w: Weather | null, target: string, local: string): string {
  const list = places.map((p, i) => `${i}. ${p.name} — ${p.kind}${p.note ? ` (${p.note})` : ''} — ${p.distanceM !== undefined ? `${Math.round(p.distanceM)} m` : ''} — ${p.open === true ? 'open' : p.open === false ? 'closed' : 'hours unknown'}${target ? ` at ${target}` : ' now'}${p.outdoor === true ? ' — outdoor seating' : p.outdoor === false ? ' — indoor only' : ''}`).join('\n');
  return `Answer on a map: "${query}"
The reader is ${me.precise ? 'at their phone\'s location' : `around ${me.city || 'their city'} (approximate)`}. Local time ${local}${target ? `; the question is about ${target}` : ''}. Weather: ${weatherText(w)}.
Real places found nearby (index. name — kind — distance — status):
${list}
Write in ${ctx.language}.

1) 2 or 3 sentences, at most 60 words: recommend the best 2–4 for the question, wrap each name in [[double brackets]] exactly as listed, and be honest about hours (for "hours unknown", suggest checking). ${WEATHER_ADVICE}
2) A line with only @@
3) One line per listed place: NOTE|index|3 to 7 words (what it is, why it fits)
No markdown.`;
}

function toMapPlace(p: NearbyPlace, i: number, when: Date | null): MapPlace {
  const kind = p.cuisine ? p.cuisine.split(',')[0] : p.tag.split('=')[1].replace(/_/g, ' ');
  return {
    id: p.id, name: p.name, at: p.at, icon: iconForTag(p.tag), kind, note: '', color: i,
    distanceM: p.distanceM, open: when ? isOpenAt(p.openingHours, when) : null, hours: p.openingHours,
    address: p.address, website: p.website, phone: p.phone, outdoor: p.outdoor,
  };
}

function iconForTag(tag: string): string {
  const v = tag.split('=')[1] ?? '';
  return ({ cafe: 'coffee', bar: 'bar', pub: 'bar', ice_cream: 'food', museum: 'museum', park: 'park', playground: 'family', hotel: 'hotel', supermarket: 'shopping', bakery: 'food', pharmacy: 'star', atm: 'star', fuel: 'star', hospital: 'star' } as Record<string, string>)[v] ?? 'food';
}

export interface RunOptions {
  ctx: MapContext;
  /** Tap on an area: its name and box (details view). */
  zoom?: { area: string; box: BBox; parent: MapTurn };
  onUpdate: (turn: MapTurn) => void;
  signal?: AbortSignal;
}

/** Run one map turn, calling onUpdate with a fresh snapshot after every step. */
export async function runMapTurn(query: string, opts: RunOptions): Promise<MapTurn> {
  const local = clock(now());
  let turn: MapTurn = {
    query, phase: 'framing', view: 'areas', title: '', place: '', bbox: null, answer: '', areas: [], places: [], lines: [],
    weather: null, me: null, targetTime: '', localTime: local, error: '', parentArea: opts.zoom?.area,
  };
  const emit = (patch: Partial<MapTurn>) => {
    if (opts.signal?.aborted) return;
    turn = { ...turn, ...patch };
    opts.onUpdate(turn);
  };

  try {
    let frame: Frame;
    let box: BBox | null;
    let me: ReaderPosition;
    if (opts.zoom) {
      const parent = opts.zoom.parent;
      me = parent.me ?? { at: null, precise: false, city: '', country: '' };
      frame = { view: 'places', title: opts.zoom.area.toUpperCase(), place: parent.place, bbox: opts.zoom.box, nearMe: false, osm: '', cuisine: '', hoursAhead: 0, radiusM: 1200, from: '' };
      box = opts.zoom.box;
      emit({ view: 'places', title: frame.title, place: parent.place, bbox: box, me, weather: parent.weather, phase: 'searching' });
    } else {
      // IP place first (fast); GPS is asked only if the frame says "near me".
      const ipMe = await readerPosition(false);
      frame = await frameQuestion(query, opts.ctx, ipMe);
      // Nearby questions always try the phone's GPS. "Near me" also when the model named the
      // reader's own city (it only knows the city from the IP or the time zone).
      me = frame.nearMe || frame.view === 'nearby' ? await readerPosition(true) : ipMe;
      const ownCity = !!me.city && frame.place.toLowerCase().startsWith(me.city.toLowerCase());
      if (frame.view === 'nearby' && me.precise && (!frame.place || ownCity)) frame = { ...frame, nearMe: true, place: '' };
      if (frame.view === 'nearby' && !frame.place && !me.at) throw new Error('location');
      emit({ view: frame.view, title: frame.title, place: frame.place, me, phase: 'searching', bbox: frame.bbox });
      // A route is framed by its two ends below, not by an area.
      box = frame.view === 'route' ? frame.bbox ?? bboxAround(me.at ?? [0, 0], 4000) : await groundBox(frame, me);
      if (!box) throw new Error('place');
      emit({ bbox: box });
    }
    if (opts.signal?.aborted) return turn;

    // How do I get there: the destination on the map and where the route starts; the page opens
    // the destination's card, which finds the routes (Mapbox, and the city's transit) and draws one.
    if (frame.view === 'route') {
      const start = frame.from ? (await geocode(frame.from, { near: me.at ?? undefined, limit: 1 }))[0]?.at ?? null : (await readerPosition(true)).at;
      if (!start) throw new Error('location');
      const [hit] = await geocode(frame.place, { near: start, limit: 1 });
      if (!hit) throw new Error('place');
      const dest: MapPlace = { id: `route:${hit.at.join(',')}`, name: hit.name || frame.title, at: hit.at, icon: 'star', kind: hit.kind, note: '', color: 0 };
      const pts = [start, hit.at];
      const fit: BBox = [Math.min(pts[0][0], pts[1][0]), Math.min(pts[0][1], pts[1][1]), Math.max(pts[0][0], pts[1][0]), Math.max(pts[0][1], pts[1][1])];
      emit({ places: [dest], origin: start, bbox: fit, phase: 'done' });
      return turn;
    }

    const center = centroid([[box[0], box[1]], [box[2], box[3]]]);
    const weather = opts.zoom ? opts.zoom.parent.weather : await weatherAt(frame.view === 'nearby' && me.at ? me.at : center, frame.hoursAhead);
    const placeNow = placeTime(now(), weather?.utcOffsetSec ?? null);
    const when = frame.hoursAhead > 0 ? new Date(placeNow.getTime() + frame.hoursAhead * 3600000) : placeNow;
    emit({ weather, targetTime: frame.hoursAhead > 0 ? clock(when) : '', localTime: clock(placeNow) });

    if (frame.view === 'nearby') {
      const [key, value] = frame.osm.split('=');
      const from = frame.nearMe || !frame.place ? me.at! : center;
      const found = await findNearby(from, frame.radiusM, key, value, frame.cuisine);
      // Open (or unknown) first, then nearest; closed ones only when there's little else.
      const ranked = found.map((p, i) => toMapPlace(p, i, when))
        .sort((a, b) => (a.open === false ? 1 : 0) - (b.open === false ? 1 : 0) || (a.open === true ? 0 : 1) - (b.open === true ? 0 : 1) || (a.distanceM ?? 0) - (b.distanceM ?? 0))
        .slice(0, 10)
        .map((p, i) => ({ ...p, color: i }));
      if (!ranked.length) throw new Error('nothing');
      const pts = ranked.map((p) => p.at).concat(me.at && frame.nearMe ? [me.at] : []);
      const fit: BBox = [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
      emit({ places: ranked, bbox: fit, phase: 'drawing' });
      let said = '';
      await streamLLMText(nearbyPrompt(query, opts.ctx, ranked, me, weather, frame.hoursAhead > 0 ? clock(when) : '', clock(placeNow)), 900, (chunk) => {
        said += chunk;
        const s = parseMapStream(said);
        emit({ answer: s.answer, places: ranked.map((p, i) => ({ ...p, note: s.notes[i] ?? p.note })) });
      }, 45000, LARGE, 'minimal');
      const s = parseMapStream(`${said}\n`);
      emit({ answer: s.answer, places: ranked.map((p, i) => ({ ...p, note: s.notes[i] ?? p.note })) });
      emit({ phase: 'done' });
      return turn;
    }

    emit({ phase: 'drawing' });
    const prompt = frame.view === 'places' ? placesPrompt(query, frame, box, opts.ctx, opts.zoom?.area) : areasPrompt(query, frame, box, opts.ctx, weather, me);
    const grounded = new Map<string, Promise<LngLat | null>>();
    const snapped = new Map<string, LngLat | null>();
    let text = '';
    const apply = () => {
      const s = parseMapStream(text);
      const areas: MapArea[] = s.areas.flatMap((a, i) => {
        const g = snapped.get(`A:${a.name}`);
        if (g === null) return []; // could not be placed: dropped
        const at = g ?? a.center;
        if (!inBbox(at, box!, 0.4)) return [];
        return [{ ...a, center: at, corners: g ? translate(a.corners, a.center, g) : a.corners, color: i }];
      });
      const places: MapPlace[] = s.places.flatMap((p, i) => {
        const g = snapped.get(`P:${p.name}`);
        if (g === null) return [];
        return [{ id: `p${i}`, name: p.name, at: g ?? p.at, icon: p.icon, kind: p.kind, note: p.note, color: i }];
      });
      emit({ answer: s.answer, areas, places, lines: s.lines.filter((l) => l.path.some((p) => inBbox(p, box!, 0.3))) });
      // Ground each finished record once, in parallel with the stream.
      for (const a of s.areas) {
        const k = `A:${a.name}`;
        if (a.complete && !grounded.has(k)) grounded.set(k, groundPoint(a.name, frame.place, a.center, box!, AREA_LAYERS).then((g) => {
          // Keep the model's centre when OSM's point is far off (a namesake elsewhere).
          const v = g && distanceM(g, a.center) < Math.max(a.radiusM * 2.5, 2500) ? g : g === null ? null : a.center;
          snapped.set(k, v);
          apply();
          return v;
        }));
      }
      for (const p of s.places) {
        const k = `P:${p.name}`;
        if (!grounded.has(k)) grounded.set(k, groundPoint(p.name, frame.place, p.at, box!).then((g) => { snapped.set(k, g); apply(); return g; }));
      }
    };
    await streamLLMText(prompt, frame.view === 'places' ? 1400 : 1800, (chunk) => { text += chunk; apply(); }, 60000, LARGE, 'minimal');
    text += '\n'; // the last record line is complete once the stream ends
    apply();
    await Promise.all(grounded.values());
    apply();
    emit({ phase: 'done' });
    return turn;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    logger.warn('[Maps] turn failed', { msg });
    emit({ phase: 'error', error: msg });
    return turn;
  }
}
