// Octen search engine (octen.ai) — proxied through the octen-search edge function (the key
// stays server-side). Third web engine for Search, the contrapunto angle in Ask Deeper, and
// the primary image source: with includeImages each result carries its page's own images.

import type { WebSearchResult } from '../webSearchProvider';
import type { ImageResult } from '../mediaSearchProvider';
import { logger } from '../../../../utils/logger';
import { paced } from '../../../../commonService/utils/enginePacer';
import { edgeBearerToken } from '../../../../lib/edgeAuth';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';

interface OctenImage { url?: string; description?: string }
interface OctenResult {
  title?: string;
  url?: string;
  highlight?: string;
  full_content?: string;
  cover_image?: OctenImage | null;
  images?: OctenImage[] | null;
}

export interface OctenSearch {
  web: WebSearchResult[];
  images: ImageResult[];
}

const EMPTY: OctenSearch = { web: [], images: [] };

function domain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** Map Octen's results: web results, plus each page's cover / inline images (deduped). */
export function mapOctenResults(results: OctenResult[]): OctenSearch {
  const web: WebSearchResult[] = [];
  const images: ImageResult[] = [];
  const seen = new Set<string>();
  for (const r of results) {
    if (!r?.url || !r?.title) continue;
    const text = (r.highlight || r.full_content || '').toString().trim();
    const cover = r.cover_image?.url;
    web.push({
      title: String(r.title).trim(),
      url: String(r.url).trim(),
      snippet: text.slice(0, 600),
      content: text,
      ...(cover ? { image: cover } : {}),
    });
    // The cover first, then the page's other images: the carousel shows these pages' pictures.
    for (const img of [r.cover_image, ...(r.images ?? [])]) {
      if (!img?.url || seen.has(img.url)) continue;
      seen.add(img.url);
      images.push({
        url: img.url,
        title: img.description?.trim() || String(r.title).trim(),
        source: domain(r.url),
        thumbnail: img.url,
      });
    }
  }
  return { web, images };
}

/**
 * Search the web via Octen. `language` (ISO 639-1) filters the results; omit it to search
 * unfiltered. Returns empty lists on any failure so callers fall back.
 */
export async function searchOcten(
  query: string,
  options: { count?: number; language?: string; includeImages?: boolean } = {}
): Promise<OctenSearch> {
  if (!query?.trim() || !import.meta.env.VITE_SUPABASE_ANON_KEY) return EMPTY;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const bearer = await edgeBearerToken();
    const res = await paced('octen', () => fetch(`${SUPABASE_URL}/functions/v1/octen-search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
      body: JSON.stringify({ query: query.trim(), count: options.count ?? 20, language: options.language, includeImages: options.includeImages }),
      signal: controller.signal,
    }));
    clearTimeout(timeoutId);
    if (!res.ok) {
      logger.warn('Octen: API error', { status: res.status });
      return EMPTY;
    }
    const data = await res.json();
    return mapOctenResults(Array.isArray(data?.results) ? data.results : []);
  } catch (error) {
    clearTimeout(timeoutId);
    logger.warn('Octen: search failed', { error: error instanceof Error ? error.message : 'Unknown error' });
    return EMPTY;
  }
}
