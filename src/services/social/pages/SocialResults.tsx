// Social Search page (/social-results?q=…): TikTok, Instagram and YouTube videos (Oriane, which
// also matches spoken words and text on screen) plus YouTube and Reddit (Monid). Each source
// shows as it answers. When every source is done and nothing came back (no result, an error, a
// missing key) the same question goes to Search instead: never an empty page.
import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import TopBar from '../../../components/results/TopBar.tsx';
import { useTranslation } from '../../../hooks/useTranslation';
import { useSocialSearch } from '../useSocialSearch';
import SocialResultsGrid from '../SocialResultsGrid';

export default function SocialResults() {
  const [params] = useSearchParams();
  const query = params.get('q') ?? '';
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { results, loading, done } = useSocialSearch(query);

  useEffect(() => {
    if (!query.trim()) navigate('/', { replace: true });
    else if (done && results.length === 0) navigate(`/fast-search?q=${encodeURIComponent(query)}`, { replace: true });
  }, [done, results.length, query, navigate]);

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--ui-bg-primary)', color: 'var(--ui-text-primary)' }}>
      <TopBar query={query} timeAgo="" />
      <main className="max-w-[900px] mx-auto px-4 sm:px-6 py-6">
        {results.length === 0 ? (
          <div className="space-y-3" aria-busy="true">
            <p className="text-sm animate-pulse" style={{ color: 'var(--ui-text-tertiary)' }}>{t('socialLooking')}</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="aspect-[9/16] rounded-lg animate-pulse" style={{ background: 'var(--ui-bg-secondary)' }} />
              ))}
            </div>
          </div>
        ) : (
          <SocialResultsGrid results={results} loading={loading} />
        )}
      </main>
    </div>
  );
}
