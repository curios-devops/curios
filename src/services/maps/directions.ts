// Routes on the map: Mapbox Directions (free up to 100k requests a month). Only the profiles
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

/** One leg of a transit trip: a walk, or a ride on one line. */
export interface RouteLeg { walk: boolean; line: string; color: string | null; path: LngLat[] }

export interface Route {
  mode: TravelMode; durationS: number; distanceM: number; path: LngLat[];
  /** Transit only: the legs, and when the first ride leaves (place's clock, "14:32"), live or timetabled. */
  legs?: RouteLeg[]; departs?: string; live?: boolean;
}

interface DirectionsResponse {
  code?: string;
  routes?: { duration: number; distance: number; geometry?: { coordinates?: LngLat[] } }[];
}

/** Directions JSON → a route, or null when Mapbox has none for this mode. */
export function routeFrom(mode: MapboxMode, json: DirectionsResponse): Route | null {
  const r = json.code === 'Ok' ? json.routes?.[0] : undefined;
  const path = r?.geometry?.coordinates ?? [];
  if (!r || path.length < 2) return null;
  return { mode, durationS: r.duration, distanceM: r.distance, path };
}

export async function fetchRoute(mode: MapboxMode, from: LngLat, to: LngLat, signal?: AbortSignal): Promise<Route | null> {
  const coords = `${from[0]},${from[1]};${to[0]},${to[1]}`;
  const url = `https://api.mapbox.com/directions/v5/mapbox/${mode}/${coords}?geometries=geojson&overview=full&access_token=${MAPBOX_TOKEN}`;
  try {
    const res = await fetch(url, { signal });
    // 422 = no route (e.g. walking across an ocean): the mode isn't offered.
    if (!res.ok) return null;
    return routeFrom(mode, await res.json());
  } catch {
    return null;
  }
}

/** "8 min", "1 h 05 min". */
export function formatDuration(s: number): string {
  const m = Math.max(1, Math.round(s / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}
