import { useState, useEffect, ReactNode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider } from './components/auth/AuthContext.tsx';
import App from './App.tsx';
import Home from './mainPages/Home.tsx'; // Keep Home page eager loaded as it's the landing page
import OfflineError from './components/OfflineError.tsx'; // eager: must render when chunks fail

// Resilient lazy(): a dynamic import can fail on flaky/lost connectivity ("Importing a module
// script failed") or — more commonly — because a new deploy replaced the hashed chunk this
// tab was referencing (the old chunk 404s and the SPA fallback serves index.html, tripping a
// MIME error). Retry once for transient blips; if it still fails, force a one-time full reload
// to fetch the fresh index.html + current chunks. Guarded so we never loop.
function lazyRetry(importer: Parameters<typeof lazy>[0]) {
  return lazy(async () => {
    try {
      return await importer();
    } catch {
      try {
        await new Promise((resolve) => setTimeout(resolve, 500));
        return await importer();
      } catch (err) {
        const KEY = 'chunkReloadAt';
        const last = Number(sessionStorage.getItem(KEY) || 0);
        // Only reload if we haven't already tried in the last 10s (stale deploy),
        // otherwise fall through to the router's errorElement (genuine failure).
        if (Date.now() - last > 10_000) {
          sessionStorage.setItem(KEY, String(Date.now()));
          globalThis.location.reload();
          return await new Promise<never>(() => {}); // hold Suspense until reload
        }
        throw err;
      }
    }
  });
}
import { logger } from './utils/logger.ts';
import './index.css';
import { applyThemeColors, type AccentColor } from './config/themeColors';
import { appSettings } from './config/appSettings.ts';
import { PRESET_IDS, RETIRED_THEMES } from './config/themePresets.ts';

// Dev only: /?reset=1 wipes this browser's app data (guest credits, session, "known user")
// and reloads clean — "start the day" in the VS Code preview. Never shipped to production.
if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('reset') === '1') {
  try { localStorage.clear(); sessionStorage.clear(); } catch { /* storage blocked */ }
  window.location.replace(window.location.pathname);
}

// Dev only: #dev_session=… (from the local phone-frame server's "Dev login") signs in without
// Google, which refuses to run inside the VS Code preview. Nothing changes in production auth.
if (import.meta.env.DEV && window.location.hash.startsWith('#dev_session=')) {
  try {
    const { access_token, refresh_token } = JSON.parse(atob(decodeURIComponent(window.location.hash.slice('#dev_session='.length))));
    history.replaceState(null, '', window.location.pathname);
    void import('./lib/supabase.ts').then(({ supabase }) => supabase.auth.setSession({ access_token, refresh_token }));
  } catch { /* malformed: ignore */ }
}

// Apply theme synchronously before React renders — prevents black flash on load
(function applyInitialTheme() {
  const stored = localStorage.getItem('theme') || appSettings.theme.default;
  // Mirrors ThemeContext.tsx's getInitialAccentColor (same 'accentTheme' key and
  // app-settings default); this runs pre-hydration to avoid a flash of the
  // wrong accent, ThemeContext.tsx is the source of truth once React mounts.
  const accent = localStorage.getItem('accentTheme');
  const named = accent && RETIRED_THEMES[accent] ? RETIRED_THEMES[accent] : accent;
  const safeAccent = (named && PRESET_IDS.includes(named as AccentColor) ? named : appSettings.themes.default) as AccentColor;
  const effectiveTheme: 'light' | 'dark' =
    stored === 'system'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
      : stored === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', effectiveTheme);
  applyThemeColors(effectiveTheme, safeAccent);
})();

