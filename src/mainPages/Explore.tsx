import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAccentColor } from '../hooks/useAccentColor.ts';
import { useLanguage } from '../contexts/LanguageContext.tsx';
import { formatNewsDate } from '../utils/formatNewsDate.ts';
import { edgeBearerToken } from '../lib/edgeAuth';
import { readerGeo } from '../utils/readerGeo';

// One news fetch per language and country every 15 minutes in a tab: SerpAPI's quota is small.
const NEWS_CACHE_MS = 15 * 60 * 1000;

interface NewsArticle {
  title: string;
  link: string;
  snippet: string;
  date: string;
  source: string;
  thumbnail?: string;
}

export default function Explore() {
  const navigate = useNavigate();
  const accentColors = useAccentColor();
  const { currentLanguage } = useLanguage();
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Localized, human-friendly date (e.g. "26 de junio") instead of an ISO/intl string.
  const formatPublishedDate = (dateString: string): string =>
    formatNewsDate(dateString, currentLanguage.code);

  useEffect(() => {
    fetchNews();
  }, [currentLanguage.code]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchNews = async () => {
    try {
      setLoading(true);
      setError(null);

      const GOOGLE_NEWS_API_URL = import.meta.env.VITE_GOOGLE_NEWS_API_URL;
      if (!GOOGLE_NEWS_API_URL) {
        throw new Error('Google News API URL not configured. Please check environment variables.');
      }

      // Local news first, in your language: the function widens (country, then language) when
      // there are fewer than 10.
      const language = currentLanguage.code;
      const country = (await readerGeo()).countryCode.toLowerCase();
      const cacheKey = `exploreNews|${language}|${country}`;
      try {
        const cached = JSON.parse(sessionStorage.getItem(cacheKey) || 'null') as { at: number; articles: NewsArticle[] } | null;
        if (cached && Date.now() - cached.at < NEWS_CACHE_MS && cached.articles.length) {
          setArticles(cached.articles);
          return;
        }
      } catch { /* storage blocked or bad entry: fetch */ }

      console.log('[EXPLORE] Fetching news from:', GOOGLE_NEWS_API_URL);

      // Add timeout to detect stuck requests
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000); // 15 second timeout

      try {
        const response = await fetch(GOOGLE_NEWS_API_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            // Send the anon key: the Supabase gateway 401s headerless calls whenever the
            // function is deployed with JWT verification on (its default).
            Authorization: `Bearer ${await edgeBearerToken()}`,
            apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
          },
          body: JSON.stringify({
            query: 'technology', // Default query - can be made dynamic later
            language,
            country,
          }),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        console.log('[EXPLORE] Response status:', response.status);

        if (!response.ok) {
          const errorText = await response.text();
          console.error('[EXPLORE] Error response:', errorText);

          if (response.status === 404) {
            throw new Error('Edge function not found. The google-news edge function needs to be deployed to Supabase.');
          }

          throw new Error(`Failed to fetch news: ${response.status} ${response.statusText}`);
        }

        const result = await response.json();
        console.log('[EXPLORE] Result:', result);

        if (!result.success) {
          throw new Error(result.error || 'Failed to fetch news');
        }

        const newsArticles: NewsArticle[] = (result.data?.articles || []).map((item: any) => ({
          title: item.title || '',
          link: item.link || '',
          snippet: item.snippet || '',
          date: item.date || '',
          source: item.source || 'Unknown',
          thumbnail: item.thumbnail,
        }));

        setArticles(newsArticles);
        try { sessionStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), articles: newsArticles })); } catch { /* storage full or blocked */ }
      } catch (fetchError) {
        clearTimeout(timeoutId);

        if (fetchError instanceof Error && fetchError.name === 'AbortError') {
          throw new Error('Request timeout. The edge function may not be deployed or is taking too long to respond.');
        }
        throw fetchError;
      }
    } catch (err) {
      // Full detail goes to the console; users get one friendly message regardless
      // of the cause (provider quota, function missing, timeout, network).
      console.error('[EXPLORE] Error fetching news:', err);
      setError('The service is not available right now — please try again later.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen transition-colors duration-200"
      style={{
        backgroundColor: 'var(--ui-bg-primary)',
        color: 'var(--ui-text-primary)',
      }}
    >
      <div className="max-w-[1200px] mx-auto px-6 sm:px-8 py-12">
        {/* Header */}
        <div className="mb-12">
          <h1
            className="leading-tight transition-opacity duration-300 mb-3"
            style={{
              color: 'var(--ui-text-primary)',
              fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
              fontWeight: '600',
              letterSpacing: '-0.02em',
              fontSize: 'clamp(28px, 4vw, 48px)',
            }}
          >
            Explore
          </h1>
          <p
            style={{
              color: 'var(--ui-text-secondary)',
              fontSize: '18px',
              fontWeight: '400',
              letterSpacing: '-0.01em',
            }}
          >
            Discover trending topics and latest news
          </p>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="flex flex-col items-center justify-center py-20">
            <div
              className="w-16 h-16 border-4 rounded-full animate-spin mb-4"
              style={{
                borderColor: `${accentColors.primary}20`,
                borderTopColor: accentColors.primary,
                borderWidth: '4px',
              }}
            />
            <p
              style={{
                color: 'var(--ui-text-primary)',
                fontSize: '17px',
                fontWeight: '500',
              }}
            >
              Loading news...
            </p>
            <p
              style={{
                color: 'var(--ui-text-tertiary)',
                fontSize: '14px',
                marginTop: '8px',
              }}
            >
              Fetching latest articles
            </p>
          </div>
        )}

        {/* Error State */}
        {error && (
          <div
            className="rounded-xl p-6 mb-8"
            style={{
              backgroundColor: 'var(--ui-bg-secondary)',
              border: '1px solid var(--ui-border-default)',
            }}
          >
            <p style={{ color: 'var(--ui-text-primary)', fontSize: '15px' }}>
              {error}
            </p>
            <button
              onClick={() => navigate('/')}
              className="mt-4 px-4 py-2 rounded-lg transition-all"
              style={{
                backgroundColor: accentColors.primary,
                color: 'var(--ui-text-on-accent)',
                fontSize: '14px',
                fontWeight: '500',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = accentColors.hover;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = accentColors.primary;
              }}
            >
              OK
            </button>
          </div>
        )}

        {/* News Grid */}
        {!loading && !error && articles.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {articles.map((article, index) => (
              <div
                key={index}
                onClick={() => {
                  // Pass related articles (all other articles except this one)
                  const relatedArticles = articles.filter((_, i) => i !== index).slice(0, 4);
                  navigate(`/explore/${encodeURIComponent(article.title)}`, {
                    state: { article, relatedArticles },
                  });
                }}
                className="group block rounded-xl overflow-hidden transition-all duration-200 cursor-pointer"
                style={{
                  backgroundColor: 'var(--ui-bg-secondary)',
                  border: '1px solid var(--ui-border-default)',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = accentColors.primary;
                  e.currentTarget.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.1)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'var(--ui-border-default)';
                  e.currentTarget.style.boxShadow = 'none';
                }}
              >
                {/* Featured Article (first one) - Image on Right */}
                {index === 0 && article.thumbnail ? (
                  <div className="flex flex-col sm:flex-row">
                    <div className="flex-1 p-6">
                      <div className="flex items-center gap-2 mb-3">
                        <span
                          style={{
                            color: 'var(--ui-text-tertiary)',
                            fontSize: '13px',
                            fontWeight: '500',
                          }}
                        >
                          {article.source}
                        </span>
                        <span
                          style={{
                            color: 'var(--ui-text-tertiary)',
                            fontSize: '13px',
                          }}
                        >
                          •
                        </span>
                        <span
                          style={{
                            color: 'var(--ui-text-tertiary)',
                            fontSize: '13px',
                          }}
                        >
                          {formatPublishedDate(article.date)}
                        </span>
                      </div>
                      <h3
                        className="mb-3 group-hover:opacity-80 transition-opacity"
                        style={{
                          color: 'var(--ui-text-primary)',
                          fontSize: '20px',
                          fontWeight: '600',
                          lineHeight: '1.4',
                          letterSpacing: '-0.01em',
                        }}
                      >
                        {article.title}
                      </h3>
                      <p
                        style={{
                          color: 'var(--ui-text-secondary)',
                          fontSize: '15px',
                          lineHeight: '1.6',
                        }}
                      >
                        {article.snippet}
                      </p>
                    </div>
                    <div className="sm:w-48 sm:flex-shrink-0">
                      <img
                        src={article.thumbnail}
                        alt={article.title}
                        className="w-full h-48 sm:h-full object-cover"
                        style={{ minHeight: '200px' }}
                        onError={(e) => {
                          // Hide image if it fails to load (403, CORS, etc.)
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    </div>
                  </div>
                ) : (
                  /* Regular Articles - Image on Top */
                  <>
                    {article.thumbnail && (
                      <div className="aspect-video w-full overflow-hidden">
                        <img
                          src={article.thumbnail}
                          alt={article.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          onError={(e) => {
                            // Hide image container if it fails to load (403, CORS, etc.)
                            const container = e.currentTarget.parentElement;
                            if (container) container.style.display = 'none';
                          }}
                        />
                      </div>
                    )}
                    <div className="p-6">
                      <div className="flex items-center gap-2 mb-3">
                        <span
                          style={{
                            color: 'var(--ui-text-tertiary)',
                            fontSize: '13px',
                            fontWeight: '500',
                          }}
                        >
                          {article.source}
                        </span>
                        <span
                          style={{
                            color: 'var(--ui-text-tertiary)',
                            fontSize: '13px',
                          }}
                        >
                          •
                        </span>
                        <span
                          style={{
                            color: 'var(--ui-text-tertiary)',
                            fontSize: '13px',
                          }}
                        >
                          {formatPublishedDate(article.date)}
                        </span>
                      </div>
                      <h3
                        className="mb-3 group-hover:opacity-80 transition-opacity"
                        style={{
                          color: 'var(--ui-text-primary)',
                          fontSize: '18px',
                          fontWeight: '600',
                          lineHeight: '1.4',
                          letterSpacing: '-0.01em',
                        }}
                      >
                        {article.title}
                      </h3>
                      <p
                        style={{
                          color: 'var(--ui-text-secondary)',
                          fontSize: '14px',
                          lineHeight: '1.6',
                        }}
                      >
                        {article.snippet}
                      </p>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && articles.length === 0 && (
          <div className="text-center py-20">
            <p style={{ color: 'var(--ui-text-secondary)', fontSize: '15px' }}>
              No news available at the moment
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
