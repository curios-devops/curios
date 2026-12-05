// Barcelona: public transport from TMB (metro, bus, tram, through its route planner), only for
// trips that start and end inside TMB's area. The keys stay on the server (transit-barcelona
// edge function). Slow (> 4 s) or failing → null at once, and the place card keeps Mapbox's routes.

import { supabase } from '../../../../lib/supabase.ts';
import type { LngLat } from '../../geometry';
import type { Route } from '../../directions';
import { transitFrom, type PlannerResponse } from './planner';

/** Barcelona and its metropolitan area (where TMB's planner has service). [w, s, e, n] */
export const BARCELONA_BBOX = [1.92, 41.27, 2.33, 41.53] as const;

export const inBarcelona = ([lng, lat]: LngLat) =>
  lng >= BARCELONA_BBOX[0] && lng <= BARCELONA_BBOX[2] && lat >= BARCELONA_BBOX[1] && lat <= BARCELONA_BBOX[3];

const TIMEOUT_MS = 4000;

export async function barcelonaTransit(from: LngLat, to: LngLat, signal?: AbortSignal): Promise<Route | null> {
  try {
    const { data, error } = await supabase.functions.invoke('transit-barcelona', { body: { from, to }, signal, timeout: TIMEOUT_MS });
    if (error || !data) return null;
    return transitFrom(data as PlannerResponse);
  } catch {
    return null;
  }
}