// Lazy load page components from their respective service directories
// Fast Search is now the primary "Search" and lives under services/search.
const FastSearchResults = lazyRetry(() => import('./services/search/pages/FastSearchResults.tsx'));
const CharacterResults = lazyRetry(() => import('./services/character/pages/CharacterResults.tsx'));
// Stories — regular workflow. Pro research was removed.
const StoriesResults = lazyRetry(() => import('./services/stories/pages/StoriesResults.tsx'));
const MovieResults = lazyRetry(() => import('./services/movie/pages/MovieResults.tsx'));
const MovieFactPage = lazyRetry(() => import('./services/movie/pages/MovieFactPage.tsx'));

// Movie 🍿 (movie=1 from Home) gets the film fact sheet; other questions keep the Video page.
function MovieRoute() {
  const { search } = useLocation();
  return new URLSearchParams(search).get('movie') === '1' ? <MovieFactPage /> : <MovieResults />;
}
// Games 🎮: game fact sheet; queries that don't name a game fall back to the games list inside it.
const GameFactPage = lazyRetry(() => import('./services/games/pages/GameFactPage.tsx'));
const MusicFactPage = lazyRetry(() => import('./services/music/pages/MusicFactPage.tsx'));
const MapsPage = lazyRetry(() => import('./services/maps/pages/MapsPage.tsx'));
const SongPage = lazyRetry(() => import('./services/music/song/SongPage.tsx'));
const ExplainSongPage = lazyRetry(() => import('./services/music/song/ExplainSongPage.tsx'));
const TelePage = lazyRetry(() => import('./services/telemetry/TelePage.tsx'));
const AnimationRenderPage = lazyRetry(() => import('./services/movie/animation/RenderPage.tsx'));
// Curios Arcade: a shared AI-made mini game.
const ArcadePage = lazyRetry(() => import('./services/games/arcade/ArcadePage.tsx'));
// "Made with AI": the community's movies, songs, games and stories.
const ArcadeCatalog = lazyRetry(() => import('./services/games/arcade/ArcadeCatalog.tsx'));
const MovieSharePage = lazyRetry(() => import('./services/movie/pages/MovieSharePage.tsx'));
const Explore = lazyRetry(() => import('./mainPages/Explore.tsx'));
const ArticleDetail = lazyRetry(() => import('./mainPages/ArticleDetail.tsx'));
// Curiosity Engine — Space + Share + Feed
const NodeSharePage = lazyRetry(() => import('./services/space/pages/NodeSharePage.tsx'));
const SpacePage = lazyRetry(() => import('./services/space/pages/SpacePage.tsx'));
const HistoryPage = lazyRetry(() => import('./services/space/pages/HistoryPage.tsx'));
const FeedPage = lazyRetry(() => import('./services/space/pages/FeedPage.tsx'));
const TopicPage = lazyRetry(() => import('./services/space/pages/TopicPage.tsx'));
const Library = lazyRetry(() => import('./mainPages/Library.tsx'));
const Settings = lazyRetry(() => import('./mainPages/Settings.tsx'));
const TestPage = import.meta.env.DEV ? lazyRetry(() => import('./pages/test.tsx')) : null;
const ImageTest = import.meta.env.DEV ? lazyRetry(() => import('./pages/ImageTest.tsx')) : null;
const SerpApiTest = import.meta.env.DEV ? lazyRetry(() => import('./pages/SerpApiTest')) : null;
const ReverseImageVsTest = import.meta.env.DEV ? lazyRetry(() => import('./pages/ReverseImageVsTest')) : null;
// Phase6TestPage removed - obsolete chunk rendering test
const Policies = lazyRetry(() => import('./mainPages/Policies.tsx'));
const AuthCallback = lazyRetry(() => import('./components/auth/AuthCallback.tsx'));
const SubscriptionSuccess = lazyRetry(() => import('./mainPages/SubscriptionSuccess.tsx'));

// Loading component for lazy loaded routes
const PageLoader = () => (
  <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: 'var(--background)' }}>
    <div className="flex flex-col items-center gap-4">
      <div className="w-8 h-8 border-2 border-t-transparent rounded-full animate-spin" style={{ borderColor: 'var(--accent-primary)', borderTopColor: 'transparent' }}></div>
      <p className="text-sm" style={{ color: 'var(--ui-text-muted)' }}>Loading...</p>
    </div>
  </div>
);

