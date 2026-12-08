import type { AccentColor } from './themeColors';
import { appSettings, type PickerThemeName } from './appSettings';

/**
 * The themes people pick (Settings, the header picker). A theme sets the whole look — grounds,
 * accent, type, corners — and whether the page is light or dark. Controls and behavior are the
 * same in every theme. Inspirations (DESIGN.md → Themes): Space spacex.com, Terra poffle.app,
 * Modern motionsites.ai, System gluestack.io (returning visitors: rapidnative.com).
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
  { id: 'modern', name: 'Modern', mode: 'dark', swatch: { bg: '#121212', line: '#F5F5F5', accent: '#1A40FF' } },
  { id: 'system', name: 'System', mode: 'system', swatch: { bg: '#FFFFFF', bg2: '#0A0A0A', line: '#111111', accent: '#1064FF' } },
];

export const PRESET_IDS: AccentColor[] = THEME_PRESETS.map((p) => p.id);

/** The themes switched ON in app-settings.md (THEME_<NAME>), in picker order. */
export const PICKER_PRESETS: ThemePreset[] = THEME_PRESETS.filter((p) => appSettings.themes.enabled[p.id as PickerThemeName] !== false);
export const PICKER_IDS: AccentColor[] = PICKER_PRESETS.map((p) => p.id);

/** New visitors start here (THEME_COLOR); if that theme is switched off, the first one that's on. */
export const DEFAULT_THEME: AccentColor = PICKER_IDS.includes(appSettings.themes.start) ? appSettings.themes.start : PICKER_IDS[0] ?? 'system';
/** Its light / dark: System follows the device, the others their own mode. */
export const DEFAULT_THEME_MODE = THEME_PRESETS.find((p) => p.id === DEFAULT_THEME)?.mode ?? 'system';

/** Themes that were retired from the picker → the one that replaced them. */
export const RETIRED_THEMES: Record<string, AccentColor> = {
  sky: 'modern',
  fire: 'modern',
  nebula: 'modern',
  borealis: 'modern',
  ocean: 'system',
  classic_blue: 'system',
  classic: 'system',
};

/** Fonts a theme needs beyond the ones every page loads (index.html); fetched only when picked. */
export const THEME_FONTS: Partial<Record<AccentColor, string>> = {
  terra: 'family=Manrope:wght@400;500;600;700&family=Instrument+Serif:ital@0;1',
  system: 'family=Geist:wght@400;500;600;700',
  modern: 'family=Roboto+Flex:opsz,wdth,wght@8..144,25..151,100..1000',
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
