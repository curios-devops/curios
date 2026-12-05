// The AI map's base map: Mapbox "light" vector tiles (Mapbox Streets), recoloured to the
// active theme (DESIGN.md → Map): Terra keeps its hand-tuned paper map, the other themes take
// their ground, card, line and muted ink, with water and parks tinted by the area teal and green. A Mapbox map, because Mapbox Search
// results (places, hours) may only be shown on one. The area view is simplified (no street
// names, no POIs); the details view brings street names back.

import type { StyleSpecification, LayerSpecification, Map as MapboxMap } from 'mapbox-gl';

/** Mapbox public token (pk.…): made to live in the browser, restricted by URL in Mapbox's console. */
export const MAPBOX_TOKEN: string = import.meta.env.VITE_MAPBOX_TOKEN ?? '';

const LIGHT = 'https://api.mapbox.com/styles/v1/mapbox/light-v11';

/** DESIGN.md → Map. Light = Terra paper; dark = Terra night. */
export const MAP_TOKENS = {
  light: { land: '#F7F1E8', water: '#D6E3E0', park: '#E2E9D2', wood: '#E7EBD9', building: '#EFE6D9', road: '#FCF8F2', casing: '#E6DCCF', label: '#6E655B', waterLabel: '#7F9A96', halo: '#F7F1E8' },
  dark: { land: '#14110E', water: '#1B2424', park: '#1A1F17', wood: '#1B1F18', building: '#1E1A16', road: '#2A241E', casing: '#221D18', label: '#9C9184', waterLabel: '#5E7472', halo: '#14110E' },
};

/**
 * Area palette (DESIGN.md → Map): soft fills and a deeper ink of the same hue for icons and
 * underlines. Assigned in this fixed order, never cycled into new hues.
 */
export const AREA_COLORS = [
  { fill: '#F2A7C3', ink: '#C2477A' }, // pink
  { fill: '#F5B98B', ink: '#C0682C' }, // orange
  { fill: '#B7A6EE', ink: '#6A55C9' }, // violet
  { fill: '#F3D77E', ink: '#A88414' }, // yellow
  { fill: '#A8D69B', ink: '#4E8C3F' }, // green
  { fill: '#9CC3EE', ink: '#3C78B8' }, // blue
  { fill: '#F19C8F', ink: '#B8493B' }, // coral
  { fill: '#8CCFC2', ink: '#2F8C7C' }, // teal
];
export const areaColor = (i: number) => AREA_COLORS[i % AREA_COLORS.length];

export type MapPalette = typeof MAP_TOKENS.light;

