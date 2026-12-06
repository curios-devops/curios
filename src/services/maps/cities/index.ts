// Public transport, city by city. Mapbox has none, so a city appears here only when its own
// operator offers live data we can use; anywhere else there is no transit option at all.
// To add a city: a folder like barcelona/ (area check + fetch) and one line below.

import type { LngLat } from '../geometry';
import type { Route } from '../directions';
import { barcelonaTransit, inBarcelona } from './barcelona';

export async function transitRoute(from: LngLat, to: LngLat, signal?: AbortSignal): Promise<Route | null> {
  if (inBarcelona(from) && inBarcelona(to)) return barcelonaTransit(from, to, signal);
  return null;
}