// Wrapper component for lazy loaded pages
const LazyPageWrapper = ({ children }: { children: ReactNode }) => (
  <Suspense fallback={<PageLoader />}>
    {children}
  </Suspense>
);

// Configure router with future flags
// Redirect retired Cinematic routes to Video (Movie), preserving the query string.
function ToVideo() {
  const { search } = useLocation();
  return <Navigate to={`/movie-results${search}`} replace />;
}

// The legacy search pages were deleted (tag pre-legacy-cleanup): old links land on today's
// equivalent, keeping their query string.
function Redirect({ to, extra = '' }: { to: string; extra?: string }) {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  new URLSearchParams(extra).forEach((v, k) => params.set(k, v));
  const qs = params.toString();
  return <Navigate to={`${to}${qs ? `?${qs}` : ''}`} replace />;
}

const router = createBrowserRouter(
  [
    {
      element: <App />,
      errorElement: <OfflineError />,
      children: [
        { path: '/', element: <Home /> },
        { path: '/explore', element: <LazyPageWrapper><Explore /></LazyPageWrapper> },
        { path: '/explore/:articleId', element: <LazyPageWrapper><ArticleDetail /></LazyPageWrapper> },
        { path: '/search', element: <Redirect to="/fast-search" /> },
        { path: '/fast-search', element: <LazyPageWrapper><FastSearchResults /></LazyPageWrapper> },
        { path: '/avatar-search', element: <Redirect to="/character" extra="body=half" /> },
        { path: '/character', element: <LazyPageWrapper><CharacterResults /></LazyPageWrapper> },
        { path: '/pro-search', element: <Redirect to="/fast-search" extra="deep=1" /> },
        { path: '/stories-results', element: <LazyPageWrapper><StoriesResults /></LazyPageWrapper> },
        // Pro research routes removed (legacy code deleted).
        // Cinematic was merged into Video (Movie) — old links keep their ?q= and land there.
        { path: '/labs-results', element: <ToVideo /> },
        { path: '/pro-labs-results', element: <ToVideo /> },
        { path: '/cinematic-results', element: <ToVideo /> },
        { path: '/movie-results', element: <LazyPageWrapper><MovieRoute /></LazyPageWrapper> },
        { path: '/games-results', element: <LazyPageWrapper><GameFactPage /></LazyPageWrapper> },
        { path: '/music-results', element: <LazyPageWrapper><MusicFactPage /></LazyPageWrapper> },
        { path: '/maps-results', element: <LazyPageWrapper><MapsPage /></LazyPageWrapper> },
        { path: '/song/:id', element: <LazyPageWrapper><SongPage /></LazyPageWrapper> },
        { path: '/song-explain', element: <LazyPageWrapper><ExplainSongPage /></LazyPageWrapper> },
        { path: '/arcade', element: <LazyPageWrapper><ArcadeCatalog /></LazyPageWrapper> },
        { path: '/arcade/:id', element: <LazyPageWrapper><ArcadePage /></LazyPageWrapper> },
        { path: '/movie/share/:id', element: <LazyPageWrapper><MovieSharePage /></LazyPageWrapper> },
        { path: '/v/:id', element: <LazyPageWrapper><MovieSharePage /></LazyPageWrapper> }, // short share link
        // Curiosity Engine routes
        { path: '/s/:slug', element: <LazyPageWrapper><NodeSharePage /></LazyPageWrapper> },
        { path: '/topic/:slug', element: <LazyPageWrapper><TopicPage /></LazyPageWrapper> },
        { path: '/spaces', element: <LazyPageWrapper><SpacePage /></LazyPageWrapper> },
        { path: '/history', element: <LazyPageWrapper><HistoryPage /></LazyPageWrapper> },
        { path: '/library', element: <LazyPageWrapper><Library /></LazyPageWrapper> },
        { path: '/feed', element: <LazyPageWrapper><FeedPage /></LazyPageWrapper> },
        { path: '/settings', element: <LazyPageWrapper><Settings /></LazyPageWrapper> },
        { path: '/policies', element: <LazyPageWrapper><Policies /></LazyPageWrapper> },
  { path: '/auth/callback', element: <LazyPageWrapper><AuthCallback /></LazyPageWrapper> },
  { path: '/subscription/success', element: <LazyPageWrapper><SubscriptionSuccess /></LazyPageWrapper> },
  ...(import.meta.env.DEV && TestPage && ImageTest && SerpApiTest && ReverseImageVsTest
    ? [
        { path: '/test', element: <LazyPageWrapper><TestPage /></LazyPageWrapper> },
        { path: '/image-test', element: <LazyPageWrapper><ImageTest /></LazyPageWrapper> },
        { path: '/serp-test', element: <LazyPageWrapper><SerpApiTest /></LazyPageWrapper> },
        { path: '/reverse-image-vs', element: <LazyPageWrapper><ReverseImageVsTest /></LazyPageWrapper> },
      ]
    : []),
    // phase6-test route removed - obsolete chunk rendering test
      ]
    },
    // Internal telemetry: outside the app shell, not linked anywhere (see TelePage).
    { path: '/tele', element: <LazyPageWrapper><TelePage /></LazyPageWrapper> }
    // The cloud recorder's page (Cloud Run job animation-recorder): outside the app shell.
    ,{ path: '/render/animation', element: <LazyPageWrapper><AnimationRenderPage /></LazyPageWrapper> }
  ]
);

