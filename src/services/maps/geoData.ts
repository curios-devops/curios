// Grounding for the AI map: real coordinates and data so the map never invents a place.
// All free and keyless, called from the browser (each has CORS):
//   - Photon (komoot, OpenStreetMap): geocoding names → points / boxes.
//   - Overpass (OpenStreetMap) → Nominatim fallback: places near a point, with opening_hours.
//   - Open-Meteo: weather now / at a later hour, and the place's UTC offset (for its clock).
// The places source is one function (findNearby) so a keyed provider can replace it later.

import { readerGeo } from '../../utils/readerGeo';
import { bboxAround, distanceM, type BBox, type LngLat } from './geometry';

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

/** Photon search; `near` biases, `within` restricts to a box, `layers` to kinds of place. */
export async function geocode(q: string, opts: { near?: LngLat; within?: BBox; limit?: number; layers?: string[] } = {}): Promise<GeoHit[]> {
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
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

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

async function overpassNearby(at: LngLat, radiusM: number, key: string, value: string): Promise<NearbyPlace[] | null> {
  const q = `[out:json][timeout:7];nwr["${key}"="${value}"]["name"](around:${Math.round(radiusM)},${at[1]},${at[0]});out center tags 80;`;
  for (const url of OVERPASS) {
    const data = await getJson<{ elements?: { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Tags }[] }>(
      url, 7000, { method: 'POST', body: new URLSearchParams({ data: q }) },
    );
    if (!data?.elements) continue;
    return data.elements.flatMap((e) => {
      const lat = e.lat ?? e.center?.lat;
      const lon = e.lon ?? e.center?.lon;
      const t = e.tags ?? {};
      return lat === undefined || lon === undefined || !t.name ? [] : [toPlace(`${e.type}/${e.id}`, t.name, [lon, lat], t, key, value, at)];
    });
  }
  return null;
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

/**
 * Named places of one OSM kind around a point, nearest first. Overpass first (richest tags),
 * Nominatim when Overpass is busy. Widens the circle once when it finds fewer than 6.
 */
export async function findNearby(at: LngLat, radiusM: number, key: string, value: string, cuisine = ''): Promise<NearbyPlace[]> {
  const run = async (r: number) => (await overpassNearby(at, r, key, value)) ?? (await nominatimNearby(at, r, key, value));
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
