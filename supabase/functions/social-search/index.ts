// Social search proxy: the keys stay server-side. One request = one source, so the Social page
// shows each source as soon as it answers (Oriane ~1 s, Monid ~17 s):
//   videos → Oriane POST /rest/contents/search (TikTok, Instagram, YouTube; matches the words
//            in the caption, the spoken transcript or the text on screen). projection=basic
//            costs 2 credits per row; an empty answer is free.
//   reddit → Monid POST /v1/run litescrape /reddit/search ($0.00015 per call)
//   youtube→ Monid POST /v1/run litescrape /youtube/search ($0.00015 per call)
// Field names come from Oriane's OpenAPI (connect.oriane.xyz/rest/docs-json) and Monid's
// /v1/inspect, both checked against live answers on 2026-12-17.
// A missing key, an error or a timeout answers { results: [] }: the page then falls back to Search.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

type Source = "videos" | "reddit" | "youtube";
type Platform = "tiktok" | "instagram" | "youtube";

interface SocialResult {
  id: string;
  platform: "tiktok" | "instagram" | "youtube" | "reddit";
  type: "video" | "post" | "thread";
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
  source: "oriane" | "monid";
}

const ORIANE_LIMIT = 12;
const REDDIT_LIMIT = 10;
const ORIANE_TIMEOUT_MS = 8_000;
const MONID_DEADLINE_MS = 28_000;
const CACHE_TTL_MS = 15 * 60_000;
const cache = new Map<string, { at: number; body: unknown }>();

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const clip = (s: string | undefined, n: number) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s);

// ---------- Oriane ----------
function orianeLinks(platform: string, platformType: string | undefined, id: string, handle?: string) {
  if (platform === "youtube") {
    return {
      url: platformType === "short" ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`,
      embedUrl: `https://www.youtube.com/embed/${id}`,
    };
  }
  if (platform === "tiktok") {
    return { url: `https://www.tiktok.com/@${handle ?? "_"}/video/${id}`, embedUrl: `https://www.tiktok.com/embed/v2/${id}` };
  }
  const kind = platformType === "reel" ? "reel" : "p";
  return { url: `https://www.instagram.com/${kind}/${id}/`, embedUrl: `https://www.instagram.com/${kind}/${id}/embed` };
}

// deno-lint-ignore no-explicit-any
function mapOriane(r: any): SocialResult | null {
  const platform = str(r?.platform);
  const pid = str(r?.platformId);
  if (!pid || (platform !== "tiktok" && platform !== "instagram" && platform !== "youtube")) return null;
  const caption = str(r.caption);
  const title = str(r.title) ?? clip(caption?.split("\n")[0], 140);
  if (!title) return null;
  const handle = str(r.profileHandle);
  const isVideo = r.format === "video";
  return {
    id: `${platform}:${pid}`,
    platform,
    type: isVideo ? "video" : "post",
    title,
    author: str(r.profileDisplayName) ?? handle,
    ...orianeLinks(platform, str(r.platformType), pid, handle),
    thumbnail: str(r.thumbnailMediaUrl),
    excerpt: str(r.title) ? clip(caption, 280) : undefined,
    views: num(r.viewsCount),
    likes: num(r.likesCount),
    comments: num(r.commentsCount),
    durationSec: num(r.media?.[0]?.duration),
    publishedAt: str(r.publishedAt),
    source: "oriane",
  };
}

async function searchOriane(key: string, terms: string, platforms: Platform[]) {
  const words = { includesFuzzy: { values: [terms] } };
  const body = {
    operator: "and",
    ...(platforms.length ? { filters: { platform: { includes: platforms } } } : {}),
    // The words may be spoken, written on screen or in the caption.
    queries: [{ operator: "or", filters: { transcript: words, onScreenText: words, caption: words } }],
  };
  const params = new URLSearchParams({ projection: "basic", limit: String(ORIANE_LIMIT), sort: "transcriptRelevance,interactionsCount" });
  const res = await fetch(`https://connect.oriane.xyz/rest/contents/search?${params}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(ORIANE_TIMEOUT_MS),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok && res.status !== 206) throw new Error(`oriane ${res.status} ${data?.error?.code ?? ""}`);
  const rows = Array.isArray(data?.data?.results) ? data.data.results : [];
  return {
    results: rows.map(mapOriane).filter(Boolean) as SocialResult[],
    cost: { credits: num(data?.metadata?.creditsConsumed) ?? null },
  };
}

// ---------- Monid ----------
async function monidRun(key: string, endpoint: string, queryParams: Record<string, unknown>) {
  const started = Date.now();
  const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  const left = () => Math.max(1, MONID_DEADLINE_MS - (Date.now() - started));
  let res = await fetch("https://api.monid.ai/v1/run", {
    method: "POST",
    headers,
    body: JSON.stringify({ provider: "litescrape", endpoint, input: { queryParams } }),
    signal: AbortSignal.timeout(left()),
  });
  let data = await res.json().catch(() => null);
  // 202 = still running: poll the run until it ends or the deadline passes.
  while (res.status === 202 && data?.runId && left() > 1500) {
    await new Promise((r) => setTimeout(r, 1500));
    res = await fetch(`https://api.monid.ai/v1/runs/${data.runId}`, { headers, signal: AbortSignal.timeout(left()) });
    data = await res.json().catch(() => null);
    if (data?.status !== "RUNNING") break;
  }
  if (!res.ok || data?.status !== "COMPLETED" || data?.providerResponse?.httpStatus !== 200) {
    throw new Error(`monid ${res.status} ${data?.status ?? ""} ${data?.providerResponse?.httpStatus ?? ""}`);
  }
  return { output: data.output, cost: { usd: num(data?.price?.amount?.value) ?? null } };
}

