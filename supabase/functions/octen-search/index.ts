// Octen web search proxy (docs.octen.ai/api-reference/search). The browser can't hold
// the key, so this function calls api.octen.ai server-side and returns Octen's JSON.
// Mirrors exa-search. Octen filters by language (ISO 639-1); it has no country filter.
// include_images returns each page's own images (cover_image / images), which the
// image carousel uses so images and sources come from the same pages.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

// @ts-ignore
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { query, count = 20, language, includeImages = false } = await req.json()

    if (!query || typeof query !== 'string' || !query.trim()) {
      return json({ error: 'Query parameter is required' }, 400)
    }

    // @ts-ignore
    const OCTEN_API_KEY = Deno.env.get('OCTEN_API_KEY')
    if (!OCTEN_API_KEY) {
      console.error('❌ OCTEN_API_KEY environment variable not set');
      return json({ error: 'Octen API key not configured. Please set OCTEN_API_KEY.' }, 500)
    }

    const lang = typeof language === 'string' && /^[a-z]{2}$/.test(language) ? language : null

    const res = await fetch('https://api.octen.ai/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': OCTEN_API_KEY },
      body: JSON.stringify({
        query: query.trim().slice(0, 500),
        count: Math.min(Math.max(Number(count) || 20, 1), 20),
        ...(lang ? { language: [lang] } : {}),
        highlight: { enable: true },
        include_images: includeImages === true,
        safesearch: 'strict',
        timeout: 10,
      }),
    })

    if (!res.ok) {
      const errorText = await res.text()
      console.error('Octen API error:', res.status, errorText.slice(0, 300))
      return json({ error: `Octen API error: ${res.status}` }, res.status)
    }

    const data = await res.json()
    if (data?.code && data.code !== 0 && data.code !== 200) {
      console.error('Octen API error code:', data.code, data.msg)
      return json({ error: `Octen API error: ${data.code}` }, 502)
    }
    return json({ results: data?.data?.results ?? [] })
  } catch (error) {
    console.error('Error in octen-search:', error)
    return json({ error: 'Internal server error' }, 500)
  }
})
