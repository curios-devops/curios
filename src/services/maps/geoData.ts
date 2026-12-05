// Grounding for the AI map: real coordinates and data so the map never invents a place.
// Called from the browser (each has CORS):
//   - Mapbox (public token): Geocoding v6 for areas, Search Box for points and for places near
//     a point with opening hours, phone and website. Its results may only be shown on a Mapbox
//     map (the base map is one) and are not stored.
//   - OpenStreetMap, keyless, as backup and for what Mapbox lacks: Photon geocoding (islands,
//     or no token), Overpass → Nominatim places, and terraces (outdoor_seating).
//   - Open-Meteo: weather now / at a later hour, and the place's UTC offset (for its clock).

import { readerGeo } from '../../utils/readerGeo';
import { bboxAround, distanceM, type BBox, type LngLat } from './geometry';
import { MAPBOX_TOKEN } from './mapStyle';
import { periodsToSpec, type HoursPeriod } from './openingHours';

async function getJson<T>(url: string, ms: number, init?: RequestInit): Promise<T | null> {
  try {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

// ── Geocoding ──────────────────────────────────────────────────────────────────────────

export interface GeoHit { name: string; at: LngLat; bbox: BBox | null; kind: string }

interface PhotonFeature {
  properties: { name?: string; osm_key?: string; osm_value?: string; extent?: [number, number, number, number]; city?: string; country?: string };
  geometry: { coordinates: [number, number] };
}

/** Photon layers for places that are areas (not shops or streets): cities, districts, islands… */
export const AREA_LAYERS = ['city', 'district', 'locality', 'county', 'state', 'country', 'other'];

// Photon's public server rate-limits bursts: one lookup at a time, a short gap between them.
let inFlight = 0;
const waiting: (() => void)[] = [];
async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (inFlight >= 1) await new Promise<void>((r) => waiting.push(r));
  inFlight++;
  try {
    return await fn();
  } finally {
    await new Promise((r) => setTimeout(r, 120));
    inFlight--;
    waiting.shift()?.();
  }
}

const MAPBOX = 'https://api.mapbox.com/search';
const lang = () => (document.documentElement.lang || navigator.language || 'en').slice(0, 2);

// Photon layers → Mapbox Geocoding feature types. "other" (islands, natural areas) has none.
const MAPBOX_TYPES: Record<string, string[]> = {
  city: ['place'], district: ['district', 'neighborhood'], locality: ['locality', 'neighborhood'],
  county: ['district'], state: ['region'], country: ['country'],
};

interface MapboxFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    name?: string; feature_type?: string; bbox?: BBox; full_address?: string; address?: string;
    poi_category?: string[]; poi_category_ids?: string[];
    metadata?: { phone?: string; website?: string; open_hours?: { periods?: HoursPeriod[] } };
  };
}

/** Areas through Mapbox Geocoding, points (sights, streets, venues) through Search Box. */
async function mapboxGeocode(q: string, opts: { near?: LngLat; within?: BBox; limit?: number; layers?: string[] }): Promise<GeoHit[]> {
  // No language: a translated index mis-reads names ("New York City" in Spanish → City Island).
  const p = new URLSearchParams({ q: q.slice(0, 200), limit: String(Math.min(opts.limit ?? 1, 10)), access_token: MAPBOX_TOKEN });
  if (opts.near) p.set('proximity', `${opts.near[0]},${opts.near[1]}`);
  if (opts.within) p.set('bbox', opts.within.join(','));
  let url = `${MAPBOX}/searchbox/v1/forward?${p}`;
  if (opts.layers) {
    const types = [...new Set(opts.layers.flatMap((l) => MAPBOX_TYPES[l] ?? []))];
    p.set('types', types.join(','));
    url = `${MAPBOX}/geocode/v6/forward?${p}`;
  }
  const data = await getJson<{ features?: MapboxFeature[] }>(url, 3500);
  return (data?.features ?? []).map((f) => ({
    name: f.properties.name ?? q,
    at: f.geometry.coordinates,
    bbox: f.properties.bbox ?? null,
    kind: `mapbox:${f.properties.feature_type ?? ''}`,
  }));
}

