import { beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('../../../lib/supabase.ts', () => ({ supabase: { functions: { invoke } } }));

import { transitRoute } from './index';
import { decodePolyline, transitFrom } from './barcelona/planner';

const BARCELONETA: [number, number] = [2.189, 41.3795];
const SAGRADA_FAMILIA: [number, number] = [2.1744, 41.4036];
const MADRID_SOL: [number, number] = [-3.7035, 40.4169];
const MADRID_PRADO: [number, number] = [-3.6921, 40.4138];

// Two points ~1 km apart in Barcelona, encoded the way OpenTripPlanner sends legGeometry.points.
const encode = (pts: [number, number][]) => {
  let out = '', pLat = 0, pLng = 0;
  const enc = (v: number) => { v = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const [lng, lat] of pts) { const la = Math.round(lat * 1e5), ln = Math.round(lng * 1e5); out += enc(la - pLat) + enc(ln - pLng); pLat = la; pLng = ln; }
  return out;
};
const seg = (a: [number, number], b: [number, number]) => ({ points: encode([a, b]) });
const walk = (a: [number, number], b: [number, number], distance = 200) => ({ mode: 'WALK', distance, legGeometry: seg(a, b) });
const STOP_A: [number, number] = [2.1857, 41.3818];
const STOP_B: [number, number] = [2.1755, 41.4031];
// 14:32 in Barcelona on 2026-12-02 (CET = UTC+1).
const AT_1432 = Date.UTC(2026, 11, 2, 13, 32);
const metro = { mode: 'SUBWAY', routeShortName: 'L4', routeColor: 'FFC400', startTime: AT_1432, realTime: true, distance: 2600, legGeometry: seg(STOP_A, STOP_B) };

describe('TMB planner answer → one transit route', () => {
  it('decodes Google polylines (the reference example)', () => {
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([[-120.2, 38.5], [-120.95, 40.7], [-126.453, 43.252]]);
  });
  it('a walk-only answer is not transit: the walking route already covers it', () => {
    expect(transitFrom({ plan: { itineraries: [{ duration: 900, legs: [walk(BARCELONETA, SAGRADA_FAMILIA, 3000)] }] } })).toBeNull();
    expect(transitFrom({ plan: null })).toBeNull();
  });
  it('keeps the fastest ride, its line in its own colour and when it leaves on Barcelona\'s clock', () => {
    const slow = { duration: 2400, legs: [walk(BARCELONETA, STOP_A), { ...metro, routeShortName: 'V15', mode: 'BUS' }, walk(STOP_B, SAGRADA_FAMILIA)] };
    const fast = { duration: 1260, legs: [walk(BARCELONETA, STOP_A), metro, walk(STOP_B, SAGRADA_FAMILIA)] };
    const r = transitFrom({ plan: { itineraries: [slow, fast] } })!;
    expect(r).toMatchObject({ mode: 'transit', durationS: 1260, distanceM: 3000, departs: '14:32', live: true });
    expect(r.legs!.map((l) => [l.walk, l.line, l.color])).toEqual([[true, '', null], [false, 'L4', '#FFC400'], [true, '', null]]);
  });
  // The card writes the trip out (walk to the stop, take the line towards…, ride N stops, get off at…):
  // each leg must carry its stop names, direction, times and stop count, never "Origin" as a place.
  it('keeps what the written steps need: stops, direction, times and how many stops', () => {
    const bus = { ...metro, mode: 'BUS', routeShortName: 'V15', from: { name: 'Pg de Joan de Borbó' }, to: { name: 'Sagrada Família' },
      headsign: 'Vall d\'Hebron', endTime: AT_1432 + 12 * 60000, duration: 720, intermediateStops: [{}, {}, {}, {}, {}] };
    const r = transitFrom({ plan: { itineraries: [{ duration: 1260, legs: [{ ...walk(BARCELONETA, STOP_A), from: { name: 'Origin' }, to: { name: 'Pg de Joan de Borbó' }, duration: 240 }, bus, walk(STOP_B, SAGRADA_FAMILIA)] }] } })!;
    expect(r.legs![0]).toMatchObject({ walk: true, from: undefined, to: 'Pg de Joan de Borbó', durationS: 240 });
    expect(r.legs![1]).toMatchObject({ kind: 'BUS', line: 'V15', from: 'Pg de Joan de Borbó', to: 'Sagrada Família', headsign: 'Vall d\'Hebron', start: '14:32', end: '14:44', durationS: 720, stops: 6 });
  });
  it('drops an itinerary with a leg it cannot draw instead of guessing a line', () => {
    const broken = { duration: 600, legs: [walk(BARCELONETA, STOP_A), { ...metro, legGeometry: { points: '' } }] };
    expect(transitFrom({ plan: { itineraries: [broken] } })).toBeNull();
  });
});

describe('transit by city (TMB only inside Barcelona, Mapbox routes otherwise)', () => {
  beforeEach(() => invoke.mockReset());

  it('never calls TMB for a trip outside Barcelona', async () => {
    expect(await transitRoute(MADRID_SOL, MADRID_PRADO)).toBeNull();
    expect(await transitRoute(BARCELONETA, MADRID_SOL)).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });
  it('asks TMB (through our edge function, 4 s at most) for a trip inside Barcelona', async () => {
    invoke.mockResolvedValue({ data: { plan: { itineraries: [{ duration: 1260, legs: [walk(BARCELONETA, STOP_A), metro, walk(STOP_B, SAGRADA_FAMILIA)] }] } }, error: null });
    const r = await transitRoute(BARCELONETA, SAGRADA_FAMILIA);
    expect(r?.mode).toBe('transit');
    expect(invoke).toHaveBeenCalledWith('transit-barcelona', expect.objectContaining({ body: { from: BARCELONETA, to: SAGRADA_FAMILIA }, timeout: 4000 }));
  });
  it('falls back at once (no transit option) when TMB errors, times out or is not configured', async () => {
    invoke.mockResolvedValueOnce({ data: null, error: new Error('503 not configured') });
    expect(await transitRoute(BARCELONETA, SAGRADA_FAMILIA)).toBeNull();
    invoke.mockRejectedValueOnce(new Error('timeout'));
    expect(await transitRoute(BARCELONETA, SAGRADA_FAMILIA)).toBeNull();
  });
});
