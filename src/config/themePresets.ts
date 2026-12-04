import type { AccentColor } from './themeColors';

/**
 * The themes people pick (Settings, the header picker). A theme sets the whole look — grounds,
 * accent, type, corners — and whether the page is light or dark. Controls and behavior are the
 * same in every theme. Inspirations (DESIGN.md → Themes): Space spacex.com, Terra poffle.app,
 * Classic pen.dev, Fire claudia.gallery, Modern inference.fluence.cloud, System marked.dev.
 */
export interface ThemePreset {
  id: AccentColor;
  name: string;
  /** 'system' follows the device; Space can also follow the sun (Auto). */
  mode: 'light' | 'dark' | 'system';
  /** Thumbnail colors for the picker card: ground, lines, accent. */
  swatch: { bg: string; line: string; accent: string; bg2?: string };
}

export const THEME_PRESETS: ThemePreset[] = [
  { id: 'space', name: 'Space', mode: 'dark', swatch: { bg: '#000000', line: '#F0F0FA', accent: '#FFFFFF' } },
  { id: 'terra', name: 'Terra', mode: 'light', swatch: { bg: '#F7F1E8', line: '#1F1C19', accent: '#B4643C' } },
  { id: 'classic', name: 'Classic', mode: 'light', swatch: { bg: '#EEF0F3', line: '#111111', accent: '#111111' } },
  { id: 'fire', name: 'Fire', mode: 'dark', swatch: { bg: '#0E0D0C', line: '#ECE9E2', accent: '#F2784B' } },
  { id: 'modern', name: 'Modern', mode: 'dark', swatch: { bg: '#07081A', line: '#FFFFFF', accent: '#4F5BFF' } },
  { id: 'system', name: 'System', mode: 'system', swatch: { bg: '#FFFFFF', bg2: '#000000', line: '#111111', accent: '#000000' } },
];

export const PRESET_IDS: AccentColor[] = THEME_PRESETS.map((p) => p.id);

/** Themes that were retired from the picker → the one that replaced them. */
export const RETIRED_THEMES: Record<string, AccentColor> = {
  sky: 'modern',
  nebula: 'modern',
  borealis: 'modern',
  ocean: 'system',
  classic_blue: 'classic',
};

/** Fonts a theme needs beyond the ones every page loads (index.html); fetched only when picked. */
export const THEME_FONTS: Partial<Record<AccentColor, string>> = {
  terra: 'family=Manrope:wght@400;500;600;700&family=Instrument+Serif:ital@0;1',
  fire: 'family=Barlow+Condensed:wght@600;800;900&family=Archivo:wght@400;500;600',
  modern: 'family=Plus+Jakarta+Sans:wght@400;500;600;700;800',
};

export function loadThemeFonts(theme: AccentColor): void {
  const query = THEME_FONTS[theme];
  if (!query || typeof document === 'undefined') return;
  const id = `theme-font-${theme}`;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?${query}&display=swap`;
  document.head.appendChild(link);
}
