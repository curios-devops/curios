import { describe, expect, it, vi } from 'vitest';
import { blob, distanceM, formatDistance, growToMin, pointInPolygon, separate, centroid, smooth, validBbox, walkMinutes, type LngLat } from './geometry';
import { isOpenAt, parseOpeningHours, periodsToSpec, placeTime, type HoursPeriod } from './openingHours';
import { layoutLabels, totalOverlap, type LabelIn } from './labels';
import { answerParts, parseMapStream } from './mapStream';
import { fetchRoute, formatDuration, likelyRoute, routeFrom, type Route } from './directions';

// A Wednesday, 2026-12-02, at a wall-clock time.
const wed = (h: number, m = 0) => new Date(2026, 11, 2, h, m);
const sun = (h: number, m = 0) => new Date(2026, 11, 6, h, m);

describe('distances (the "650 m · 8 min walk" line on every place)', () => {
  it('measures a real distance: Puerta del Sol → Plaza Mayor is ~400 m', () => {
    const d = distanceM([-3.7035, 40.4169], [-3.7074, 40.4155]);
    expect(d).toBeGreaterThan(300);
    expect(d).toBeLessThan(450);
  });
  it('rounds for reading and hides a walk nobody would take', () => {
    expect(formatDistance(647)).toBe('650 m');
    expect(formatDistance(1234)).toBe('1.2 km');
    expect(walkMinutes(640)).toBe(8);
    expect(walkMinutes(20000)).toBeNull();
  });
});

describe('area shapes (model corners → clean, tappable, non-overlapping)', () => {
  const c: LngLat = [2.17, 41.39];
  it('the same name always draws the same blob (shapes do not jump on re-render)', () => {
    expect(blob(c, 500, 'Gràcia')).toEqual(blob(c, 500, 'Gràcia'));
  });
  it('grows a tiny area to the minimum tap radius', () => {
    const tiny = blob(c, 40, 'x');
    const grown = growToMin(tiny, 300);
    const center = centroid(grown);
    expect(Math.min(...grown.map((p) => distanceM(center, p)))).toBeGreaterThan(290);
  });
  it('shrinks two overlapping areas until neither covers the other', () => {
    const a = blob(c, 600, 'a');
    const b = blob([c[0] + 0.004, c[1]], 600, 'b');
    const [sa, sb] = separate([a, b]);
    expect(sa.some((p) => pointInPolygon(p, sb)) || sb.some((p) => pointInPolygon(p, sa))).toBe(false);
  });
  it('smoothing keeps the shape around its centre', () => {
    const s = smooth(blob(c, 500, 'z'));
    expect(pointInPolygon(c, s)).toBe(true);
  });
  it('rejects a model box that is upside down or off the world', () => {
    expect(validBbox([-74.05, 40.68, -73.9, 40.88])).toBe(true);
    expect(validBbox([-73.9, 40.68, -74.05, 40.88])).toBe(false);
    expect(validBbox([0, 0, 200, 10])).toBe(false);
  });
});