// Configure error handling for unhandled promises
globalThis.addEventListener('unhandledrejection', (event) => {
  // Suppress Supabase "Invalid Refresh Token" errors for guest users
  const errorMessage = event.reason?.message || String(event.reason);
  const errorStack = event.reason?.stack || '';
  
  if (errorMessage.includes('Invalid Refresh Token') || errorMessage.includes('Refresh Token Not Found')) {
    console.warn('Supabase refresh token error suppressed (guest mode)');
    event.preventDefault();
    return;
  }
  
  // Suppress Stripe module loading errors (these are non-critical)
  // These errors come from Stripe's checkout page, not our code
  if (errorMessage.includes('Cannot find module') && errorMessage.includes("'./")) {
    if (process.env.NODE_ENV === 'development') {
      console.info('%c🔇 Suppressed Stripe Error', 'color: orange', 
        '\n📝 This is a known Stripe checkout page bug',
        '\n✅ Does not affect functionality',
        '\n🔗 Error from: Stripe\'s domain (not our code)',
        '\n💡 Users can still complete checkout successfully');
    }
    event.preventDefault();
    return;
  }
  
  // Suppress errors from Stripe's checkout page domain
  if (errorStack.includes('checkout.stripe.com') || errorStack.includes('cs_live_')) {
    if (process.env.NODE_ENV === 'development') {
      console.info('%c🔇 Suppressed Stripe Checkout Error', 'color: orange',
        '\n✅ Error from Stripe\'s page, not ours');
    }
    event.preventDefault();
    return;
  }
  
  // Suppress Supabase clock skew warnings (non-critical)
  if (errorMessage.includes('clock for skew') || errorMessage.includes('issued in the future')) {
    console.warn('Supabase clock skew warning suppressed (non-critical)');
    event.preventDefault();
    return;
  }
  
  logger.error('Unhandled Promise Rejection:', {
    reason: event.reason,
    promise: event.promise,
    timestamp: new Date().toISOString()
  });
  event.preventDefault();
});

