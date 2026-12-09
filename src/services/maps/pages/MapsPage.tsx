// AI map page (/maps-results?q=…): Home's Maps mode, or Auto when Decisions sees a place
// question. A map drawn for the question: the camera flies to the place, a search ring
// wanders while the model works, areas appear as dots that swell into soft hand-drawn shapes,
// labels lay themselves out with pointers, and tapping an area zooms into a detailed view of
// real places. "Near me" questions use Mapbox places (OpenStreetMap as backup) with opening hours, distance and
// the weather at the hour asked. The conversation continues on the same map. Map controls
// (my location, 2D/3D, compass) and routes use only what Mapbox serves.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import mapboxgl, { type GeoJSONSource, type Map as MLMap } from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import '../../../styles/maps.css';
import {
  ArrowLeft, ArrowUp, Armchair, Beer, BedDouble, Binoculars, Building2, Castle, Church, Clock, Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow,
  Bike, Car, Coffee, Footprints, Globe, GraduationCap, House, Landmark, MapPin, Moon, Music, Navigation, PartyPopper, Palette, Phone, Ship, ShoppingBag, Star,
  MapIcon, Satellite, Store, Sun, TrainFront, TreePalm, Trees, Users, Utensils, Waves, Wine, X, type LucideIcon,
} from 'lucide-react';
import { useTranslation } from '../../../hooks/useTranslation.ts';
import { useLanguage } from '../../../contexts/LanguageContext.tsx';
import { useTheme } from '../../../components/theme/ThemeContext';
import { appSettings } from '../../../config/appSettings';
import { streamLLMText } from '../../search/providers/llmProvider.ts';
import { ARCGIS_KEY, MAPBOX_TOKEN, MAP_STYLE_URL, areaColor, basemapConfig, setSatellite, setStreetLabels } from '../mapStyle';
import { MODE_ORDER, TRAVEL_MODES, fetchRoute, formatDuration, likelyRoute, type Route, type TravelMode } from '../directions';
import { transitRoute } from '../cities';
import TransitSteps, { TurnSteps } from './TransitSteps';
import { runMapTurn, type MapPlace, type MapTurn } from '../mapsAgent';
import { answerParts } from '../mapStream';
import { layoutLabels, leaderPath, type LabelIn } from '../labels';
import { blob, bboxOf, bboxSizeM, centroid, formatDistance, growToMin, scale, separate, smooth, walkMinutes, type BBox, type LngLat } from '../geometry';
import type { Weather } from '../geoData';

const ICONS: Record<string, LucideIcon> = {
  food: Utensils, coffee: Coffee, bar: Beer, wine: Wine, museum: Landmark, landmark: Building2, park: Trees, beach: TreePalm, shopping: ShoppingBag,
  nightlife: PartyPopper, hotel: BedDouble, music: Music, art: Palette, view: Binoculars, hiking: Footprints, family: Users, market: Store,
  church: Church, castle: Castle, island: TreePalm, surf: Waves, train: TrainFront, ferry: Ship, home: House, school: GraduationCap, star: Star,
};
const iconFor = (name: string) => ICONS[name] ?? MapPin;
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const WEATHER_ICONS: Record<Weather['kind'], LucideIcon> = { clear: Sun, cloudy: Cloud, fog: CloudFog, rain: CloudRain, snow: CloudSnow, storm: CloudLightning };

const GROW_MS = 750;
const easeOutBack = (t: number) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);

type Feature = GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.LineString, Record<string, unknown>>;
const fc = (features: Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });
const ring = (pts: LngLat[]) => [...pts, pts[0]];

/** Clean area outlines: as drawn → grown to tap size → separated → smoothed. */
function cleanShapes(areas: MapTurn['areas'], box: BBox | null): Map<string, LngLat[]> {
  const done = areas.filter((a) => a.complete);
  // Big enough to read and tap at the framed zoom: scaled to how far apart the areas are.
  const spread = done.length > 1 ? bboxSizeM(bboxOf(done.map((a) => a.center))) : box ? bboxSizeM(box) * 0.5 : 2000;
  const minR = Math.max(spread * 0.075, 120);
  const raw = done.map((a) => growToMin(a.corners.length >= 4 ? a.corners : blob(a.center, a.radiusM, a.name), minR));
  const sep = separate(raw);
  return new Map(done.map((a, i) => [a.name, smooth(sep[i], 3)]));
}

/** "terra:light"-style key of the theme on screen; the map restyles when it changes. */
function useThemeKey() {
  const { theme } = useTheme();
  const read = () => `${document.documentElement.getAttribute('data-accent')}:${document.documentElement.getAttribute('data-theme')}`;
  const [key, setKey] = useState(read);
  useEffect(() => {
    const update = () => setKey(read());
    update();
    const mo = new MutationObserver(update);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] });
    return () => mo.disconnect();
  }, [theme]);
  return key;
}

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent);
const APPLE_FLAG: Record<TravelMode, string> = { driving: 'd', walking: 'w', transit: 'r', cycling: '' };
const directionsUrl = (at: LngLat, mode: TravelMode = 'walking') => isIOS()
  ? `https://maps.apple.com/?daddr=${at[1]},${at[0]}${APPLE_FLAG[mode] ? `&dirflg=${APPLE_FLAG[mode]}` : ''}`
  : `https://www.google.com/maps/dir/?api=1&destination=${at[1]},${at[0]}&travelmode=${mode === 'cycling' ? 'bicycling' : mode}`;