const hex = (c: string): [number, number, number] | null => {
  const v = c.trim();
  let m = v.match(/^#([0-9a-f]{3})$/i);
  if (m) return [...m[1]].map((x) => parseInt(x + x, 16)) as [number, number, number];
  m = v.match(/^#([0-9a-f]{6})/i);
  if (m) return [0, 2, 4].map((i) => parseInt(m![1].slice(i, i + 2), 16)) as [number, number, number];
  const r = v.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
  return r ? [+r[1], +r[2], +r[3]] : null;
};
const toHex = (c: number[]) => `#${c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
/** `a` with `t` of `b` mixed in. */
const mix = (a: string, b: string, t: number) => {
  const x = hex(a), y = hex(b);
  return x && y ? toHex(x.map((v, i) => v + (y[i] - v) * t)) : a;
};
const TEAL = AREA_COLORS[7].ink;
const GREEN_INK = AREA_COLORS[4].ink;

/** The base-map colours for the theme on screen now (html[data-accent] + data-theme). */
export function themeMapPalette(): MapPalette {
  const root = document.documentElement;
  const dark = root.getAttribute('data-theme') === 'dark';
  if (root.getAttribute('data-accent') === 'terra') return dark ? MAP_TOKENS.dark : MAP_TOKENS.light;
  const css = getComputedStyle(root);
  const v = (name: string) => css.getPropertyValue(name).trim();
  const land = v('--ui-bg-primary'), card = v('--ui-bg-secondary'), line = v('--ui-border-subtle'), muted = v('--ui-text-muted');
  if (!hex(land) || !hex(card) || !hex(line) || !hex(muted)) return dark ? MAP_TOKENS.dark : MAP_TOKENS.light;
  return {
    land, road: card, casing: line, label: muted, halo: land,
    building: mix(land, line, 0.5),
    water: mix(land, TEAL, dark ? 0.22 : 0.16),
    park: mix(land, GREEN_INK, dark ? 0.14 : 0.12),
    wood: mix(land, GREEN_INK, 0.08),
    waterLabel: mix(muted, TEAL, 0.4),
  };
}

let base: Promise<StyleSpecification> | null = null;
const loadBase = () => (base ??= fetch(`${LIGHT}?access_token=${MAPBOX_TOKEN}`)
  .then((r) => { if (!r.ok) throw new Error(`style ${r.status}`); return r.json() as Promise<StyleSpecification>; })
  .catch((e) => { base = null; throw e; }));

const STREET_LABELS = /^road-label|^waterway-label/;
// Our own icons and area labels replace Mapbox's POIs and neighbourhood names.
const HIDDEN = /^poi-label|^airport-label|^aeroway|^settlement-subdivision-label|^settlement-minor-label|-boundary-bg$/;
const GREEN = ['park', 'pitch', 'grass', 'cemetery', 'national_park'];
const WOOD = ['wood', 'scrub'];

type Paint = Record<string, unknown>;

/** Mapbox light recoloured with a theme's map palette. */
export async function mapStyle(t: MapPalette): Promise<StyleSpecification> {
  const src = await loadBase();
  const layers = src.layers.map((l0) => {
    const l = { ...l0, paint: { ...(('paint' in l0 && l0.paint) || {}) } as Paint, layout: { ...(('layout' in l0 && l0.layout) || {}) } as Paint } as LayerSpecification & { paint: Paint; layout: Paint };
    const id = l.id;
    if (HIDDEN.test(id)) l.layout.visibility = 'none';
    if (STREET_LABELS.test(id)) l.layout.visibility = 'none'; // shown again in the details view
    if (l.type === 'background') l.paint['background-color'] = t.land;
    else if (id === 'water') l.paint['fill-color'] = t.water;
    else if (id === 'waterway') l.paint['line-color'] = t.water;
    else if (id === 'national-park') { l.paint['fill-color'] = t.park; l.paint['fill-opacity'] = 1; }
    else if (id === 'landuse') { l.paint['fill-color'] = ['match', ['get', 'class'], GREEN, t.park, WOOD, t.wood, t.land]; l.paint['fill-opacity'] = 1; }
    else if (id.startsWith('land-structure')) l.paint[l.type === 'fill' ? 'fill-color' : 'line-color'] = t.land;
    else if (id === 'building') { l.paint['fill-color'] = t.building; l.paint['fill-outline-color'] = t.building; }
    else if (l.type === 'line' && /case|rail|boundary/.test(id)) l.paint['line-color'] = t.casing;
    else if (l.type === 'line' && /^(road|bridge|tunnel)-/.test(id)) l.paint['line-color'] = t.road;
    if (l.type === 'symbol') {
      l.paint['text-color'] = /^(water|waterway)/.test(id) ? t.waterLabel : t.label;
      l.paint['text-halo-color'] = t.halo;
      l.paint['text-halo-width'] = 1.2;
      l.paint['text-opacity'] = 0.6;
    }
    return l as LayerSpecification;
  });
  return { ...src, layers };
}

/** Street names on (details view) or off (area view). */
export function setStreetLabels(map: MapboxMap, on: boolean) {
  for (const l of map.getStyle()?.layers ?? []) {
    if (STREET_LABELS.test(l.id)) map.setLayoutProperty(l.id, 'visibility', on ? 'visible' : 'none');
  }
}
