import { searchWithTavily } from './tavilyService.ts';
import { SearchResult, ImageResult } from '../utils/types.ts';
import { logger } from '../../utils/logger.ts';

/**
 * Proxies Tavily search through the `tavily-search` Supabase Edge Function
 * so no Tavily API key is ever exposed in the client bundle.
 */
export async function tavilySearch(query: string): Promise<{ web: SearchResult[]; images: ImageResult[] }> {
  try {
    const { results, images } = await searchWithTavily(query, 'advanced');
    return {
      web: results,
      images,
    };
  } catch (error) {
    logger.error('Tavily edge search error:', error);
    throw error;
  }
}
