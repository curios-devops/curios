// Social previews for shared arcade games — /arcade/:id.
//
// Humans pass straight through to the SPA (ArcadePage plays the game). Link-preview and search
// crawlers (WhatsApp, X, LinkedIn, Facebook, Googlebot…) get a small page with the game's own Open
// Graph tags: its title, what it is and how to play, and a picture of the game in play (the screen
// its first playtest saw, stored in art.shot; else its painted background; else the Curios card).
// Previews that play GIFs (Discord, Telegram, Slack) get a few seconds of it in play (art.gif)
// instead; WhatsApp, X, Facebook, iMessage… show only a GIF's first frame, so they keep the still.
// Any failure falls back to the SPA.

const CRAWLER_REGEX = /bot|crawler|spider|facebookexternalhit|facebot|embedly|quora link preview|whatsapp|slackbot|telegram|pinterest|discord|vkshare|redditbot|linkedinbot|twitterbot|googlebot|bingbot|applebot|duckduckbot|yandex|gptbot|perplexitybot|claudebot|validator/i;
const ANIMATES = /discordbot|telegrambot|slackbot/i;
const SITE = 'https://curiosai.com';
const FALLBACK_IMAGE = `${SITE}/curios-og-image-1200x627.png`;
const SUPABASE_URL = Deno.env.get('VITE_SUPABASE_URL') || 'https://gpfccicfqynahflehpqo.supabase.co';
const SUPABASE_ANON_KEY = Deno.env.get('VITE_SUPABASE_ANON_KEY') || '';

const esc = (text = '') =>
  String(text).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c] || c));

export function buildPage(g, id, animated = false) {
  const title = `${g.title || 'Arcade game'} · Curios Arcade`;
  // how_to is in the creator's language: no fixed English sentence beside it, only the inspiration.
  const full = [g.inspired_by ? `🕹️ ${g.inspired_by}.` : '🕹️', g.how_to].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  const description = full.length > 200 ? `${full.slice(0, 197)}…` : full;
  const url = `${SITE}/arcade/${id}`;
  const image = (g.art && ((animated && g.art.gif) || g.art.shot || g.art.bg)) || FALLBACK_IMAGE;
  return `<!doctype html><html><head><meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website"><meta property="og:site_name" content="CuriosAI">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}"><meta property="og:image" content="${esc(image)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}"><meta name="twitter:image" content="${esc(image)}">
</head><body><h1>${esc(g.title || 'Arcade game')}</h1><p>${esc(full)}</p><p><a href="${url}">Play on CuriosAI</a></p></body></html>`;
}

export default async (request, context) => {
  try {
    const id = new URL(request.url).pathname.replace(/^\/arcade\//, '').split('/')[0];
    const agent = request.headers.get('user-agent') || '';
    const isCrawler = CRAWLER_REGEX.test(agent);
    if (!isCrawler || !/^[0-9a-f-]{36}$/i.test(id) || !SUPABASE_ANON_KEY) return context.next();
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/arcade_games?id=eq.${id}&select=title,inspired_by,how_to,art&limit=1`,
      { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } },
    );
    const game = res.ok ? (await res.json())[0] : null;
    if (!game) return context.next();
    return new Response(buildPage(game, id, ANIMATES.test(agent)), {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=600', Vary: 'User-Agent' },
    });
  } catch {
    return context.next();
  }
};

export const config = { path: '/arcade/*' };