describe('opening hours ("still open in two hours?")', () => {
  it('reads weekday ranges, day overrides and "off"', () => {
    const spec = 'Mo-Fr 12:00-15:00,19:00-23:00; Sa 19:00-23:30; Su off';
    expect(isOpenAt(spec, wed(13))).toBe(true);
    expect(isOpenAt(spec, wed(17))).toBe(false); // between lunch and dinner
    expect(isOpenAt(spec, wed(21, 30))).toBe(true);
    expect(isOpenAt(spec, sun(20))).toBe(false);
  });
  it('an overnight bar is open after midnight', () => {
    expect(isOpenAt('Tu-Sa 20:00-03:00', new Date(2026, 11, 3, 1, 30))).toBe(true); // Thu 01:30, from Wed night
    expect(isOpenAt('Tu-Sa 20:00-03:00', new Date(2026, 11, 3, 4, 0))).toBe(false);
  });
  it('24/7 is always open; unreadable specs are unknown, never "closed"', () => {
    expect(isOpenAt('24/7', sun(4))).toBe(true);
    expect(isOpenAt('Mo-Fr 09:00-18:00; PH off', wed(10))).toBeNull();
    expect(isOpenAt(undefined, wed(10))).toBeNull();
    expect(parseOpeningHours('sunrise-sunset')).toBeNull();
  });
  it('reads Mapbox hours (Sunday = 0): a bar closed on Sundays is closed, not "unknown"', () => {
    // Bar APZ, Barcelona, as Mapbox Search returns it: Monday–Saturday 09:00–22:00.
    const p = (d: number, o: string, c: string, cd = d): HoursPeriod => ({ open: { day: d, time: o }, close: { day: cd, time: c } });
    const bar = [1, 2, 3, 4, 5, 6].map((d) => p(d, '0900', '2200'));
    expect(periodsToSpec(bar)).toBe('Mo-Sa 09:00-22:00; Su off');
    expect(isOpenAt(periodsToSpec(bar), wed(21))).toBe(true);
    expect(isOpenAt(periodsToSpec(bar), sun(12))).toBe(false);
    // Hard Rock Cafe: open until 01:00 after midnight; the late slice counts on the next day.
    const late = [0, 1, 2, 3, 4, 5, 6].flatMap((d) => [p(d, '1130', '0000', (d + 1) % 7), p(d, '0000', '0100')]);
    expect(isOpenAt(periodsToSpec(late), new Date(2026, 11, 3, 0, 30))).toBe(true);
    expect(isOpenAt(periodsToSpec(late), new Date(2026, 11, 3, 3, 0))).toBe(false);
  });
  it('evaluates in the place\'s time zone, not the reader\'s', () => {
    const at = new Date(Date.UTC(2026, 11, 2, 12, 0)); // 12:00 UTC
    const tokyo = placeTime(at, 9 * 3600);
    expect(tokyo.getHours()).toBe(21);
  });
});

describe('label layout (dense labels without overlaps)', () => {
  it('spreads a crowded cluster so no label covers another', () => {
    const items: LabelIn[] = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, x: 180 + (i % 4) * 14, y: 300 + Math.floor(i / 4) * 12, w: 90, h: 26 }));
    const out = layoutLabels(items, { width: 390, height: 700 });
    expect(totalOverlap(out, items)).toBe(0);
  });
  it('keeps labels on screen', () => {
    const items: LabelIn[] = [{ id: 'edge', x: 385, y: 4, w: 120, h: 30 }];
    const [o] = layoutLabels(items, { width: 390, height: 700 });
    expect(o.left + 120).toBeLessThanOrEqual(390);
    expect(o.top).toBeGreaterThanOrEqual(0);
  });
  it('a lone label sits beside its icon, without a pointer', () => {
    const [o] = layoutLabels([{ id: 'a', x: 100, y: 100, w: 80, h: 20 }], { width: 390, height: 700 });
    expect(o.left).toBeGreaterThan(100);
    expect(o.leader).toBe(false);
  });
});

describe('the model stream (dots appear while tokens arrive)', () => {
  it('shows an area dot before its line is finished, the shape only when complete', () => {
    const partial = 'For a first visit start in [[Midtown]].\n@@\nAREA|Midtown|40.754|-73.984|900|landmark|Times Sq, Empire|40.76,-73.99;40.75,-73.97;40.745,-73.99\nAREA|SoHo|40.723|-74.00';
    const s = parseMapStream(partial);
    expect(s.answer).toBe('For a first visit start in [[Midtown]].');
    expect(s.areas).toHaveLength(2);
    expect(s.areas[0]).toMatchObject({ name: 'Midtown', complete: true, center: [-73.984, 40.754] });
    expect(s.areas[0].corners).toHaveLength(3);
    expect(s.areas[1]).toMatchObject({ name: 'SoHo', complete: false, corners: [] });
  });
  it('drops records with impossible coordinates instead of drawing them in the sea', () => {
    const s = parseMapStream('x\n@@\nPLACE|Bad|200|10|pin|cafe|n\nPLACE|Good|41.38|2.17|coffee|cafe|n\n');
    expect(s.places.map((p) => p.name)).toEqual(['Good']);
  });
  it('reads notes for grounded nearby places by index', () => {
    const s = parseMapStream('Two good options.\n@@\nNOTE|0|wood-fired pizza\nNOTE|3|terrace\n');
    expect(s.notes).toEqual({ 0: 'wood-fired pizza', 3: 'terrace' });
  });
  it('hides a half-written [[name until it closes', () => {
    expect(answerParts('Go to [[Gràcia]] or [[Bor')).toEqual([{ text: 'Go to ', mark: false }, { text: 'Gràcia', mark: true }, { text: ' or ', mark: false }]);
  });
});

