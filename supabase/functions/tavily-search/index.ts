// Tavily web search proxy. Keeps TAVILY_API_KEY server-side (it used to ship in the
// browser bundle as VITE_TAVILY_API_KEY) and returns Tavily's raw JSON. Mirrors exa-search.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// @ts-ignore
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Optional: topic ("news"), includeDomains (e.g. ["youtube.com"] for videos),
    // maxResults (≤ 20, Tavily's max), country (lower-case name, e.g. "chile": boosts that
    // country; Tavily allows it only on the general topic and has no language filter).
    const { query, searchDepth = 'basic', topic, includeDomains, maxResults = 10, country } = await req.json()

    if (!query || typeof query !== 'string' || !query.trim()) {
      return new Response(
        JSON.stringify({ error: 'Query parameter is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // @ts-ignore
    const TAVILY_API_KEY = Deno.env.get('TAVILY_API_KEY')
    if (!TAVILY_API_KEY) {
      console.error('❌ TAVILY_API_KEY environment variable not set');
      return new Response(
        JSON.stringify({ error: 'Tavily API key not configured. Please set TAVILY_API_KEY.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const countryOk = topic !== 'news' && typeof country === 'string' && /^[a-z ]{2,40}$/.test(country)
    const callTavily = (withCountry: boolean) => fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: TAVILY_API_KEY,
        query: query.trim(),
        search_depth: searchDepth === 'advanced' ? 'advanced' : 'basic', // advanced costs more
        max_results: Math.min(Math.max(Number(maxResults) || 10, 1), 20),
        ...(topic === 'news' ? { topic: 'news' } : {}),
        ...(withCountry ? { country } : {}),
        ...(Array.isArray(includeDomains) && includeDomains.length ? { include_domains: includeDomains.slice(0, 5) } : {}),
        include_images: true,
        include_image_descriptions: true,
        include_answer: false,
        chunks_per_source: 1,
      }),
    })
    let tavilyResponse = await callTavily(countryOk)
    // A country name Tavily doesn't list is a 400: search again without it.
    if (countryOk && tavilyResponse.status === 400) tavilyResponse = await callTavily(false)

    if (!tavilyResponse.ok) {
      const errorText = await tavilyResponse.text()
      console.error('Tavily API error:', tavilyResponse.status, errorText)
      return new Response(
        JSON.stringify({ error: `Tavily API error: ${tavilyResponse.status}`, details: errorText }),
        { status: tavilyResponse.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const tavilyData = await tavilyResponse.json()
    return new Response(
      JSON.stringify(tavilyData),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    console.error('Error in tavily-search:', error)
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
