// The AI map's base map: Mapbox Standard (3D buildings, real lighting), tinted with bright,
// legible base colours (DESIGN.md → Map), day or night with the theme. Satellite is Esri World
// Imagery (this Mapbox account gets no satellite tiles: rate limit -1) laid over Standard under
// its labels, offered only when VITE_ARCGIS_KEY is set. No traffic: it needs its own licence.
// A Mapbox map, because Mapbox Search results (places, hours) may only be shown on one. The
// area view hides street names and POIs (our own icons and labels replace them); the details
// view brings street names back.

import type { Map as MapboxMap } from 'mapbox-gl';

/** Mapbox public token (pk.…): made to live in the browser, restricted by URL in Mapbox's console. */
export const MAPBOX_TOKEN: string = import.meta.env.VITE_MAPBOX_TOKEN ?? '';

export const MAP_STYLE_URL = 'mapbox://styles/mapbox/standard';

/** DESIGN.md → Map: the base colours (Standard config; night lighting darkens them). */
export const EXPLORE_COLORS = {
  colorLand: '#F2F2EE',
  colorWater: '#8BD5F5',
  colorGreenspace: '#B8EA95',
  colorBuildings: '#EAE3D4',
  colorCommercial: '#F3EBDD',
  colorRoads: '#FFFFFF',
  colorTrunks: '#FFFFFF',
  colorMotorways: '#FFFFFF',
};

/** Standard's config: light or dark, with or without street names; our icons replace its POIs. */
export function basemapConfig(dark: boolean, streets: boolean): Record<string, string | boolean> {
  return { ...EXPLORE_COLORS, lightPreset: dark ? 'night' : 'day', showPointOfInterestLabels: false, showLandmarkIcons: false, showRoadLabels: streets, showTransitLabels: streets, show3dObjects: true };
}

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

/** Street names and stations on (details view) or off (area view). */
export function setStreetLabels(map: MapboxMap, on: boolean) {
  map.setConfigProperty('basemap', 'showRoadLabels', on);
  map.setConfigProperty('basemap', 'showTransitLabels', on);
}

/**
 * ArcGIS Location Platform key (public, basemap-tiles privilege only, restricted by referrer in
 * Esri's console, like the Mapbox token). Without it there is no satellite option.
 */
export const ARCGIS_KEY: string = import.meta.env.VITE_ARCGIS_KEY ?? '';

const SATELLITE_ATTRIBUTION = 'Powered by <a href="https://www.esri.com" target="_blank" rel="noreferrer">Esri</a> | Esri, Maxar, Earthstar Geographics, and the GIS User Community';

/**
 * Satellite on or off: imagery over the land, water and roads, under Standard's labels (the
 * "middle" slot), so street and place names stay readable; 3D buildings off so they don't hide
 * it. Esri's credit shows in the attribution while the imagery is on.
 */
export function setSatellite(map: MapboxMap, on: boolean) {
  if (on && !map.getSource('satellite')) {
    map.addSource('satellite', {
      type: 'raster', tileSize: 256, maxzoom: 19, attribution: SATELLITE_ATTRIBUTION,
      tiles: [`https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=${ARCGIS_KEY}`],
    });
    // Full brightness at night too: a photo is not lit by the map's light preset.
    map.addLayer({ id: 'satellite', type: 'raster', slot: 'middle', source: 'satellite', paint: { 'raster-emissive-strength': 1 } });
  } else if (!on && map.getSource('satellite')) {
    map.removeLayer('satellite');
    map.removeSource('satellite');
  }
  map.setConfigProperty('basemap', 'show3dObjects', !on);
}