describe('routes (only what Mapbox Directions actually has)', () => {
  it('a mode Mapbox has no route for is not offered, never a made-up straight line', () => {
    expect(routeFrom('cycling', { code: 'NoRoute', routes: [] })).toBeNull();
    expect(routeFrom('walking', { code: 'Ok', routes: [{ duration: 60, distance: 80, geometry: { coordinates: [[2.17, 41.38]] } }] })).toBeNull();
  });
  it('keeps the drawn path, time and distance of the first route', () => {
    const r = routeFrom('walking', { code: 'Ok', routes: [{ duration: 485, distance: 640, geometry: { coordinates: [[2.17, 41.38], [2.18, 41.381]] } }] });
    expect(r).toMatchObject({ mode: 'walking', durationS: 485, distanceM: 640 });
    expect(r?.path).toHaveLength(2);
  });
  it('keeps Mapbox\'s written turns, so car and walking routes can be read like transit ones', () => {
    const r = routeFrom('driving', { code: 'Ok', routes: [{ duration: 300, distance: 2000, geometry: { coordinates: [[2.17, 41.38], [2.18, 41.381]] }, legs: [{ steps: [
      { distance: 120, duration: 30, maneuver: { instruction: 'Dirígete al norte por Carrer de Mallorca', type: 'depart' } },
      { distance: 900, duration: 140, maneuver: { instruction: 'Gira a la derecha en Passeig de Gràcia', type: 'turn', modifier: 'right' } },
      { distance: 0, duration: 0, maneuver: { instruction: 'Has llegado a tu destino', type: 'arrive' } },
    ] }] }] });
    expect(r?.steps?.map((s) => s.instruction)).toEqual(['Dirígete al norte por Carrer de Mallorca', 'Gira a la derecha en Passeig de Gràcia', 'Has llegado a tu destino']);
    expect(r?.steps?.[1]).toMatchObject({ modifier: 'right', distanceM: 900 });
  });
  it('asks Mapbox for the turns in the question\'s language', async () => {
    const f = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', f);
    await fetchRoute('walking', [2.17, 41.38], [2.18, 41.4], undefined, 'es');
    expect(f.mock.calls[0][0]).toContain('steps=true&language=es');
    vi.unstubAllGlobals();
  });
  it('reads durations the way a person says them', () => {
    expect(formatDuration(485)).toBe('8 min');
    expect(formatDuration(3900)).toBe('1 h 05 min');
  });
});

describe('"how do I get there" shows the route people would take first', () => {
  const r = (mode: Route['mode'], min: number): Route => ({ mode, durationS: min * 60, distanceM: 0, path: [] });
  it('walks when the walk is short — nobody drives 10 minutes away', () => {
    expect(likelyRoute([r('driving', 4), r('walking', 12), r('cycling', 5)])?.mode).toBe('walking');
  });
  it('drives when the walk is long', () => {
    expect(likelyRoute([r('driving', 15), r('walking', 70)])?.mode).toBe('driving');
  });
  it('shows whatever exists when neither walking nor driving was found, and nothing when no route', () => {
    expect(likelyRoute([r('cycling', 30)])?.mode).toBe('cycling');
    expect(likelyRoute([])).toBeNull();
  });
});

describe('routes survive a Mapbox outage (OSRM fallback)', () => {
  const ok = { code: 'Ok', routes: [{ duration: 600, distance: 800, geometry: { coordinates: [[2.17, 41.38], [2.18, 41.40]] } }] };
  const reply = (status: number, body: unknown = {}) => Promise.resolve(new Response(JSON.stringify(body), { status }));
  it('asks OSRM when Mapbox is down or blocked, so the route still shows', async () => {
    const f = vi.fn().mockReturnValueOnce(reply(503)).mockReturnValueOnce(reply(200, ok));
    vi.stubGlobal('fetch', f);
    const r = await fetchRoute('walking', [2.17, 41.38], [2.18, 41.4]);
    expect(f.mock.calls[1][0]).toContain('routing.openstreetmap.de/routed-foot/');
    expect(r?.durationS).toBe(600);
    vi.unstubAllGlobals();
  });
  it('does not ask OSRM when Mapbox says there is no route (422) — that mode just isn\'t offered', async () => {
    const f = vi.fn().mockReturnValueOnce(reply(422));
    vi.stubGlobal('fetch', f);
    expect(await fetchRoute('walking', [2.17, 41.38], [-74, 40.7])).toBeNull();
    expect(f).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