const MODE_ICONS: Record<TravelMode, LucideIcon> = { driving: Car, walking: Footprints, transit: TrainFront, cycling: Bike };
const MODE_LABELS: Record<TravelMode, string> = { driving: 'mapsDrive', walking: 'mapsWalking', transit: 'mapsTransit', cycling: 'mapsBike' };
const byMode = (a: Route, b: Route) => MODE_ORDER.indexOf(a.mode) - MODE_ORDER.indexOf(b.mode);
const ROUTE = { line: '#3C78B8', casing: '#FFFFFF' }; // DESIGN.md → Map: blue ink on a white casing

/** A fresh, precise fix for the location button and routes (geoData's is cached and coarse), or null. */
const devicePosition = () => new Promise<LngLat | null>((resolve) => {
  if (!navigator.geolocation) return resolve(null);
  navigator.geolocation.getCurrentPosition((p) => resolve([p.coords.longitude, p.coords.latitude]), () => resolve(null), { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
});

export default function MapsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { answerLanguage } = useLanguage();
  const themeKey = useThemeKey();
  const query = useMemo(() => new URLSearchParams(location.search).get('q')?.trim() ?? '', [location.search]);
  // The question's language (answers follow it whatever the interface language is).
  const language = `${new Intl.DisplayNames(['en'], { type: 'language' }).of(answerLanguage) ?? answerLanguage} (${answerLanguage})`;

  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [myAt, setMyAt] = useState<LngLat | null>(null);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState('');
  const [route, setRoute] = useState<Route | null>(null);
  const [satellite, setSatelliteOn] = useState(false);
  const [, setTick] = useState(0);
  const [turns, setTurns] = useState<MapTurn[]>([]);
  const [detail, setDetail] = useState<MapTurn | null>(null);
  const [sheet, setSheet] = useState<{ place: MapPlace; area: string } | null>(null);
  const [input, setInput] = useState('');
  const chatRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const growth = useRef(new Map<string, number>());

  const turn = turns[turns.length - 1] ?? null;
  const view = detail ?? turn;
  const busy = !!view && view.phase !== 'done' && view.phase !== 'error';
  const dark = themeKey.endsWith(':dark');
  const streets = !!detail || turn?.view === 'nearby';
  const cfg = useRef({ dark, streets });
  cfg.current = { dark, streets };

  // ── Map ──────────────────────────────────────────────────────────────────────────────
  // Built once; the theme changes its light in place, so the camera stays where it is.
  useEffect(() => {
    if (!mapEl.current) return;
    mapboxgl.accessToken = MAPBOX_TOKEN;
    const c = cfg.current;
    const map = new mapboxgl.Map({
      container: mapEl.current, style: MAP_STYLE_URL, config: { basemap: basemapConfig(c.dark, c.streets) },
      center: [0, 25], zoom: 1.3, projection: 'mercator', attributionControl: false, fadeDuration: 150,
    });
    map.addControl(new mapboxgl.AttributionControl({ compact: true }));
    // Our sources and layers, in Standard's top slot (over 3D buildings).
    map.on('style.load', () => {
      map.addSource('areas', { type: 'geojson', data: fc([]) });
      map.addSource('lines', { type: 'geojson', data: fc([]) });
      map.addSource('route', { type: 'geojson', data: fc([]) });
      map.addLayer({ id: 'areas-fill', type: 'fill', slot: 'top', source: 'areas', paint: { 'fill-color': ['get', 'fill'], 'fill-opacity': ['get', 'opacity'] } });
      map.addLayer({ id: 'areas-outline', type: 'line', slot: 'top', source: 'areas', paint: { 'line-color': ['get', 'ink'], 'line-width': 1.2, 'line-opacity': ['get', 'outline'], 'line-dasharray': [2, 2] } });
      map.addLayer({ id: 'lines', type: 'line', slot: 'top', source: 'lines', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'fill'], 'line-width': 7, 'line-opacity': 0.85 } });
      map.addLayer({ id: 'route-casing', type: 'line', slot: 'top', source: 'route', filter: ['!', ['get', 'walk']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ROUTE.casing, 'line-width': 9 } });
      map.addLayer({ id: 'route', type: 'line', slot: 'top', source: 'route', filter: ['!', ['get', 'walk']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 5 } });
      // Transit trips: the walks between stops dotted, each ride in its line's colour.
      map.addLayer({ id: 'route-walk', type: 'line', slot: 'top', source: 'route', filter: ['get', 'walk'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ROUTE.line, 'line-width': 4, 'line-dasharray': [0.1, 1.8] } });
      mapRef.current = map;
      setMapReady(true);
    });
    const redraw = () => setTick((n) => n + 1);
    map.on('move', redraw);
    map.on('resize', redraw);
    // While the camera moves, the labels follow it at once (no easing, maps.css), pinned to their places.
    const page = mapEl.current.parentElement;
    map.on('movestart', () => page?.setAttribute('data-moving', ''));
    map.on('moveend', () => page?.removeAttribute('data-moving'));
    return () => { map.remove(); mapRef.current = null; setMapReady(false); };
  }, []);

  // Theme: day or night light.
  useEffect(() => {
    const map = mapRef.current;
    if (map && mapReady) map.setConfigProperty('basemap', 'lightPreset', dark ? 'night' : 'day');
  }, [dark, mapReady]);

  const chatHeight = () => chatRef.current?.getBoundingClientRect().height ?? 200;
  // Mapbox's logo and attribution sit just above the chat, wherever its height goes.
  useEffect(() => {
    const el = chatRef.current;
    if (!el?.parentElement) return;
    const page = el.parentElement;
    const ro = new ResizeObserver(() => page.style.setProperty('--maps-chat-h', `${el.getBoundingClientRect().height}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const padding = useCallback(() => ({ top: 80, bottom: Math.min(chatHeight() + 24, window.innerHeight * 0.6), left: 36, right: 36 }), []);

  // Camera: fly to each new box ("fly there to show the user where you're searching").
  const fitted = useRef('');
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !view?.bbox) return;
    const key = `${view.title}|${view.bbox.join(',')}`;
    if (fitted.current === key) return;
    fitted.current = key;
    const [w, s, e, n] = view.bbox;
    map.fitBounds([[w, s], [e, n]], { padding: padding(), pitch: map.getPitch(), bearing: map.getBearing(), duration: 1800, maxZoom: view.view === 'nearby' ? 16 : 15.5, essential: true });
  }, [view?.bbox, view?.title, view?.view, mapReady, padding]);

  const shapes = useMemo(() => (turn ? cleanShapes(turn.areas, turn.bbox) : new Map<string, LngLat[]>()), [turn]);

  // Reframe: once the areas are drawn, glide to fit them (nothing lost at the edges).
  const reframed = useRef('');
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !turn || detail || turn.phase !== 'done' || turn.view !== 'areas' || !shapes.size) return;
    const key = `${turn.query}|${shapes.size}`;
    if (reframed.current === key) return;
    reframed.current = key;
    const b = bboxOf([...shapes.values()].flat());
    map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: padding(), pitch: map.getPitch(), bearing: map.getBearing(), duration: 1200, maxZoom: 14 });
  }, [turn, shapes, detail, mapReady, padding]);

  // Street names only in the detailed views.
  useEffect(() => {
    const map = mapRef.current;
    if (map && mapReady) setStreetLabels(map, streets);
  }, [streets, mapReady]);

  // ── Areas: dots swell into shapes ─────────────────────────────────────────────────────

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !turn) return;
    let raf = 0;
    const draw = () => {
      const now = performance.now();
      let animating = false;
      const features: Feature[] = [];
      turn.areas.forEach((a) => {
        const shape = shapes.get(a.name);
        if (!shape) return;
        if (!growth.current.has(a.name)) growth.current.set(a.name, now);
        const k = Math.min(1, (now - growth.current.get(a.name)!) / GROW_MS);
        if (k < 1) animating = true;
        const c = centroid(shape);
        const focused = detail?.parentArea === a.name;
        const col = areaColor(a.color);
        features.push({
          type: 'Feature', properties: { name: a.name, fill: col.fill, ink: col.ink, opacity: detail ? (focused ? 0.28 : 0.12) : 0.55, outline: focused ? 0.9 : 0 },
          geometry: { type: 'Polygon', coordinates: [ring(scale(shape, c, 0.15 + 0.85 * easeOutBack(k)))] },
        });
      });
      (map.getSource('areas') as GeoJSONSource | undefined)?.setData(fc(features));
      if (animating) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [turn, shapes, mapReady, detail]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const lines = (detail?.lines ?? []).map((l, i): Feature => ({ type: 'Feature', properties: { fill: areaColor(3 + i * 2).fill }, geometry: { type: 'LineString', coordinates: l.path } }));
    (map.getSource('lines') as GeoJSONSource | undefined)?.setData(fc(lines));
  }, [detail?.lines, mapReady]);

  // ── Controls: my location, 2D / 3D, compass, routes ──────────────────────────────────
  const say = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 3500);
  }, []);

  /** Ask the device where we are; remembered for the dot and for routes. */
  const findMe = useCallback(async () => {
    setLocating(true);
    const at = await devicePosition();
    setLocating(false);
    if (at) setMyAt(at);
    else say(t('mapsLocationDenied'));
    return at;
  }, [say, t]);

  const locate = async () => {
    const at = await findMe();
    const map = mapRef.current;
    if (at && map) map.flyTo({ center: at, zoom: Math.max(map.getZoom(), 15.5), duration: 1400, padding: padding(), essential: true });
  };

  const toggle3d = () => {
    const map = mapRef.current;
    if (map) map.easeTo({ pitch: map.getPitch() > 5 ? 0 : 60, duration: 700 });
  };

  const north = () => mapRef.current?.easeTo({ bearing: 0, duration: 600 });

  useEffect(() => {
    const map = mapRef.current;
    if (map && mapReady) setSatellite(map, satellite);
  }, [satellite, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const segs = route ? route.legs ?? [{ walk: false, color: null, path: route.path }] : [];
    const f: Feature[] = segs.map((l) => ({ type: 'Feature', properties: { walk: l.walk, color: l.color ?? ROUTE.line }, geometry: { type: 'LineString', coordinates: l.path } }));
    (map.getSource('route') as GeoJSONSource | undefined)?.setData(fc(f));
  }, [route, mapReady]);

  const showRoute = useCallback((r: Route | null) => {
    setRoute(r);
    const map = mapRef.current;
    if (!r || !map) return;
    const b = bboxOf(r.path);
    // The place card covers the lower half: frame the route above it.
    map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: { top: 90, left: 40, right: 64, bottom: window.innerHeight * 0.5 }, pitch: map.getPitch(), bearing: map.getBearing(), duration: 1000, maxZoom: 17 });
  }, []);

  useEffect(() => { if (!sheet) setRoute(null); }, [sheet]);

  // ── Turns ─────────────────────────────────────────────────────────────────────────────
  const ask = useCallback((q: string) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setDetail(null);
    setSheet(null);
    growth.current.clear();
    const prev = turns[turns.length - 1];
    const index = turns.length;
    setTurns((ts) => [...ts, { query: q, phase: 'framing', view: 'areas', title: '', place: '', bbox: null, answer: '', areas: [], places: [], lines: [], weather: null, me: null, targetTime: '', localTime: '', error: '' }]);
    void runMapTurn(q, {
      ctx: { language, previous: prev?.title ? { title: prev.title, place: prev.place } : undefined },
      signal: ctrl.signal,
      onUpdate: (tn) => setTurns((ts) => ts.map((x, i) => (i === index ? tn : x))),
    });
  }, [turns, language]);

  const started = useRef('');
  useEffect(() => {
    if (!query || started.current === query) return;
    started.current = query;
    setTurns([]);
    // ask() reads turns from its closure: start from an empty conversation.
    const ctrl = new AbortController();
    abortRef.current?.abort();
    abortRef.current = ctrl;
    growth.current.clear();
    setTurns([{ query, phase: 'framing', view: 'areas', title: '', place: '', bbox: null, answer: '', areas: [], places: [], lines: [], weather: null, me: null, targetTime: '', localTime: '', error: '' }]);
    void runMapTurn(query, { ctx: { language }, signal: ctrl.signal, onUpdate: (tn) => setTurns([tn]) });
  }, [query, language]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const openArea = useCallback((name: string) => {
    if (!turn || turn.view !== 'areas') return;
    const shape = shapes.get(name);
    if (!shape) return;
    const b = bboxOf(shape);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setSheet(null);
    setDetail({ ...turn, query: turn.query, phase: 'searching', view: 'places', title: name.toUpperCase(), bbox: b, answer: '', areas: [], places: [], lines: [], parentArea: name });
    void runMapTurn(turn.query, { ctx: { language }, zoom: { area: name, box: b, parent: turn }, signal: ctrl.signal, onUpdate: setDetail });
  }, [turn, shapes, language]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const onClick = (e: mapboxgl.MapMouseEvent) => {
      const name = e.features?.[0]?.properties?.name;
      if (typeof name === 'string' && !detail) openArea(name);
    };
    map.on('click', 'areas-fill', onClick);
    return () => { map.off('click', 'areas-fill', onClick); };
  }, [mapReady, openArea, detail]);

  const backToAreas = () => {
    abortRef.current?.abort();
    setDetail(null);
    setSheet(null);
    fitted.current = '';
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q) return;
    setInput('');
    ask(q);
  };

  const focusName = (name: string) => {
    const map = mapRef.current;
    if (!map || !view) return;
    const key = name.toLowerCase();
    const place = view.places.find((p) => p.name.toLowerCase() === key);
    if (place) {
      map.flyTo({ center: place.at, zoom: Math.max(map.getZoom(), 15), duration: 900, padding: padding() });
      setSheet({ place, area: view.parentArea ?? view.title });
      return;
    }
    if (turn && turn.view === 'areas' && !detail && shapes.has(name)) openArea(name);
  };

  // ── Overlay: icons, labels, pointers ─────────────────────────────────────────────────
  const map = mapRef.current;
  const vw = mapEl.current?.clientWidth ?? 390;
  const vh = mapEl.current?.clientHeight ?? 800;
  const overlay = useMemo(() => {
    if (!map || !view) return null;
    const project = (p: LngLat) => map.project(p as [number, number]);
    type Item = LabelIn & { name: string; note: string; color: number; icon: string; place?: MapPlace; area?: string; dot?: boolean };
    const items: Item[] = [];
    if (!detail && view.view === 'areas') {
      view.areas.forEach((a) => {
        const shape = shapes.get(a.name);
        const pt = project(shape ? centroid(shape) : a.center);
        const note = short(a.note, 34);
        const nm = short(a.name, 26);
        items.push({ id: `a:${a.name}`, x: pt.x, y: pt.y, w: Math.max(nm.length * 6.4, note.length * 5.2) + 6, h: note ? 26 : 13, name: nm, note, color: a.color, icon: a.icon, area: a.name, dot: !a.complete, priority: 10 - a.color });
      });
    } else {
      view.places.forEach((p) => {
        const pt = project(p.at);
        const nm = short(p.name, 26);
        items.push({ id: `p:${p.id}`, x: pt.x, y: pt.y, w: nm.length * 6.3 + 6, h: 13, name: nm, note: '', color: p.color, icon: p.icon, place: p, priority: 10 - p.color });
      });
    }
    const visible = items.filter((i) => i.x > -40 && i.y > -40 && i.x < vw + 40 && i.y < vh + 40);
    const laid = layoutLabels(visible.filter((i) => !i.dot), { width: vw, height: vh });
    return { items: visible, laid, project };
    // Pitch and bearing too: tilting to 3D or turning the map moves every point on screen, and
    // the icons and labels must stay pinned to their places.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-projected on every map move (tick)
  }, [map, view, detail, shapes, vw, vh, map?.getZoom(), map?.getCenter().lng, map?.getCenter().lat, map?.getPitch(), map?.getBearing()]);

  const meAt = myAt ?? (view?.me?.precise && view.me.at ? view.me.at : null);
  // "How do I get there": the destination's card opens by itself, routed from the turn's start.
  const routeTurn = turn?.view === 'route' && turn.phase === 'done' && turn.places[0] ? turn : null;
  const openedRoute = useRef<MapTurn | null>(null);
  useEffect(() => {
    if (!routeTurn || openedRoute.current === routeTurn) return;
    openedRoute.current = routeTurn;
    setSheet({ place: routeTurn.places[0], area: '' });
  }, [routeTurn]);
  const me = meAt && map ? map.project(meAt as [number, number]) : null;
  const bearing = map?.getBearing() ?? 0;
  const pitched = (map?.getPitch() ?? 0) > 5;

  // ── Render ────────────────────────────────────────────────────────────────────────────
  const W = view?.weather;
  const WeatherIcon = W ? (W.kind === 'clear' && !W.isDay ? Moon : WEATHER_ICONS[W.kind]) : null;
  const colorOf = (name: string): string | undefined => {
    const k = name.toLowerCase();
    const a = view?.areas.find((x) => x.name.toLowerCase() === k);
    if (a) return areaColor(a.color).ink;
    const p = view?.places.find((x) => x.name.toLowerCase() === k);
    return p ? areaColor(p.color).ink : undefined;
  };

  return (
    <div className="maps-page">
      <div ref={mapEl} className="maps-canvas" />

      {/* Overlay */}
      {overlay && (
        <div className="absolute inset-0 pointer-events-none">
          <svg className="maps-leaders absolute inset-0 w-full h-full">
            {overlay.laid.map((o) => {
              const it = overlay.items.find((i) => i.id === o.id)!;
              return o.leader ? <path key={o.id} d={leaderPath(o, it)} /> : null;
            })}
          </svg>
          {overlay.items.map((it) => {
            const col = areaColor(it.color);
            if (it.dot) return <div key={it.id} className="maps-dot" style={{ left: it.x, top: it.y, background: col.fill }} />;
            const Icon = iconFor(it.icon);
            const open = () => (it.place ? setSheet({ place: it.place, area: view?.parentArea ?? view?.title ?? '' }) : it.area && openArea(it.area));
            return (
              <button key={it.id} type="button" aria-label={it.name} onClick={open} className="maps-icon pointer-events-auto" style={{ left: it.x, top: it.y, background: col.fill, color: col.ink }}>
                <Icon size={14} strokeWidth={2.2} />
              </button>
            );
          })}
          {overlay.laid.map((o) => {
            const it = overlay.items.find((i) => i.id === o.id)!;
            const open = () => (it.place ? setSheet({ place: it.place, area: view?.parentArea ?? view?.title ?? '' }) : it.area && openArea(it.area));
            return (
              <div key={o.id} className="maps-label pointer-events-auto" style={{ left: o.left, top: o.top }} onClick={open}>
                <b>{it.name}</b>{it.note && <><br /><i>{it.note}</i></>}
              </div>
            );
          })}
        </div>
      )}
      {me && <div className="maps-me" style={{ left: me.x, top: me.y }} />}

      {/* Searching */}
      {view && busy && !view.areas.length && !view.places.length && <div className="maps-search-ring" />}

      {/* Top: back, title, weather */}
      <div className="absolute top-0 inset-x-0 px-3 pt-[max(env(safe-area-inset-top),12px)] flex items-start justify-between gap-2 pointer-events-none">
        <button type="button" aria-label={t('mapsBack') || 'Back'} onClick={() => (detail ? backToAreas() : navigate(-1))} className="maps-chip pointer-events-auto h-9 w-9 rounded-full flex items-center justify-center">
          <ArrowLeft size={17} />
        </button>
        <div className="maps-title pt-2 text-center truncate">{view?.title}</div>
        {W && WeatherIcon ? (
          <div className="maps-chip pointer-events-auto rounded-full px-3 h-9 flex items-center gap-1.5 text-xs">
            <WeatherIcon size={14} /> {Math.round(W.tempC)}°
            {view?.localTime && <span className="text-[var(--ui-text-muted)]">· {view.localTime}</span>}
            {view?.targetTime && W.later && <span className="text-[var(--ui-text-muted)]">→ {view.targetTime} {Math.round(W.later.tempC)}°</span>}
          </div>
        ) : <div className="w-9" />}
      </div>

      {/* Map controls: my location, 2D/3D, compass (only when the map is turned). */}
      <div className="absolute right-3 top-[calc(max(env(safe-area-inset-top),12px)+48px)] flex flex-col items-end gap-2">
        <button type="button" aria-label={t('mapsMyLocation')} onClick={locate} className="maps-chip maps-ctrl rounded-[var(--radius-lg)]">
          <Navigation size={16} className={locating ? 'animate-pulse' : ''} fill={myAt ? 'currentColor' : 'none'} />
        </button>
        {ARCGIS_KEY && (
          <button type="button" onClick={() => setSatelliteOn((v) => !v)} aria-pressed={satellite} aria-label={t(satellite ? 'mapsMap' : 'mapsSatellite')} className="maps-chip maps-ctrl rounded-[var(--radius-lg)]">
            {satellite ? <MapIcon size={16} /> : <Satellite size={16} />}
          </button>
        )}
        <button type="button" onClick={toggle3d} aria-label={pitched ? '2D' : '3D'} className="maps-chip maps-ctrl rounded-[var(--radius-lg)] text-[13px] font-semibold">{pitched ? '2D' : '3D'}</button>
        {Math.abs(bearing) > 1 && (
          <button type="button" onClick={north} aria-label={t('mapsNorth')} className="maps-chip maps-ctrl maps-compass rounded-full">
            <span style={{ transform: `rotate(${-bearing}deg)` }}><i />N</span>
          </button>
        )}
      </div>
      {notice && <div className="maps-chip absolute left-1/2 -translate-x-1/2 top-[calc(max(env(safe-area-inset-top),12px)+48px)] rounded-full px-3 py-1.5 text-xs max-w-[70vw] text-center">{notice}</div>}

      {/* Chat */}
      <div ref={chatRef} className="absolute inset-x-0 bottom-0 px-3 pb-[max(env(safe-area-inset-bottom),12px)] pointer-events-none">
        <div className="mx-auto max-w-xl flex flex-col gap-2 max-h-[34vh] overflow-y-auto pointer-events-auto pt-2">
          {turns.map((tn, i) => (
            <div key={i} className="flex flex-col gap-2">
              <div className="maps-bubble-user self-end max-w-[85%] rounded-[var(--radius-xl)] px-3.5 py-2 text-[15px]">{tn.query}</div>
              {(i === turns.length - 1 && detail ? detail : tn).answer ? (
                <div className="maps-bubble-answer self-start max-w-[92%] rounded-[var(--radius-xl)] px-3.5 py-2.5 text-[15px] leading-relaxed whitespace-pre-line">
                  {answerParts((i === turns.length - 1 && detail ? detail : tn).answer).map((p, k) => p.mark
                    ? <span key={k} className="maps-mark" style={{ textDecorationColor: colorOf(p.text) ?? 'var(--accent-primary)' }} onClick={() => focusName(p.text)}>{p.text}</span>
                    : <span key={k}>{p.text}</span>)}
                </div>
              ) : null}
              {i === turns.length - 1 && view?.phase === 'error' && (
                <div className="maps-bubble-answer self-start rounded-[var(--radius-xl)] px-3.5 py-2.5 text-[15px]">
                  {view.error === 'location' ? t('mapsNoLocation') : view.error === 'nothing' ? t('mapsNothing') : view.error === 'place' ? t('mapsNoPlace') : t('mapsError')}
                </div>
              )}
            </div>
          ))}
          {busy && !view?.answer && (
            <div className="maps-bubble-answer self-start rounded-[var(--radius-xl)] px-3.5 py-2.5 text-[15px]">
              {view?.phase === 'framing' ? <span className="maps-typing" aria-label="…"><span /><span /><span /></span> : <span className="maps-shimmer">{t('mapsFinding')}</span>}
            </div>
          )}
        </div>
        <form onSubmit={submit} className="mx-auto max-w-xl mt-2 flex items-center gap-2 pointer-events-auto">
          {detail && (
            <button type="button" onClick={backToAreas} aria-label={t('mapsBack') || 'Back'} className="maps-chip h-11 w-11 shrink-0 rounded-full flex items-center justify-center"><ArrowLeft size={17} /></button>
          )}
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t('mapsAsk') || 'Ask anything'}
            className="maps-chip flex-1 h-11 rounded-full px-4 text-base outline-none placeholder:text-[var(--ui-text-muted)]"
            enterKeyHint="send"
          />
          <button type="submit" aria-label={t('mapsAsk') || 'Ask'} disabled={!input.trim()} className="h-11 w-11 shrink-0 rounded-full flex items-center justify-center bg-[var(--accent-primary)] text-[var(--ui-text-on-accent)] disabled:opacity-40">
            <ArrowUp size={18} />
          </button>
        </form>
      </div>

      {sheet && <PlaceSheet place={sheet.place} area={sheet.area} query={view?.query ?? ''} placeName={view?.place ?? ''} language={language} targetTime={view?.targetTime ?? ''}
        from={routeTurn?.origin ?? meAt} findMe={findMe} route={route} onRoute={showRoute} autoRoute={!!routeTurn} onClose={() => setSheet(null)} />}
    </div>
  );
}

function PlaceSheet({ place, area, query, placeName, language, targetTime, from, findMe, route, onRoute, autoRoute = false, onClose }: {
  place: MapPlace; area: string; query: string; placeName: string; language: string; targetTime: string;
  from: LngLat | null; findMe: () => Promise<LngLat | null>; route: Route | null; onRoute: (r: Route | null) => void;
  /** A "how do I get there" question: draw the likeliest route at once. */
  autoRoute?: boolean; onClose: () => void;
}) {
  const { t } = useTranslation();
  const { answerLanguage } = useLanguage(); // the written turns come in the question's language
  const [more, setMore] = useState('');
  const [writing, setWriting] = useState(true);
  const col = areaColor(place.color);
  const Icon = iconFor(place.icon);

  useEffect(() => {
    let alive = true;
    setMore('');
    setWriting(true);
    const prompt = `Write in ${language}. 2 or 3 short sentences about "${place.name}" (${place.kind}${place.address ? `, ${place.address}` : ''}) in ${area || placeName}, for someone who asked: "${query}". Concrete and useful: what it is, what it is known for, a tip. If you don't know this exact place, say what to expect from it in general terms, without inventing facts. No markdown.`;
    streamLLMText(prompt, 260, (c) => { if (alive) setMore((m) => m + c); }, 30000, appSettings.models.luna, 'minimal')
      .catch(() => {})
      .finally(() => { if (alive) setWriting(false); });
    return () => { alive = false; };
  }, [place.name, place.kind, place.address, area, placeName, query, language]);

  // Routes from where you are: the modes Mapbox finds a route for, plus the city's public
  // transport where we have it (cities/). Mapbox's show at once; transit joins when it answers.
  const [routes, setRoutes] = useState<Route[] | null>(null);
  const [routing, setRouting] = useState(false);
  const routeTo = useCallback(async (origin: LngLat, signal?: AbortSignal) => {
    setRouting(true);
    const transit = transitRoute(origin, place.at, signal);
    const found = await Promise.all(TRAVEL_MODES.map((m) => fetchRoute(m, origin, place.at, signal, answerLanguage)));
    if (signal?.aborted) return;
    const ok = found.filter((r): r is Route => r !== null);
    setRoutes(ok);
    setRouting(false);
    if (autoRoute) onRoute(likelyRoute(ok));
    const tr = await transit;
    if (tr && !signal?.aborted) setRoutes((rs) => [...(rs ?? []), tr].sort(byMode));
  }, [place.at, autoRoute, onRoute, answerLanguage]);
  const fromKey = from ? from.join(',') : '';
  useEffect(() => {
    setRoutes(null);
    onRoute(null);
    if (!from) return;
    const ctrl = new AbortController();
    void routeTo(from, ctrl.signal);
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per place and origin
  }, [place.id, fromKey]);
  const askRoute = async () => {
    const at = from ?? await findMe();
    if (at && !from) void routeTo(at);
  };

  const status = place.open === true ? (targetTime ? t('mapsOpenAt').replace('{time}', targetTime) : t('mapsOpenNow'))
    : place.open === false ? (targetTime ? t('mapsClosedAt').replace('{time}', targetTime) : t('mapsClosedNow'))
    : place.hours !== undefined ? t('mapsHoursUnknown') : '';
  const walk = place.distanceM !== undefined ? walkMinutes(place.distanceM) : null;

  // Drag the handle (or tap it) to raise the card over the map (read the steps) or lower it (see the
  // map), as in Apple / Google Maps. A route with written steps raises it once.
  const [raised, setRaised] = useState(false);
  const dragY = useRef<number | null>(null);
  const hasSteps = !!route?.legs?.length;
  useEffect(() => { if (hasSteps) setRaised(true); }, [hasSteps]);

  return (
    <div data-raised={raised ? '' : undefined} className="maps-sheet absolute inset-x-0 bottom-0 z-10 rounded-t-[var(--radius-2xl,22px)] overflow-y-auto">
      <div className="mx-auto max-w-xl">
        <div className="sticky top-0 z-[1] px-4 pt-1 pb-3 bg-[var(--ui-bg-primary)]">
          <button type="button" aria-label={raised ? t('mapsShowMap') : t('mapsShowSteps')} aria-expanded={raised}
            className="maps-handle block w-full pt-2 pb-2 touch-none"
            onPointerDown={(e) => { dragY.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }}
            onPointerUp={(e) => {
              const dy = dragY.current === null ? 0 : e.clientY - dragY.current;
              dragY.current = null;
              setRaised(Math.abs(dy) < 8 ? !raised : dy < 0);
            }}>
            <span className="mx-auto block h-1 w-9 rounded-full bg-[var(--ui-border-default)]" />
          </button>
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 shrink-0 rounded-full flex items-center justify-center" style={{ background: col.fill, color: col.ink }}><Icon size={18} /></div>
            <div className="flex-1 min-w-0">
              <div className="maps-title !text-[15px] !text-[var(--ui-text-primary)] !tracking-[0.06em] truncate">{place.name}</div>
              <div className="text-xs text-[var(--ui-text-muted)] capitalize">{[place.kind, area].filter(Boolean).join(' · ')}</div>
            </div>
            <button type="button" aria-label="Close" onClick={onClose} className="h-8 w-8 rounded-full flex items-center justify-center maps-chip"><X size={15} /></button>
          </div>
        </div>
        <div className="px-4 py-3 flex flex-col gap-3 text-[15px]">
          {place.note && <p className="text-[var(--ui-text-primary)]">{place.note}</p>}
          <p className="text-[var(--ui-text-secondary)] leading-relaxed">
            {more || (writing ? <span className="maps-shimmer text-sm">{t('mapsWriting')}</span> : null)}
          </p>
          <div className="flex flex-wrap gap-2 text-xs">
            {status && <span className="maps-chip rounded-full px-2.5 py-1 flex items-center gap-1"><Clock size={12} />{status}</span>}
            {place.distanceM !== undefined && <span className="maps-chip rounded-full px-2.5 py-1 flex items-center gap-1"><Footprints size={12} />{formatDistance(place.distanceM)}{walk ? ` · ${t('mapsWalk').replace('{n}', String(walk))}` : ''}</span>}
            {place.outdoor && <span className="maps-chip rounded-full px-2.5 py-1 flex items-center gap-1"><Armchair size={12} />{t('mapsOutdoor')}</span>}
          </div>
          {place.hours && <p className="text-xs text-[var(--ui-text-muted)]">{place.hours}</p>}
          {place.address && <p className="text-xs text-[var(--ui-text-muted)]">{place.address}</p>}
          <div className="flex flex-col gap-2 pb-2">
            {routes?.length ? (
              <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${routes.length}, minmax(0, 1fr))` }}>
                {routes.map((r) => {
                  const ModeIcon = MODE_ICONS[r.mode];
                  const on = route?.mode === r.mode;
                  return (
                    <button key={r.mode} type="button" aria-pressed={on} aria-label={t(MODE_LABELS[r.mode])} onClick={() => onRoute(on ? null : r)}
                      className={`maps-chip maps-route rounded-[var(--radius-lg)] px-2 py-2 flex flex-col items-center gap-0.5 ${on ? 'maps-route-on' : ''}`}>
                      <ModeIcon size={16} />
                      <span className="text-sm font-semibold">{formatDuration(r.durationS)}</span>
                      <span className="text-[11px] text-[var(--ui-text-muted)] truncate max-w-full">{r.legs ? r.legs.filter((l) => !l.walk).map((l) => l.line).join(' · ') : formatDistance(r.distanceM)}</span>
                    </button>
                  );
                })}
              </div>
            ) : routes ? (
              <p className="text-xs text-[var(--ui-text-muted)]">{t('mapsNoRoute')}</p>
            ) : null}
            {route?.mode === 'transit' && route.departs && (
              <p className="text-xs text-[var(--ui-text-muted)] flex items-center gap-1.5">
                <Clock size={12} />{t('mapsDeparts').replace('{time}', route.departs)}{route.live ? ` · ${t('mapsLive')}` : ''} · TMB
              </p>
            )}
            {route?.legs?.length ? <TransitSteps route={route} destination={place.name} />
              : route?.steps?.length ? <TurnSteps route={route} /> : null}
            {routes ? null : (
              <button type="button" onClick={askRoute} disabled={routing} className="maps-chip rounded-[var(--radius-lg)] px-3 py-2.5 flex items-center gap-2 text-sm">
                <Navigation size={15} /> {routing ? <span className="maps-shimmer">{t('mapsDirections')}</span> : t('mapsDirections')}
              </button>
            )}
            <a href={directionsUrl(place.at, route?.mode)} target="_blank" rel="noreferrer" className="maps-chip rounded-[var(--radius-lg)] px-3 py-2.5 flex items-center gap-2 text-sm">
              <Navigation size={15} /> {t('mapsOpenIn').replace('{app}', isIOS() ? 'Apple Maps' : 'Google Maps')}
            </a>
            {place.website && <a href={place.website} target="_blank" rel="noreferrer" className="maps-chip rounded-[var(--radius-lg)] px-3 py-2.5 flex items-center gap-2 text-sm"><Globe size={15} /> {t('mapsWebsite')}</a>}
            {place.phone && <a href={`tel:${place.phone}`} className="maps-chip rounded-[var(--radius-lg)] px-3 py-2.5 flex items-center gap-2 text-sm"><Phone size={15} /> {place.phone}</a>}
          </div>
        </div>
      </div>
    </div>
  );
}