// Suppress image loading errors globally (403, CORS, connection errors from third-party sources)
// Must use capture phase to catch image errors before they bubble
globalThis.addEventListener('error', (event) => {
  // Check if it's an image loading error
  if (event.target instanceof HTMLImageElement) {
    // Silently suppress - these are normal for third-party news images
    event.stopPropagation();
    event.preventDefault();
    return;
  }

  // Suppress Supabase auth errors
  const errorMessage = event.message || '';
  const errorFilename = event.filename || '';
  
  if (errorMessage.includes('Invalid Refresh Token') || errorMessage.includes('Refresh Token Not Found')) {
    console.warn('Supabase auth error suppressed (guest mode)');
    event.preventDefault();
    return;
  }
  
  // Suppress Stripe module loading errors
  if (errorMessage.includes('Cannot find module') && errorMessage.includes("'./")) {
    console.warn('Stripe module loading error suppressed (Stripe-side issue, non-critical)');
    event.preventDefault();
    return;
  }
  
  // Suppress errors from Stripe's checkout page
  if (errorFilename.includes('checkout.stripe.com') || errorFilename.includes('cs_live_')) {
    console.warn('Stripe checkout page error suppressed (Stripe-side issue)');
    event.preventDefault();
    return;
  }
  
  // Suppress Supabase clock skew warnings
  if (errorMessage.includes('clock for skew') || errorMessage.includes('issued in the future')) {
    console.warn('Supabase clock skew warning suppressed (non-critical)');
    event.preventDefault();
    return;
  }
  
  logger.error('Uncaught Error:', {
    message: event.message,
    filename: event.filename,
    lineno: event.lineno,
    colno: event.colno,
    timestamp: new Date().toISOString()
  });
  event.preventDefault();
});

interface ErrorBoundaryProps {
  children: ReactNode;
}

// Error boundary functional component
function ErrorBoundary({ children }: ErrorBoundaryProps) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    const errorHandler = (error: ErrorEvent) => {
      logger.error('Uncaught Error caught by ErrorBoundary:', {
        message: error.message,
        filename: error.filename,
        lineno: error.lineno,
        colno: error.colno,
        timestamp: new Date().toISOString()
      });
      setHasError(true);
    };

    globalThis.addEventListener('error', errorHandler);
    return () => globalThis.removeEventListener('error', errorHandler);
  }, []);

  // Note: For more comprehensive error catching in functional components (including within event handlers),
  // you might need a dedicated library like react-error-boundary or implement a componentDidCatch equivalent
  // using a class component as a wrapper if needed for specific cases not covered by global error handling.

  if (hasError) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: 'var(--background)' }}>
        <div className="text-center">
          <h1 className="text-2xl font-semibold mb-4" style={{ color: 'var(--ui-text-primary)' }}>Something went wrong</h1>
          <p className="mb-4" style={{ color: 'var(--ui-text-muted)' }}>We&apos;re sorry, but something went wrong. Please try refreshing the page.</p>
          <button
            onClick={() => globalThis.location.reload()}
            className="px-4 py-2 rounded-lg transition-colors"
            style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--ui-text-on-accent)' }}
          >
            Refresh Page
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

// Get the root element
const rootElement = document.getElementById('root');

// Validate root element exists
if (!rootElement) {
  logger.error('Root element not found');
  document.body.innerHTML = '<div class="min-h-screen bg-black flex items-center justify-center"><div class="text-center text-white">Failed to initialize application</div></div>';
  throw new Error('Root element not found');
}

// Create root and render app
// App text font comes from app-settings.md (UI_FONT); inputs/buttons inherit it.
document.body.style.fontFamily = `var(--font-ui, ${appSettings.uiFont})`; // a theme may set --font-ui

const root = createRoot(rootElement);

// Wrap app with error boundary and auth provider
root.render(
  <ErrorBoundary>
    <AuthProvider>
      <RouterProvider
        router={router}
        future={{
          v7_startTransition: true,
        }}
      />
    </AuthProvider>
  </ErrorBoundary>
);
