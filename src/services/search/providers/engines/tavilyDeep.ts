// Tavily Deep search wrapper (search_depth: 'advanced'). Used for the expansion
// angle in Ask Deeper (and as a fallback for the others), where retrieval quality
// matters more than latency/cost.

import { searchWithTavily } from '../../../../commonService/searchTools/tavilyService';
import type { WebSearchResult } from '../webSearchProvider';

export async function searchTavilyDeep(
  query: string,
  options: { maxResults?: number; country?: string } = {}
): Promise<WebSearchResult[]> {
  try {
    const { results } = await searchWithTavily(query, 'advanced', options);
    return results.map((r) => ({
      title: r.title,
      url: r.url,
      snippet: r.content,
      content: r.content,
    }));
  } catch {
    return [];
  }
}
