// Web Search Provider — Default tier routing (one query, fast).
// Exa → Tavily → Octen. Exa runs first, filtered by the reader's country (searchLocale;
// Exa has no language filter). When it errors, takes longer than ENGINE_WAIT_MS, or brings
// fewer than MIN_FILTERED results, the next engine runs without filters and its results
// are merged in. Every engine is asked for SEARCH_COUNT (20) results. Calls to the same
// engine are paced app-wide (commonService/utils/enginePacer).

import { searchExa } from './engines/exaService';
import { searchOcten } from './engines/octenService';
import { searchWithTavily } from '../../../commonService/searchTools/tavilyService';
import { searchLocale, SEARCH_COUNT, MIN_FILTERED } from '../searchLocale';
import { logger } from '../../../utils/logger';

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  content?: string;
  /** The page's lead image, when the engine gives one (Exa, Octen). */
  image?: string;
}

/** An engine slower than this is skipped and the next one runs. */
export const ENGINE_WAIT_MS = 5000;

export function dedupeByUrl(results: WebSearchResult[]): WebSearchResult[] {
  const seen = new Set<string>();
  const out: WebSearchResult[] = [];
  for (const r of results) {
    if (!r?.url || seen.has(r.url)) continue;
    seen.add(r.url);
    out.push(r);
  }
  return out;
}

/** The engine's results, or [] once it errors or takes longer than `ms`. */
export function withinTime<T>(search: Promise<T[]>, ms = ENGINE_WAIT_MS): Promise<T[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T[]>((resolve) => { timer = setTimeout(() => resolve([]), ms); });
  return Promise.race([search.catch(() => [] as T[]), late]).finally(() => clearTimeout(timer));
}

export async function searchTavilyBasic(query: string, options: { country?: string } = {}): Promise<WebSearchResult[]> {
  try {
    const { results } = await searchWithTavily(query, 'basic', { maxResults: SEARCH_COUNT, ...options });
    return results.map((r) => ({ title: r.title, url: r.url, snippet: r.content, content: r.content }));
  } catch {
    return [];
  }
}

/**
 * Execute Default-tier web search: Exa (country-filtered) → Tavily → Octen (unfiltered),
 * stopping at the first engine that brings the merged results up to MIN_FILTERED.
 */
export async function executeWebSearch(query: string): Promise<WebSearchResult[]> {
  if (!query?.trim()) {
    logger.warn('WebSearchProvider: Empty query provided');
    return [];
  }

  const locale = await searchLocale();
  const chain: [string, () => Promise<WebSearchResult[]>][] = [
    ['exa', () => searchExa(query, SEARCH_COUNT, locale.countryCode ? { userLocation: locale.countryCode } : {})],
    ['tavily', () => searchTavilyBasic(query)],
    ['octen', () => searchOcten(query, { count: SEARCH_COUNT }).then((r) => r.web)],
  ];

  let results: WebSearchResult[] = [];
  for (const [engine, search] of chain) {
    results = dedupeByUrl([...results, ...(await withinTime(search()))]);
    if (results.length >= MIN_FILTERED) {
      logger.info('WebSearchProvider: search completed', { engine, resultCount: results.length });
      return results.slice(0, SEARCH_COUNT);
    }
    logger.info('WebSearchProvider: sparse, trying next engine without filters', { after: engine, resultCount: results.length });
  }
  return results.slice(0, SEARCH_COUNT);
}
