// AI map page (/maps-results?q=…): Home's Maps mode, or Auto when Decisions sees a place
// question. A map drawn for the question: the camera flies to the place, a search ring
// wanders while the model works, areas appear as dots that swell into soft hand-drawn shapes,
// labels lay themselves out with pointers, and tapping an area zooms into a detailed view of
// real places. "Near me" questions use Mapbox places (OpenStreetMap as backup) with opening hours, distance and
// the weather at the hour asked. The conversation continues on the same map.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import mapboxgl, { type GeoJSONSource, type Map as MLMap } from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import '../../../styles/maps.css';
import {
  ArrowLeft, ArrowUp, Armchair, Beer, BedDouble, Binoculars, Building2, Castle, Church, Clock, Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow,
  Coffee, Footprints, Globe, GraduationCap, House, Landmark, MapPin, Moon, Music, Navigation, PartyPopper, Palette, Phone, Ship, ShoppingBag, Star,
  Store, Sun, TrainFront, TreePalm, Trees, Users, Utensils, Waves, Wine, X, type LucideIcon,
} from 'lucide-react';
import { useTranslation } from '../../../hooks/useTranslation.ts';
import { useLanguage } from '../../../contexts/LanguageContext.tsx';
import { useTheme } from '../../../components/theme/ThemeContext';
import { appSettings } from '../../../config/appSettings';
import { streamLLMText } from '../../search/providers/llmProvider.ts';
import { MAPBOX_TOKEN, areaColor, mapStyle, setStreetLabels, themeMapPalette } from '../mapStyle';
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
const directionsUrl = (at: LngLat) => isIOS()
  ? `https://maps.apple.com/?daddr=${at[1]},${at[0]}&dirflg=w`
  : `https://www.google.com/maps/dir/?api=1&destination=${at[1]},${at[0]}&travelmode=walking`;

export default function MapsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { currentLanguage } = useLanguage();
  const themeKey = useThemeKey();
  const query = useMemo(() => new URLSearchParams(location.search).get('q')?.trim() ?? '', [location.search]);
  const language = `${currentLanguage.name ?? currentLanguage.code} (${currentLanguage.code})`;

  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const [mapReady, setMapReady] = useState(false);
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

  // ── Map ──────────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    let map: MLMap | null = null;
    mapStyle(themeMapPalette()).then((style) => {
      if (cancelled || !mapEl.current) return;
      mapboxgl.accessToken = MAPBOX_TOKEN;
      map = new mapboxgl.Map({
        container: mapEl.current, style, center: [0, 25], zoom: 1.3, projection: 'mercator', attributionControl: false,
        dragRotate: false, pitchWithRotate: false, fadeDuration: 150,
      });
      map.addControl(new mapboxgl.AttributionControl({ compact: true }));
      map.touchZoomRotate.disableRotation();
      map.on('load', () => {
        map!.addSource('areas', { type: 'geojson', data: fc([]) });
        map!.addSource('lines', { type: 'geojson', data: fc([]) });
        map!.addLayer({ id: 'areas-fill', type: 'fill', source: 'areas', paint: { 'fill-color': ['get', 'fill'], 'fill-opacity': ['get', 'opacity'] } });
        map!.addLayer({ id: 'areas-outline', type: 'line', source: 'areas', paint: { 'line-color': ['get', 'ink'], 'line-width': 1.2, 'line-opacity': ['get', 'outline'], 'line-dasharray': [2, 2] } });
        map!.addLayer({ id: 'lines', type: 'line', source: 'lines', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'fill'], 'line-width': 7, 'line-opacity': 0.85 } });
        mapRef.current = map;
        setMapReady(true);
      });
      const redraw = () => setTick((n) => n + 1);
      map.on('move', redraw);
      map.on('resize', redraw);
    }).catch(() => { /* style unreachable: the chat still answers */ });
    return () => { cancelled = true; map?.remove(); mapRef.current = null; setMapReady(false); };
  }, [themeKey]);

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
    map.fitBounds([[w, s], [e, n]], { padding: padding(), duration: 1800, maxZoom: view.view === 'nearby' ? 16 : 15.5, essential: true });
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
    map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: padding(), duration: 1200, maxZoom: 14 });
  }, [turn, shapes, detail, mapReady, padding]);

  // Street names only in the detailed views.
  useEffect(() => {
    const map = mapRef.current;
    if (map && mapReady) setStreetLabels(map, !!detail || turn?.view === 'nearby');
  }, [detail, turn?.view, mapReady]);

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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-projected on every map move (tick)
  }, [map, view, detail, shapes, vw, vh, map?.getZoom(), map?.getCenter().lng, map?.getCenter().lat]);

  const me = view?.me?.precise && view.me.at && map ? map.project(view.me.at as [number, number]) : null;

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
          {me && <div className="maps-me" style={{ left: me.x, top: me.y }} />}
        </div>
      )}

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

      {sheet && <PlaceSheet place={sheet.place} area={sheet.area} query={view?.query ?? ''} placeName={view?.place ?? ''} language={language} targetTime={view?.targetTime ?? ''} onClose={() => setSheet(null)} />}
    </div>
  );
}

function PlaceSheet({ place, area, query, placeName, language, targetTime, onClose }: { place: MapPlace; area: string; query: string; placeName: string; language: string; targetTime: string; onClose: () => void }) {
  const { t } = useTranslation();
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

  const status = place.open === true ? (targetTime ? t('mapsOpenAt').replace('{time}', targetTime) : t('mapsOpenNow'))
    : place.open === false ? (targetTime ? t('mapsClosedAt').replace('{time}', targetTime) : t('mapsClosedNow'))
    : place.hours !== undefined ? t('mapsHoursUnknown') : '';
  const walk = place.distanceM !== undefined ? walkMinutes(place.distanceM) : null;

  return (
    <div className="maps-sheet absolute inset-x-0 bottom-0 z-10 rounded-t-[var(--radius-2xl,22px)] max-h-[70vh] overflow-y-auto">
      <div className="mx-auto max-w-xl">
        <div className="px-4 pt-3 pb-3" style={{ background: `color-mix(in srgb, ${col.fill} 35%, var(--ui-bg-primary))` }}>
          <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-[var(--ui-border-default)]" />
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
            <a href={directionsUrl(place.at)} target="_blank" rel="noreferrer" className="maps-chip rounded-[var(--radius-lg)] px-3 py-2.5 flex items-center gap-2 text-sm">
              <Navigation size={15} /> {t('mapsDirections')}<span className="ml-auto text-xs text-[var(--ui-text-muted)]">{isIOS() ? 'Apple Maps' : 'Google Maps'}</span>
            </a>
            {place.website && <a href={place.website} target="_blank" rel="noreferrer" className="maps-chip rounded-[var(--radius-lg)] px-3 py-2.5 flex items-center gap-2 text-sm"><Globe size={15} /> {t('mapsWebsite')}</a>}
            {place.phone && <a href={`tel:${place.phone}`} className="maps-chip rounded-[var(--radius-lg)] px-3 py-2.5 flex items-center gap-2 text-sm"><Phone size={15} /> {place.phone}</a>}
          </div>
        </div>
      </div>
    </div>
  );
}
