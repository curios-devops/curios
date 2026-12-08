// Supabase Edge Function for SERP API Google News
// This function handles SERP API calls server-side to keep API key secure

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-requested-with',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

interface GoogleNewsRequest {
  query?: string // Optional search query, defaults to general news
  language?: string // ISO 639-1 (the reader's language), e.g. "es"
  country?: string // ISO 3166-1 alpha-2 (the reader's country), e.g. "es"
}

// Explore shows local news first: the reader's language and country; with fewer than MIN_LOCAL
// articles, the language anywhere; still fewer, no filters. One SerpAPI call at a time, only as
// many as needed, stopping at the first error (quota / rate limit), and each answer cached for
// CACHE_MS while this instance lives, so reloads don't spend the monthly quota.
const MIN_LOCAL = 10
const CACHE_MS = 30 * 60 * 1000
const cache = new Map<string, { at: number; articles: NewsArticle[] }>()
const code = (v: unknown, len: number) => (typeof v === 'string' && new RegExp(`^[a-z]{${len}}$`).test(v.toLowerCase()) ? v.toLowerCase() : '')

interface NewsArticle {
  title: string
  link: string
  snippet: string
  date: string
  source: string
  thumbnail?: string
}

interface SerpApiNewsResult {
  title?: string
  link?: string
  snippet?: string
  date?: string
  source?: {
    name?: string
  }
  thumbnail?: string
  image_url?: string
}

interface SerpApiResponse {
  news_results?: SerpApiNewsResult[]
  search_information?: {
    status?: string
  }
}

Deno.serve(async (req: Request) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    console.log('📰 [GOOGLE NEWS] Edge Function called')

    // Get SERP API key from environment. News has its own key/account
    // (SERPAPI_NEWS_API_KEY) so Explore doesn't burn the main key's quota;
    // the old shared key stays as fallback.
    const serpApiKey = Deno.env.get('SERPAPI_NEWS_API_KEY') || Deno.env.get('SERPAPI_API_KEY')
    if (!serpApiKey) {
      console.error('❌ [GOOGLE NEWS] No SerpAPI key is set')
      return new Response(
        JSON.stringify({
          success: false,
          error: 'News service is not configured'
        }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Parse request - support both GET (no body) and POST (with body)
    let language = ''
    let country = ''
    let query = 'technology' // Default query
    if (req.method === 'POST') {
      try {
        const body = await req.json() as GoogleNewsRequest
        if (body.query) {
          query = body.query
        }
        language = code(body.language, 2)
        country = code(body.country, 2)
      } catch (_e) {
        // If JSON parsing fails, use default
        console.log('⚠️ [GOOGLE NEWS] Could not parse request body, using default query')
      }
    }

    console.log(`📰 [GOOGLE NEWS] Fetching news for query: ${query} (${language || '-'}/${country || '-'})`)

    // null = SerpAPI failed (quota, rate limit, down): stop widening.
    const fetchNews = async (hl: string, gl: string): Promise<NewsArticle[] | null> => {
      const key = `${query}|${hl}|${gl}`
      const hit = cache.get(key)
      if (hit && Date.now() - hit.at < CACHE_MS) return hit.articles
      const serpApiUrl = new URL('https://serpapi.com/search')
      serpApiUrl.searchParams.append('engine', 'google_news')
      serpApiUrl.searchParams.append('q', query)
      if (hl) serpApiUrl.searchParams.append('hl', hl)
      if (gl) serpApiUrl.searchParams.append('gl', gl)
      serpApiUrl.searchParams.append('api_key', serpApiKey)
      try {
        const response = await fetch(serpApiUrl.toString(), { signal: AbortSignal.timeout(30000) })
        if (!response.ok) {
          console.error(`❌ [GOOGLE NEWS] SERP API error: ${response.status} ${response.statusText}`)
          return null
        }
        const data = await response.json() as SerpApiResponse
        const articles: NewsArticle[] = (data.news_results || []).map(item => ({
          title: item.title || '',
          link: item.link || '',
          snippet: item.snippet || '',
          date: item.date || '',
          source: item.source?.name || 'Unknown',
          thumbnail: item.thumbnail || item.image_url,
        }))
        cache.set(key, { at: Date.now(), articles })
        return articles
      } catch (e) {
        console.error('❌ [GOOGLE NEWS] SERP API call failed:', e)
        return null
      }
    }

    const steps: [string, string][] = [
      ...(language && country ? [[language, country] as [string, string]] : []),
      ...(language ? [[language, ''] as [string, string]] : []),
      ['', ''],
    ]
    const seen = new Set<string>()
    const articles: NewsArticle[] = []
    let failed = false
    for (const [hl, gl] of steps) {
      const found = await fetchNews(hl, gl)
      if (!found) { failed = true; break }
      for (const a of found) {
        if (a.link && !seen.has(a.link)) { seen.add(a.link); articles.push(a) }
      }
      if (articles.length >= MIN_LOCAL) break
    }
    console.log(`✅ [GOOGLE NEWS] Returning ${articles.length} articles`)

    if (failed && articles.length === 0) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'The news service is not available right now — please try again later.'
        }),
        {
          status: 503,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    const result = {
      success: true,
      data: {
        articles,
        query,
      }
    }

    return new Response(
      JSON.stringify(result),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )

  } catch (error) {
    console.error('❌ [GOOGLE NEWS] Error:', error)

    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error occurred'
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )
  }
})
