// The AI map's base map: OpenFreeMap "positron" vector tiles (OpenStreetMap, no key), recoloured
// to the Map tokens in DESIGN.md (Terra paper, quiet water and parks). The area view is
// simplified (no street names, no shields); the details view brings street names back.

import type { StyleSpecification, LayerSpecification } from 'maplibre-gl';

export const POSITRON = 'https://tiles.openfreemap.org/styles/positron';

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

let base: Promise<StyleSpecification> | null = null;
const loadBase = () => (base ??= fetch(POSITRON).then((r) => r.json() as Promise<StyleSpecification>).catch((e) => { base = null; throw e; }));

const STREET_LABELS = /^highway-name|^waterway_line_label/;
const HIDDEN = /shield|^airport|^label_other|^label_village|^aeroway/;

type Paint = Record<string, unknown>;

/** Positron recoloured for light or dark. */
export async function mapStyle(dark: boolean): Promise<StyleSpecification> {
  const src = await loadBase();
  const t = dark ? MAP_TOKENS.dark : MAP_TOKENS.light;
  const layers = src.layers.map((l0) => {
    const l = { ...l0, paint: { ...(('paint' in l0 && l0.paint) || {}) } as Paint, layout: { ...(('layout' in l0 && l0.layout) || {}) } as Paint } as LayerSpecification & { paint: Paint; layout: Paint };
    const id = l.id;
    if (HIDDEN.test(id)) l.layout.visibility = 'none';
    if (STREET_LABELS.test(id)) l.layout.visibility = 'none'; // shown again in the details view
    if (l.type === 'background') l.paint['background-color'] = t.land;
    else if (id === 'water') l.paint['fill-color'] = t.water;
    else if (id === 'waterway') l.paint['line-color'] = t.water;
    else if (id === 'park') { l.paint['fill-color'] = t.park; l.paint['fill-opacity'] = 1; }
    else if (id.startsWith('landcover_wood')) l.paint['fill-color'] = t.wood;
    else if (id === 'landuse_residential') l.paint['fill-color'] = t.land;
    else if (id === 'building') { l.paint['fill-color'] = t.building; l.paint['fill-outline-color'] = t.building; }
    else if (l.type === 'line' && /casing/.test(id)) l.paint['line-color'] = t.casing;
    else if (l.type === 'line' && /^(highway|tunnel|road|aeroway)/.test(id)) l.paint['line-color'] = t.road;
    else if (l.type === 'line' && /^railway/.test(id)) l.paint['line-color'] = t.casing;
    else if (l.type === 'line' && /^boundary/.test(id)) l.paint['line-color'] = t.casing;
    if (l.type === 'symbol') {
      l.paint['text-color'] = /^water/.test(id) ? t.waterLabel : t.label;
      l.paint['text-halo-color'] = t.halo;
      l.paint['text-halo-width'] = 1.2;
      l.paint['text-opacity'] = 0.6;
    }
    return l as LayerSpecification;
  });
  return { ...src, layers };
}

/** Street names on (details view) or off (area view). */
export function setStreetLabels(map: { getStyle: () => StyleSpecification; setLayoutProperty: (id: string, k: string, v: unknown) => void }, on: boolean) {
  for (const l of map.getStyle().layers) {
    if (STREET_LABELS.test(l.id)) map.setLayoutProperty(l.id, 'visibility', on ? 'visible' : 'none');
  }
}
