// Ask Deeper — Step B: broad retrieval.
// Runs the three expanded queries in parallel against the existing Fast Search
// providers, then deduplicates by URL and reranks by cross-query frequency so
// sources corroborated by more than one angle float to the top. Capped at ~30.

import { dedupeByUrl, withinTime, type WebSearchResult } from '../providers/webSearchProvider';
import { searchImages, searchVideos, type ImageResult, type VideoResult } from '../providers/mediaSearchProvider';
import { searchTavilyDeep } from '../providers/engines/tavilyDeep';
import { searchExa } from '../providers/engines/exaService';
import { searchOcten } from '../providers/engines/octenService';
import { searchBraveWeb } from '../providers/engines/braveAdapter';
import { searchLocale, SEARCH_COUNT, MIN_FILTERED } from '../searchLocale';
import type { ExpandedQueries } from './queryExpansion';
import { logger } from '../../../utils/logger';

const MAX_DEEP_SOURCES = 30;
/** Tavily advanced is slower than Default-tier engines: give each angle's engine this long. */
const DEEP_WAIT_MS = 10000;

type WebEngine = (query: string) => Promise<WebSearchResult[]>;

/**
 * Run the angle's own engine (filtered) first; while the merged results are fewer than
 * MIN_FILTERED (error, too slow, or sparse), the fallbacks run unfiltered and merge in.
 * Never throws.
 */
async function untilEnough(query: string, engines: WebEngine[]): Promise<WebSearchResult[]> {
  let results: WebSearchResult[] = [];
  for (const engine of engines) {
    results = dedupeByUrl([...results, ...(await withinTime(engine(query), DEEP_WAIT_MS))]);
    if (results.length >= MIN_FILTERED) break;
  }
  return results;
}

export interface DeepRetrievalResult {
  webResults: WebSearchResult[];
  images: ImageResult[];
  videos: VideoResult[];
}

function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/$/, '')}`.toLowerCase();
  } catch {
    return url.toLowerCase();
  }
}

/**
 * Dedupe web results by normalized URL while counting how many of the parallel
 * searches surfaced each one; results seen by more searches rank higher.
 */
function dedupeAndRerank(resultGroups: WebSearchResult[][]): WebSearchResult[] {
  const byUrl = new Map<string, { result: WebSearchResult; hits: number; firstIndex: number }>();
  let order = 0;

  for (const group of resultGroups) {
    for (const result of group) {
      if (!result?.url) continue;
      const key = normalizeUrl(result.url);
      const existing = byUrl.get(key);
      if (existing) {
        existing.hits += 1;
      } else {
        byUrl.set(key, { result, hits: 1, firstIndex: order++ });
      }
    }
  }

  return Array.from(byUrl.values())
    // More cross-query hits first; ties keep original discovery order.
    .sort((a, b) => (b.hits - a.hits) || (a.firstIndex - b.firstIndex))
    .map((entry) => entry.result)
    .slice(0, MAX_DEEP_SOURCES);
}

function dedupeImages(imageGroups: ImageResult[][]): ImageResult[] {
  const seen = new Set<string>();
  const out: ImageResult[] = [];
  for (const group of imageGroups) {
    for (const img of group) {
      if (!img?.url || seen.has(img.url)) continue;
      seen.add(img.url);
      out.push(img);
    }
  }
  return out.slice(0, 12);
}

/**
 * Fetch all three expanded queries in parallel and merge into a deduped,
 * reranked source set. Never throws — a failed sub-search just contributes
 * nothing.
 */
export async function executeDeepRetrieval(
  queries: ExpandedQueries,
  opts: { skipSerpApiImages?: boolean } = {}
): Promise<DeepRetrievalResult> {
  // One engine per angle, all in parallel, so no engine is hit twice at once:
  //   principal → Exa · expansion → Tavily Deep (advanced) · contrapunto → Octen
  // each filtered by the reader's locale (Exa and Tavily: country; Octen: language).
  // An angle with fewer than MIN_FILTERED results falls back to Brave, then the other
  // engines, unfiltered (the per-engine pacer spaces any repeat call).
  const locale = await searchLocale();
  const exaFiltered: WebEngine = (q) => searchExa(q, SEARCH_COUNT, locale.countryCode ? { userLocation: locale.countryCode } : {});
  const tavilyFiltered: WebEngine = (q) => searchTavilyDeep(q, { maxResults: SEARCH_COUNT, ...(locale.countryName ? { country: locale.countryName } : {}) });
  const octenFiltered: WebEngine = (q) => searchOcten(q, { count: SEARCH_COUNT, language: locale.language }).then((r) => r.web);
  const exa: WebEngine = (q) => searchExa(q, SEARCH_COUNT);
  const tavily: WebEngine = (q) => searchTavilyDeep(q, { maxResults: SEARCH_COUNT });
  const octen: WebEngine = (q) => searchOcten(q, { count: SEARCH_COUNT }).then((r) => r.web);
  const brave: WebEngine = (q) => searchBraveWeb(q);
  const [principalGroup, expansionGroup, contraGroup, imgPrincipal, imgExpansion, vids] =
    await Promise.all([
      untilEnough(queries.principal, [exaFiltered, brave, tavily, octen]),
      untilEnough(queries.expansion, [tavilyFiltered, brave, octen, exa]),
      untilEnough(queries.contrapunto, [octenFiltered, brave, exa, tavily]),
      searchImages(queries.principal, { skipSerpApi: opts.skipSerpApiImages }).catch(() => [] as ImageResult[]),
      searchImages(queries.expansion, { skipSerpApi: opts.skipSerpApiImages }).catch(() => [] as ImageResult[]),
      searchVideos(queries.principal).catch(() => [] as VideoResult[]),
    ]);

  const webGroups = [principalGroup, expansionGroup, contraGroup];
  const webResults = dedupeAndRerank(webGroups);
  const images = dedupeImages([imgPrincipal, imgExpansion]);

  logger.info('DeepRetrieval: completed', {
    rawCounts: {
      principal: principalGroup.length,
      expansion: expansionGroup.length,
      contrapunto: contraGroup.length,
    },
    dedupedWebCount: webResults.length,
    imageCount: images.length,
    videoCount: vids.length,
  });

  return { webResults, images, videos: vids };
}
