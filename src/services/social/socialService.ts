// Social Search client: one request per source to the social-search edge function (keys stay
// server-side), so each source shows as soon as it answers. A source that fails, times out or
// has no key just adds nothing (Promise.allSettled); only when every source is done and the
// sum is empty does the caller fall back to Search.
import { logger } from '../../utils/logger';
import { edgeBearerToken } from '../../lib/edgeAuth';
import { planSocial, type SocialSource } from './socialQuery';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
// Monid takes ~17 s; the edge function gives up at 28 s, so 32 s here is only a safety net.
export const SOURCE_TIMEOUT_MS = 32_000;

export interface SocialResult {
  id: string; // `${platform}:${platform id}` — the same video from two sources keeps one card
  platform: 'tiktok' | 'instagram' | 'youtube' | 'reddit';
  type: 'video' | 'post' | 'thread';
  title: string;
  author?: string;
  url: string;
  thumbnail?: string;
  embedUrl?: string;
  excerpt?: string;
  community?: string;
  views?: number;
  likes?: number;
  score?: number;
  comments?: number;
  durationSec?: number;
  durationText?: string;
  publishedAt?: string;
  publishedText?: string;
  source: 'oriane' | 'monid';
}

// Same question, same source → the earlier answer (this tab's life). The edge caches too.
const memo = new Map<string, Promise<SocialResult[]>>();

async function fetchSource(source: SocialSource, terms: string, platforms: string[]): Promise<SocialResult[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SOURCE_TIMEOUT_MS);
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/social-search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await edgeBearerToken()}` },
      body: JSON.stringify({ source, terms, platforms }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return Array.isArray(data?.results) ? (data.results as SocialResult[]) : [];
  } finally {
    clearTimeout(timer);
  }
}

export function searchSocialSource(source: SocialSource, terms: string, platforms: string[]): Promise<SocialResult[]> {
  const key = `${source}|${terms.toLowerCase()}|${platforms.join(',')}`;
  let pending = memo.get(key);
  if (!pending) {
    pending = fetchSource(source, terms, platforms).catch((error) => {
      memo.delete(key); // a failure is not remembered: the next visit tries again
      logger.warn('Social: source failed', { source, error: error instanceof Error ? error.message : String(error) });
      return [];
    });
    memo.set(key, pending);
  }
  return pending;
}

// Videos first (the page leads with them), then threads; a duplicate id keeps its first card.
export function mergeSocial(current: SocialResult[], incoming: SocialResult[]): SocialResult[] {
  const seen = new Set(current.map((r) => r.id));
  const merged = [...current, ...incoming.filter((r) => !seen.has(r.id) && seen.add(r.id))];
  const rank = (r: SocialResult) => (r.type === 'thread' ? 1 : 0);
  return merged.map((r, i) => ({ r, i })).sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i).map(({ r }) => r);
}

/** Asks every planned source at once; onUpdate gets the merged results each time one answers. */
export async function runSocialSearch(
  query: string,
  onUpdate: (results: SocialResult[], pending: number) => void,
): Promise<SocialResult[]> {
  const { terms, platforms, sources } = planSocial(query);
  let results: SocialResult[] = [];
  let pending = sources.length;
  await Promise.allSettled(
    sources.map((source) =>
      searchSocialSource(source, terms, platforms).then((found) => {
        results = mergeSocial(results, found);
        pending -= 1;
        onUpdate(results, pending);
      }),
    ),
  );
  return results;
}
