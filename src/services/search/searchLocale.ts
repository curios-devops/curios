// Language and country every search starts filtered by.
// Language, first match wins:
//   1. the question's detected language (Auto Detect on: LanguageContext follows it),
//   2. the language the reader picked,
//   3. the browser / phone language,
//   4. English.
// LanguageContext reports 1 and 2 here as they change (noteSearchLanguage), synchronously,
// so a search that starts right after a question already uses its language.
// Country: from the device's IP location (/api/geo); unknown → filter by language only.
// When the filtered search comes back with fewer than MIN_FILTERED results, the
// fallback engines run without these filters to bring in more sources.

import { readerGeo } from '../../utils/readerGeo';

export interface SearchLocale {
  /** ISO 639-1, e.g. "es". */
  language: string;
  /** ISO 3166-1 alpha-2 in lower case, e.g. "cl"; '' when unknown. */
  countryCode: string;
  /** Country name in lower case, e.g. "chile" (Tavily wants names); '' when unknown. */
  countryName: string;
}

/** Ask every engine for this many results (the API max when it is lower). */
export const SEARCH_COUNT = 20;
/** Fewer results than this from the filtered search → fallback engines, filters lifted. */
export const MIN_FILTERED = 10;

let noted: string | null = null;

/** LanguageContext calls this with the language in effect (detected or picked). */
export function noteSearchLanguage(code: string | null | undefined): void {
  if (code) noted = code.toLowerCase().split('-')[0];
}

function browserLanguage(): string | null {
  try {
    return navigator.language?.split('-')[0]?.toLowerCase() || null;
  } catch {
    return null;
  }
}

export function searchLanguage(): string {
  let stored: string | null = null;
  try { stored = localStorage.getItem('preferredLanguage'); } catch { /* storage blocked */ }
  return noted || stored || browserLanguage() || 'en';
}

export async function searchLocale(): Promise<SearchLocale> {
  const geo = await readerGeo();
  return {
    language: searchLanguage(),
    countryCode: geo.countryCode.toLowerCase(),
    countryName: geo.country.toLowerCase(),
  };
}