/**
 * Names → points / boxes. `near` biases, `within` restricts to a box, `layers` asks for areas
 * (cities, districts, islands…) instead of shops. Mapbox first; Photon when Mapbox has nothing.
 */
export async function geocode(q: string, opts: { near?: LngLat; within?: BBox; limit?: number; layers?: string[] } = {}): Promise<GeoHit[]> {
  if (MAPBOX_TOKEN) {
    const hits = await mapboxGeocode(q, opts);
    if (hits.length) return hits;
  }
  return photon(q, opts);
}

/** Photon search (OpenStreetMap, keyless). */
async function photon(q: string, opts: { near?: LngLat; within?: BBox; limit?: number; layers?: string[] }): Promise<GeoHit[]> {
  const p = new URLSearchParams({ q: q.slice(0, 200), limit: String(opts.limit ?? 1) });
  if (opts.near) { p.set('lon', String(opts.near[0])); p.set('lat', String(opts.near[1])); }
  if (opts.within) p.set('bbox', opts.within.join(','));
  for (const l of opts.layers ?? []) p.append('layer', l);
  const data = await limited(() => getJson<{ features?: PhotonFeature[] }>(`https://photon.komoot.io/api/?${p}`, 3500));
  return (data?.features ?? []).map((f) => {
    const e = f.properties.extent; // [minLon, maxLat, maxLon, minLat]
    return {
      name: f.properties.name ?? q,
      at: f.geometry.coordinates,
      bbox: e ? [e[0], e[3], e[2], e[1]] as BBox : null,
      kind: `${f.properties.osm_key ?? ''}:${f.properties.osm_value ?? ''}`,
    };
  });
}

// ── Places near a point ────────────────────────────────────────────────────────────────

export interface NearbyPlace {
  id: string;
  name: string;
  at: LngLat;
  /** OSM key=value, e.g. amenity=restaurant. */
  tag: string;
  cuisine: string;
  openingHours: string;
  address: string;
  website: string;
  phone: string;
  /** outdoor_seating=yes/no; undefined when not tagged. */
  outdoor?: boolean;
  distanceM: number;
}

type Tags = Record<string, string>;
// Public Overpass mirrors, asked at once (the main one often answers 502; measured 2026-12-05).
const OVERPASS = ['https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter'];

