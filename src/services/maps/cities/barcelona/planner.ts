// TMB's route planner (OpenTripPlanner) answer → one transit Route. Pure, so it is tested
// without the network. Times are shown on Barcelona's clock, wherever the reader is.

import type { LngLat } from '../../geometry';
import type { Route, RouteLeg } from '../../directions';

interface PlannerLeg {
  mode?: string; routeShortName?: string; route?: string; routeColor?: string;
  startTime?: number; endTime?: number; duration?: number; distance?: number; realTime?: boolean;
  from?: { name?: string }; to?: { name?: string }; headsign?: string; intermediateStops?: unknown[];
  legGeometry?: { points?: string };
}
interface PlannerItinerary { duration?: number; legs?: PlannerLeg[] }
export interface PlannerResponse { plan?: { itineraries?: PlannerItinerary[] } | null }

/** Google encoded polyline (precision 5, as OpenTripPlanner sends it) → [lng, lat] points. */
export function decodePolyline(s: string): LngLat[] {
  const out: LngLat[] = [];
  let i = 0, lat = 0, lng = 0;
  const next = () => {
    let shift = 0, result = 0, b: number;
    do { b = s.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20 && i < s.length);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < s.length) {
    lat += next();
    lng += next();
    out.push([lng / 1e5, lat / 1e5]);
  }
  return out;
}

// OpenTripPlanner names the trip's two ends "Origin" / "Destination" (or leaves them empty):
// those say nothing in a step, so the step falls back to its own words.
const placeName = (n?: string) => (n && !/^(origin|destination)$/i.test(n.trim()) ? n.trim() : undefined);

const clock = (ms: number) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false }).format(ms);

/**
 * The fastest itinerary that actually rides something, or null. A walk-only answer is not
 * transit (the walking route already covers it), and a leg without a drawable path drops the
 * whole itinerary rather than drawing a guess.
 */
export function transitFrom(json: PlannerResponse): Route | null {
  const options = (json.plan?.itineraries ?? [])
    .filter((it) => it.legs?.some((l) => l.mode !== 'WALK') && typeof it.duration === 'number')
    .sort((a, b) => a.duration! - b.duration!);
  for (const it of options) {
    const legs: RouteLeg[] = [];
    for (const l of it.legs!) {
      const path = decodePolyline(l.legGeometry?.points ?? '');
      if (path.length < 2) { legs.length = 0; break; }
      const walk = l.mode === 'WALK';
      legs.push({
        walk, line: walk ? '' : (l.routeShortName || l.route || l.mode || ''), color: !walk && /^[0-9a-f]{6}$/i.test(l.routeColor ?? '') ? `#${l.routeColor}` : null, path,
        kind: l.mode, from: placeName(l.from?.name), to: placeName(l.to?.name), headsign: l.headsign || undefined,
        start: typeof l.startTime === 'number' ? clock(l.startTime) : undefined, end: typeof l.endTime === 'number' ? clock(l.endTime) : undefined,
        durationS: typeof l.duration === 'number' ? l.duration : undefined, distanceM: typeof l.distance === 'number' ? l.distance : undefined,
        stops: !walk && Array.isArray(l.intermediateStops) ? l.intermediateStops.length + 1 : undefined,
      });
    }
    if (!legs.length) continue;
    const ride = it.legs!.find((l) => l.mode !== 'WALK')!;
    return {
      mode: 'transit',
      durationS: it.duration!,
      distanceM: it.legs!.reduce((d, l) => d + (l.distance ?? 0), 0),
      path: legs.flatMap((l) => l.path),
      legs,
      departs: typeof ride.startTime === 'number' ? clock(ride.startTime) : undefined,
      live: !!ride.realTime,
    };
  }
  return null;
}
