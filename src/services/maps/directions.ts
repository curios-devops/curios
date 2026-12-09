// Routes on the map: Mapbox Directions (free up to 100k requests a month), OSRM (FOSSGIS) when
// Mapbox fails. Only the profiles
// Mapbox has: car, on foot, by bike. Mapbox has no public transit: that comes only from a city's
// own operator (cities/), where we have one. A mode with no route simply isn't offered — never
// a straight line pretending to be one.

import { MAPBOX_TOKEN } from './mapStyle';
import type { LngLat } from './geometry';

export type MapboxMode = 'driving' | 'walking' | 'cycling';
export type TravelMode = MapboxMode | 'transit';
export const TRAVEL_MODES: MapboxMode[] = ['driving', 'walking', 'cycling'];
/** The order the mode buttons appear in. */
export const MODE_ORDER: TravelMode[] = ['driving', 'walking', 'transit', 'cycling'];

/** One leg of a transit trip: a walk, or a ride on one line. The rest is what the written steps say
 *  (Google / Apple Maps style): the kind of ride, where it starts and ends, towards where, when, how
 *  long and how many stops. */
export interface RouteLeg {
  walk: boolean; line: string; color: string | null; path: LngLat[];
  kind?: string; from?: string; to?: string; headsign?: string; start?: string; end?: string;
  durationS?: number; distanceM?: number; stops?: number;
}

/** One turn of a car, walk or bike route, as Mapbox writes it in the asked language ("Gira a la
 *  derecha en Carrer de Mallorca"): what to do, then how far until the next one. */
export interface TurnStep {
  instruction: string; type: string; modifier?: string; distanceM: number; durationS: number;
}

export interface Route {
  mode: TravelMode; durationS: number; distanceM: number; path: LngLat[];
  /** Transit only: the legs, and when the first ride leaves (place's clock, "14:32"), live or timetabled. */
  legs?: RouteLeg[]; departs?: string; live?: boolean;
  /** Car, on foot, by bike: the turns written out (Mapbox only; the OSRM fallback has no text). */
  steps?: TurnStep[];
}

interface DirectionsResponse {
  code?: string;
  routes?: {
    duration: number; distance: number; geometry?: { coordinates?: LngLat[] };
    legs?: { steps?: { distance: number; duration: number; maneuver?: { instruction?: string; type?: string; modifier?: string } }[] }[];
  }[];
}

/** Directions JSON → a route, or null when Mapbox has none for this mode. */
export function routeFrom(mode: MapboxMode, json: DirectionsResponse): Route | null {
  const r = json.code === 'Ok' ? json.routes?.[0] : undefined;
  const path = r?.geometry?.coordinates ?? [];
  if (!r || path.length < 2) return null;
  const steps = (r.legs ?? []).flatMap((l) => l.steps ?? [])
    .filter((st) => st.maneuver?.instruction)
    .map((st) => ({ instruction: st.maneuver!.instruction!, type: st.maneuver!.type ?? '', modifier: st.maneuver!.modifier, distanceM: st.distance, durationS: st.duration }));
  return { mode, durationS: r.duration, distanceM: r.distance, path, ...(steps.length ? { steps } : {}) };
}

// Fallback when Mapbox fails or is blocked (network, 401/403, 429, 5xx — not "no route"): the
// FOSSGIS OSRM servers on OpenStreetMap data, keyless and in the same response shape. Volunteer-run:
// at most 1 request a second, no guarantee, so only ever a fallback.
const OSRM_PROFILE: Record<MapboxMode, string> = { driving: 'routed-car', walking: 'routed-foot', cycling: 'routed-bike' };

async function fetchOsrm(mode: MapboxMode, coords: string, signal?: AbortSignal): Promise<Route | null> {
  try {
    const res = await fetch(`https://routing.openstreetmap.de/${OSRM_PROFILE[mode]}/route/v1/driving/${coords}?overview=full&geometries=geojson`, { signal });
    return res.ok ? routeFrom(mode, await res.json()) : null;
  } catch {
    return null;
  }
}

/** lang: the question's language ("es"), for the written turns. */
export async function fetchRoute(mode: MapboxMode, from: LngLat, to: LngLat, signal?: AbortSignal, lang = 'en'): Promise<Route | null> {
  const coords = `${from[0]},${from[1]};${to[0]},${to[1]}`;
  const url = `https://api.mapbox.com/directions/v5/mapbox/${mode}/${coords}?geometries=geojson&overview=full&steps=true&language=${encodeURIComponent(lang)}&access_token=${MAPBOX_TOKEN}`;
  try {
    const res = await fetch(url, { signal });
    // 422 = no route (e.g. walking across an ocean): the mode isn't offered.
    if (res.status === 422) return null;
    if (!res.ok) return signal?.aborted ? null : fetchOsrm(mode, coords, signal);
    return routeFrom(mode, await res.json());
  } catch {
    return signal?.aborted ? null : fetchOsrm(mode, coords, signal);
  }
}

/** "8 min", "1 h 05 min". */
export function formatDuration(s: number): string {
  const m = Math.max(1, Math.round(s / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}

/** The route a "how do I get there" shows first: on foot when it's a short walk (20 min or less),
 *  else by car, else whatever was found. The card still offers every mode. */
export function likelyRoute(routes: Route[]): Route | null {
  const walk = routes.find((r) => r.mode === 'walking');
  if (walk && walk.durationS <= 20 * 60) return walk;
  return routes.find((r) => r.mode === 'driving') ?? routes[0] ?? null;
}
