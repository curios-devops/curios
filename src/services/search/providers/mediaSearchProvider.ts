// Media Search Provider — Default tier routing.
// Images: Octen (each result page's own pictures, filtered by language) → Brave → SerpAPI,
// each fallback only while there are fewer than MIN_IMAGES. Videos: SerpAPI → Brave.

import { searchSerpApiImages } from './engines/serpApiImages';
import { searchSerpApiVideos } from './engines/serpApiVideos';
import { searchBraveImages, searchBraveVideos } from './engines/braveAdapter';
import { searchOcten } from './engines/octenService';
import { withinTime } from './webSearchProvider';
import { searchLanguage, SEARCH_COUNT } from '../searchLocale';
import { logger } from '../../../utils/logger';

export interface ImageResult {
  url: string;
  title: string;
  source: string;
  thumbnail?: string;
  width?: number;
  height?: number;
}

export interface VideoResult {
  url: string;
  title: string;
  thumbnail: string;
  source?: string;
  duration?: string;
  platform?: string;
}

// Below this many images the next engine runs; below MIN_VIDEOS SerpAPI videos, Brave does.
const MIN_IMAGES = 8;
const MAX_IMAGES = 12;
const MIN_VIDEOS = 2;

function dedupeByUrl(images: ImageResult[]): ImageResult[] {
  const seen = new Set<string>();
  const out: ImageResult[] = [];
  for (const img of images) {
    if (!img?.url || seen.has(img.url)) continue;
    seen.add(img.url);
    out.push(img);
  }
  return out;
}

/**
 * Execute image search: Octen → Brave → SerpAPI, stopping once there are MIN_IMAGES.
 * Octen's images come from the pages it found, so pictures and sources match.
 *
 * `skipSerpApi`: never call SerpAPI. Used when buy intent is confirmed — the sponsor
 * products carousel already spends one SerpAPI call (search-amazon-products, same shared
 * SERPAPI_API_KEY as google-images-search), and the image carousel isn't even shown in
 * that case (only the Images tab still needs the data), so there's no reason to
 * double-spend the shared SerpAPI quota on the same query.
 */
export async function searchImages(query: string, opts: { skipSerpApi?: boolean } = {}): Promise<ImageResult[]> {
  if (!query?.trim()) {
    logger.warn('MediaSearchProvider: Empty query provided for image search');
    return [];
  }

  const chain: [string, () => Promise<ImageResult[]>][] = [
    ['octen', () => searchOcten(query, { count: SEARCH_COUNT, language: searchLanguage(), includeImages: true }).then((r) => r.images)],
    ['brave', () => searchBraveImages(query)],
    ...(opts.skipSerpApi ? [] : [['serpapi', () => searchSerpApiImages(query)] as [string, () => Promise<ImageResult[]>]]),
  ];

  let images: ImageResult[] = [];
  for (const [engine, search] of chain) {
    images = dedupeByUrl([...images, ...(await withinTime(search()))]);
    if (images.length >= MIN_IMAGES) {
      logger.info('MediaSearchProvider: image search completed', { engine, resultCount: images.length });
      break;
    }
    logger.info('MediaSearchProvider: few images, trying next engine', { after: engine, resultCount: images.length });
  }
  return images.slice(0, MAX_IMAGES);
}

function dedupeVideosByUrl(videos: VideoResult[]): VideoResult[] {
  const seen = new Set<string>();
  const out: VideoResult[] = [];
  for (const v of videos) {
    if (!v?.url || seen.has(v.url)) continue;
    seen.add(v.url);
    out.push(v);
  }
  return out;
}

/**
 * Execute video search: SerpAPI primary, Brave fallback when sparse (same order as images).
 */
export async function searchVideos(query: string): Promise<VideoResult[]> {
  if (!query?.trim()) {
    logger.warn('MediaSearchProvider: Empty query provided for video search');
    return [];
  }

  const serpVideos = await searchSerpApiVideos(query);

  if (serpVideos.length >= MIN_VIDEOS) {
    logger.info('MediaSearchProvider: SerpAPI video search completed', {
      resultCount: serpVideos.length,
    });
    return dedupeVideosByUrl(serpVideos).slice(0, 10);
  }

  logger.info('MediaSearchProvider: SerpAPI videos sparse, falling back to Brave', {
    serpCount: serpVideos.length,
  });
  const braveVideos = await searchBraveVideos(query);
  return dedupeVideosByUrl([...serpVideos, ...braveVideos]).slice(0, 10);
}
