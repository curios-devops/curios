import { createContext, useContext, useState, useCallback, useEffect, useMemo } from 'react';
import { AccentColor, applyThemeColors } from '../../config/themeColors';
import { appSettings } from '../../config/appSettings.ts';
import { DEFAULT_THEME, DEFAULT_THEME_MODE, PICKER_IDS, RETIRED_THEMES } from '../../config/themePresets.ts';
import { supabase } from '../../lib/supabase.ts';
import { readerGeo } from '../../utils/readerGeo.ts';
import { isDaytime } from '../../utils/sunTimes.ts';

type Theme = 'light' | 'dark' | 'system';

interface ThemeContextType {
  theme: Theme;
  accentColor: AccentColor;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
  setAccentColor: (color: AccentColor) => void;
  /** Auto (every theme): light at sunrise, dark at sunset. Off by default for now (Space dark is the
   *  default look); turning it on is remembered; picking a mode turns it off. */
  dayNightAuto: boolean;
  setDayNightAuto: (on: boolean) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);
// 2026 redesign: accents became themes (app-settings.md → THEMES). Choices are
// stored under new keys ('accentTheme' locally, 'theme:<name>' in the profile)
// so pre-redesign saved accents — almost all the old 'sky' default — don't
// hide the new default theme.
const THEME_STORAGE_KEY = 'accentTheme';
const PROFILE_PREFIX = 'theme:';
// Only the themes switched ON in app-settings.md; a saved theme that was switched off falls back
// to the default.
const validThemes: AccentColor[] = PICKER_IDS;
// Retired from the picker → the theme that replaced it.
const RENAMED: Record<string, AccentColor> = RETIRED_THEMES;
const AUTO_KEY = 'dayNightAuto';

function normalizeAccentColor(value: string | null | undefined): AccentColor | null {
  const name = value?.startsWith(PROFILE_PREFIX) ? value.slice(PROFILE_PREFIX.length) : value;
  const current = name && RENAMED[name] ? RENAMED[name] : name;
  return current && validThemes.includes(current as AccentColor) ? (current as AccentColor) : null;
}

function getInitialTheme(): Theme {
  const stored = localStorage.getItem('theme') as Theme;
  if (stored && ['light', 'dark', 'system'].includes(stored)) return stored;
  // A new visitor gets the default theme in its own mode (System follows the device).
  return localStorage.getItem(THEME_STORAGE_KEY) ? appSettings.theme.default : DEFAULT_THEME_MODE;
}

function getInitialAccentColor(): AccentColor {
  return normalizeAccentColor(localStorage.getItem(THEME_STORAGE_KEY)) ?? DEFAULT_THEME;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(getInitialTheme);
  const [accentColor, setAccentColorState] = useState<AccentColor>(getInitialAccentColor);
  const [dayNightAuto, setDayNightAutoState] = useState(() => localStorage.getItem(AUTO_KEY) === 'on');
  // Auto (follow the sun) belongs to Space; the other themes keep their own light or dark.
  const followSun = dayNightAuto && accentColor === 'space';
  // Store only userId (stable string) — not the full session object.
  // This means Supabase TOKEN_REFRESHED events won't cascade through context.
  const [userId, setUserId] = useState<string | null>(null);

  // Auth subscription — only extract userId, ignore everything else.
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setUserId(data.session?.user?.id ?? null);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user?.id ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  // Apply theme to DOM. Only re-runs when theme or accent actually changes.
  useEffect(() => {
    const effective: 'light' | 'dark' =
      theme === 'system'
        ? window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
        : theme;

    document.documentElement.setAttribute('data-theme', effective);
    applyThemeColors(effective, accentColor);
    localStorage.setItem('theme', theme);
    localStorage.setItem(THEME_STORAGE_KEY, accentColor);

    if (theme === 'system') {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      const handler = () => {
        const isDark = media.matches;
        document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
        applyThemeColors(isDark ? 'dark' : 'light', accentColor);
      };
      media.addEventListener('change', handler);
      return () => media.removeEventListener('change', handler);
    }
  }, [theme, accentColor]);

  // Load accent from Supabase once per user (non-blocking).
  // userId is a string — same user ID === no re-run, unlike session objects.
  useEffect(() => {
    if (!userId) return;
    supabase
      .from('profiles')
      .select('accent_color')
      .eq('id', userId)
      .single()
      .then(({ data }) => {
        // Only post-redesign choices ('theme:<name>') count; legacy values are ignored.
        const color = data?.accent_color?.startsWith(PROFILE_PREFIX) ? normalizeAccentColor(data.accent_color) : null;
        if (color) setAccentColorState(color);
      })
      .then(undefined, () => {});
  }, [userId]);

  // Auto DAY / NIGHT: the sun at the reader's place (07:00–20:00 until it's known), checked every 5 min.
  useEffect(() => {
    if (!followSun) return;
    let live = true;
    let place: { lat: number | null; lng: number | null } = { lat: null, lng: null };
    const tick = () => setThemeState(isDaytime(new Date(), place.lat, place.lng) ? 'light' : 'dark');
    tick();
    void readerGeo().then((g) => { if (live) { place = g; tick(); } });
    const id = setInterval(tick, 5 * 60 * 1000);
    return () => { live = false; clearInterval(id); };
  }, [followSun]);

  const setDayNightAuto = useCallback((on: boolean) => {
    setDayNightAutoState(on);
    localStorage.setItem(AUTO_KEY, on ? 'on' : 'off');
  }, []);

  // Picking a mode yourself turns Auto off.
  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    setDayNightAuto(false);
  }, [setDayNightAuto]);

  const toggleTheme = useCallback(() => {
    setThemeState(c => c === 'dark' ? 'light' : c === 'light' ? 'system' : 'dark');
  }, []);

  // Save accent inline — no separate effect needed.
  const setAccentColor = useCallback((color: AccentColor) => {
    setAccentColorState(color);
    if (userId) {
      supabase.from('profiles').update({ accent_color: PROFILE_PREFIX + color }).eq('id', userId).then(undefined, () => {});
    }
  }, [userId]);

  // Memoize context value so consumers only re-render when theme/accent change,
  // not when Supabase fires TOKEN_REFRESHED and userId is the same string.
  const value = useMemo(
    () => ({ theme, accentColor, toggleTheme, setTheme, setAccentColor, dayNightAuto, setDayNightAuto }),
    [theme, accentColor, toggleTheme, setTheme, setAccentColor, dayNightAuto, setDayNightAuto]
  );

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