const stripHtml = (html?: string) =>
  html?.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim() || undefined;

// deno-lint-ignore no-explicit-any
function mapReddit(p: any): SocialResult | null {
  const id = str(p?.id);
  const title = str(p?.title);
  const url = str(p?.link);
  if (!id || !title || !url || p.nsfw === true) return null;
  return {
    id: `reddit:${id}`,
    platform: "reddit",
    type: "thread",
    title,
    author: str(p.author)?.replace(/^\/?u\//, "u/"),
    url,
    community: str(p.subreddit) ? `r/${p.subreddit}` : undefined,
    excerpt: clip(stripHtml(str(p.content_html)), 280),
    score: num(p.score),
    comments: num(p.num_comments),
    publishedAt: str(p.published_at),
    source: "monid",
  };
}

const parseCount = (v: unknown) => {
  if (typeof v === "number") return v;
  const digits = typeof v === "string" ? v.replace(/[^\d]/g, "") : "";
  return digits ? Number(digits) : undefined;
};

// deno-lint-ignore no-explicit-any
function mapYoutube(v: any): SocialResult | null {
  const id = str(v?.video_id);
  const title = str(v?.title);
  if (!id || !title) return null;
  return {
    id: `youtube:${id}`,
    platform: "youtube",
    type: "video",
    title,
    author: str(v.channel?.name),
    url: str(v.link) ?? `https://www.youtube.com/watch?v=${id}`,
    embedUrl: `https://www.youtube.com/embed/${id}`,
    thumbnail: str(v.thumbnail),
    excerpt: clip(str(v.description), 280),
    views: parseCount(v.views),
    durationText: str(v.length),
    publishedText: str(v.published_date),
    source: "monid",
  };
}

async function searchReddit(key: string, terms: string) {
  const { output, cost } = await monidRun(key, "/reddit/search", { q: terms, limit: REDDIT_LIMIT, sort: "relevance", time: "year", timeout: 20 });
  const posts = Array.isArray(output?.posts) ? output.posts : [];
  return { results: posts.map(mapReddit).filter(Boolean) as SocialResult[], cost };
}

async function searchYoutube(key: string, terms: string) {
  const { output, cost } = await monidRun(key, "/youtube/search", { q: terms, type: "video", timeout: 20 });
  const videos = Array.isArray(output?.video_results) ? output.video_results.slice(0, 12) : [];
  return { results: videos.map(mapYoutube).filter(Boolean) as SocialResult[], cost };
}

// @ts-ignore Deno global
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const body = await req.json().catch(() => null);
  const source = body?.source as Source;
  const terms = typeof body?.terms === "string" ? body.terms.trim().slice(0, 200) : "";
  const platforms = (Array.isArray(body?.platforms) ? body.platforms : [])
    .filter((p: unknown): p is Platform => p === "tiktok" || p === "instagram" || p === "youtube");
  if (!terms || !["videos", "reddit", "youtube"].includes(source)) return json({ error: "terms and source are required" }, 400);

  const cacheKey = `${source}|${terms.toLowerCase()}|${platforms.sort().join(",")}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return json({ ...(hit.body as object), cached: true });

  // @ts-ignore Deno global
  const key = Deno.env.get(source === "videos" ? "ORIANE_API_KEY" : "MONID_API_KEY");
  if (!key) {
    console.warn(`social-search: ${source} disabled (no key)`);
    return json({ source, results: [], disabled: true });
  }

  const started = Date.now();
  try {
    const { results, cost } = source === "videos"
      ? await searchOriane(key, terms, platforms)
      : source === "reddit" ? await searchReddit(key, terms) : await searchYoutube(key, terms);
    const out = { source, provider: source === "videos" ? "oriane" : "monid", results, ms: Date.now() - started, cost };
    console.log("social-search", JSON.stringify({ source, provider: out.provider, count: results.length, ms: out.ms, cost }));
    if (cache.size > 300) cache.delete(cache.keys().next().value as string);
    cache.set(cacheKey, { at: Date.now(), body: out });
    return json(out);
  } catch (err) {
    console.warn("social-search failed", source, err instanceof Error ? err.message : String(err), `${Date.now() - started}ms`);
    return json({ source, results: [], failed: true });
  }
});