function toPlace(id: string, name: string, at: LngLat, t: Tags, key: string, value: string, from: LngLat): NearbyPlace {
  return {
    id, name, at, tag: `${key}=${value}`,
    cuisine: (t.cuisine ?? '').replace(/_/g, ' ').replace(/;/g, ', '),
    openingHours: t.opening_hours ?? '',
    address: [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '),
    website: t.website ?? t['contact:website'] ?? '',
    phone: t.phone ?? t['contact:phone'] ?? '',
    outdoor: t.outdoor_seating === 'yes' ? true : t.outdoor_seating === 'no' ? false : undefined,
    distanceM: distanceM(from, at),
  };
}

/** Overpass, every mirror at once; the first that answers wins. null when none does within `ms`. */
async function overpassNearby(at: LngLat, radiusM: number, key: string, value: string, ms: number): Promise<NearbyPlace[] | null> {
  const q = `[out:json][timeout:${Math.ceil(ms / 1000)}];nwr["${key}"="${value}"]["name"](around:${Math.round(radiusM)},${at[1]},${at[0]});out center tags 80;`;
  type Elements = { elements?: { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Tags }[] };
  const data = await new Promise<Elements | null>((resolve) => {
    let left = OVERPASS.length;
    for (const url of OVERPASS) {
      void getJson<Elements>(url, ms, { method: 'POST', body: new URLSearchParams({ data: q }) }).then((d) => {
        if (d?.elements) resolve(d);
        else if (--left === 0) resolve(null);
      });
    }
  });
  if (!data?.elements) return null;
  return data.elements.flatMap((e) => {
    const lat = e.lat ?? e.center?.lat;
    const lon = e.lon ?? e.center?.lon;
    const t = e.tags ?? {};
    return lat === undefined || lon === undefined || !t.name ? [] : [toPlace(`${e.type}/${e.id}`, t.name, [lon, lat], t, key, value, at)];
  });
}

async function nominatimNearby(at: LngLat, radiusM: number, key: string, value: string): Promise<NearbyPlace[]> {
  const b = bboxAround(at, radiusM);
  const p = new URLSearchParams({
    q: value.replace(/_/g, ' '), format: 'jsonv2', viewbox: `${b[0]},${b[3]},${b[2]},${b[1]}`, bounded: '1',
    limit: '40', extratags: '1', addressdetails: '1',
  });
  const data = await getJson<{ osm_type: string; osm_id: number; lat: string; lon: string; name: string; category: string; type: string; extratags?: Tags; address?: Tags }[]>(
    `https://nominatim.openstreetmap.org/search?${p}`, 5000, { headers: { 'Accept-Language': navigator.language || 'en' } },
  );
  return (data ?? []).filter((d) => d.name && (d.category === key || d.type === value)).map((d) =>
    toPlace(`${d.osm_type}/${d.osm_id}`, d.name, [Number(d.lon), Number(d.lat)], { ...(d.extratags ?? {}), 'addr:street': d.address?.road ?? '', 'addr:housenumber': d.address?.house_number ?? '' }, key, value, at));
}

// OSM kinds the frame asks for → Mapbox category ids, where the name differs.
const MAPBOX_CATEGORY: Record<string, string> = { fuel: 'gas_station' };

/** Mapbox category search in a box around the point; null when Mapbox can't answer. */
async function mapboxNearby(at: LngLat, radiusM: number, key: string, value: string): Promise<NearbyPlace[] | null> {
  if (!MAPBOX_TOKEN) return null;
  const p = new URLSearchParams({ proximity: `${at[0]},${at[1]}`, bbox: bboxAround(at, radiusM).join(','), limit: '25', language: lang(), access_token: MAPBOX_TOKEN });
  const data = await getJson<{ features?: MapboxFeature[] }>(`${MAPBOX}/searchbox/v1/category/${MAPBOX_CATEGORY[value] ?? value}?${p}`, 4000);
  if (!data?.features) return null;
  return data.features.flatMap((f, i) => {
    const pr = f.properties;
    if (!pr.name) return [];
    const where: LngLat = f.geometry.coordinates;
    return [{
      id: `mapbox/${i}/${pr.name}`, name: pr.name, at: where, tag: `${key}=${value}`,
      cuisine: (pr.poi_category ?? []).slice(0, 3).join(', '),
      openingHours: periodsToSpec(pr.metadata?.open_hours?.periods),
      address: pr.address ?? pr.full_address ?? '',
      website: pr.metadata?.website ?? '', phone: pr.metadata?.phone ?? '',
      distanceM: distanceM(at, where),
    }];
  });
}

const sameName = (a: string, b: string) => {
  const n = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return n(a) === n(b);
};

/** Terraces (and hours or contacts Mapbox lacks) from the same place in OpenStreetMap. */
function enrich(places: NearbyPlace[], osm: NearbyPlace[] | null): NearbyPlace[] {
  if (!osm?.length) return places;
  return places.map((p) => {
    const o = osm.find((x) => sameName(x.name, p.name) && distanceM(x.at, p.at) < 150);
    return o ? { ...p, outdoor: o.outdoor, openingHours: p.openingHours || o.openingHours, website: p.website || o.website, phone: p.phone || o.phone } : p;
  });
}

/**
 * Named places of one kind around a point, nearest first. Mapbox (hours for most places) with
 * Overpass in parallel for terraces (Mapbox has none), waited for at most 2.5 s after Mapbox;
 * OpenStreetMap alone (Overpass, then Nominatim) when Mapbox can't answer. Widens the circle
 * once when it finds fewer than 6.
 */
export async function findNearby(at: LngLat, radiusM: number, key: string, value: string, cuisine = ''): Promise<NearbyPlace[]> {
  const run = async (r: number) => {
    const osmP = overpassNearby(at, r, key, value, 7000);
    const mb = await mapboxNearby(at, r, key, value);
    if (mb?.length) {
      // Terraces are a bonus: wait for OpenStreetMap at most 2.5 s more.
      const osm = await Promise.race([osmP, new Promise<null>((res) => setTimeout(() => res(null), 2500))]);
      return enrich(mb, osm);
    }
    return (await osmP) ?? (await nominatimNearby(at, r, key, value));
  };
  let places = await run(radiusM);
  if (places.length < 6) places = await run(radiusM * 2.5);
  const c = cuisine.toLowerCase();
  const matching = c ? places.filter((p) => p.cuisine.toLowerCase().includes(c) || p.name.toLowerCase().includes(c)) : places;
  const unique = new Map<string, NearbyPlace>();
  for (const p of (matching.length >= 3 ? matching : places).sort((a, b) => a.distanceM - b.distanceM)) {
    const k = p.name.toLowerCase();
    if (!unique.has(k)) unique.set(k, p);
  }
  return [...unique.values()];
}

// ── Weather and the place's clock ──────────────────────────────────────────────────────

export interface Weather {
  tempC: number;
  kind: 'clear' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'storm';
  isDay: boolean;
  /** At the target hour (when asked about later), else null. */
  later: { tempC: number; kind: Weather['kind'] } | null;
  utcOffsetSec: number;
}

const wmo = (c: number): Weather['kind'] =>
  c === 0 || c === 1 ? 'clear' : c <= 3 ? 'cloudy' : c <= 48 ? 'fog' : c <= 67 || (c >= 80 && c <= 82) ? 'rain' : c <= 86 ? 'snow' : 'storm';

export async function weatherAt(at: LngLat, hoursAhead = 0): Promise<Weather | null> {
  const p = new URLSearchParams({
    latitude: at[1].toFixed(3), longitude: at[0].toFixed(3), current: 'temperature_2m,weather_code,is_day',
    hourly: 'temperature_2m,weather_code', forecast_hours: String(Math.max(2, Math.ceil(hoursAhead) + 1)), timezone: 'auto',
  });
  const d = await getJson<{ utc_offset_seconds: number; current: { temperature_2m: number; weather_code: number; is_day: number }; hourly?: { temperature_2m: number[]; weather_code: number[] } }>(
    `https://api.open-meteo.com/v1/forecast?${p}`, 3000,
  );
  if (!d?.current) return null;
  const h = Math.round(hoursAhead);
  const later = h > 0 && d.hourly?.temperature_2m?.[h] !== undefined
    ? { tempC: d.hourly.temperature_2m[h], kind: wmo(d.hourly.weather_code[h]) }
    : null;
  return { tempC: d.current.temperature_2m, kind: wmo(d.current.weather_code), isDay: d.current.is_day === 1, later, utcOffsetSec: d.utc_offset_seconds };
}

// ── Where the reader is ────────────────────────────────────────────────────────────────

export interface ReaderPosition { at: LngLat | null; precise: boolean; city: string; country: string }

let gps: Promise<LngLat | null> | null = null;
/** The phone's GPS (asked only when a question is about "near me"); null if refused or slow. */
export function devicePosition(): Promise<LngLat | null> {
  if (!('geolocation' in navigator)) return Promise.resolve(null);
  return (gps ??= new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve([p.coords.longitude, p.coords.latitude]),
      () => { gps = null; resolve(null); },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
    );
  }));
}

/** GPS when `precise` is wanted and allowed, else the IP city from /api/geo. */
export async function readerPosition(precise: boolean): Promise<ReaderPosition> {
  const [geo, fix] = await Promise.all([readerGeo(), precise ? devicePosition() : Promise.resolve(null)]);
  const ip: LngLat | null = geo.lat !== null && geo.lng !== null ? [geo.lng, geo.lat] : null;
  return { at: fix ?? ip, precise: !!fix, city: geo.city, country: geo.country };
}
