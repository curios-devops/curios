// Social results, shared by the Social page and the Social tab in Search: short videos (TikTok,
// Instagram, Shorts) in a 9:16 grid, YouTube in 16:9, Reddit threads as a list. A video plays in
// the platform's own embed player (nothing is downloaded or hosted); the link opens the original.
// Only the numbers the provider returned are shown.
import { useEffect, useState } from 'react';
import { ArrowBigUp, Eye, Heart, MessageCircle, Play, X, ExternalLink } from 'lucide-react';
import { useTranslation } from '../../hooks/useTranslation';
import type { SocialResult } from './socialService';

const PLATFORM: Record<SocialResult['platform'], string> = { tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube', reddit: 'Reddit' };

const compact = (n: number) => new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const duration = (r: SocialResult) =>
  r.durationText ?? (r.durationSec ? `${Math.floor(r.durationSec / 60)}:${String(Math.round(r.durationSec % 60)).padStart(2, '0')}` : undefined);
const when = (r: SocialResult) =>
  r.publishedAt ? new Date(r.publishedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : r.publishedText;

function Stats({ r }: { r: SocialResult }) {
  const items = [
    r.views !== undefined && { icon: Eye, n: r.views },
    r.likes !== undefined && { icon: Heart, n: r.likes },
    r.score !== undefined && { icon: ArrowBigUp, n: r.score },
    r.comments !== undefined && { icon: MessageCircle, n: r.comments },
  ].filter(Boolean) as Array<{ icon: typeof Eye; n: number }>;
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs" style={{ color: 'var(--ui-text-tertiary)' }}>
      {items.map(({ icon: Icon, n }, i) => (
        <span key={i} className="inline-flex items-center gap-1"><Icon size={13} />{compact(n)}</span>
      ))}
    </div>
  );
}

function Byline({ r }: { r: SocialResult }) {
  const parts = [PLATFORM[r.platform], r.community, r.author, when(r)].filter(Boolean);
  return <p className="text-xs truncate" style={{ color: 'var(--ui-text-secondary)' }}>{parts.join(' · ')}</p>;
}

function VideoCard({ r, tall, onPlay }: { r: SocialResult; tall: boolean; onPlay: (r: SocialResult) => void }) {
  const time = duration(r);
  return (
    <button
      type="button"
      onClick={() => onPlay(r)}
      className="group flex flex-col text-left rounded-lg border overflow-hidden cursor-pointer transition-colors"
      style={{ borderColor: 'var(--ui-border-default)', background: 'var(--ui-bg-elevated)' }}
    >
      <div className={`relative w-full ${tall ? 'aspect-[9/16]' : 'aspect-video'} bg-black/5 dark:bg-white/5`}>
        {r.thumbnail && <img src={r.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover" />}
        <span className="absolute top-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white">{PLATFORM[r.platform]}</span>
        {time && <span className="absolute bottom-2 right-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] text-white">{time}</span>}
        <span className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
          <span className="rounded-full bg-black/55 p-3 text-white"><Play size={20} fill="currentColor" /></span>
        </span>
      </div>
      <div className="p-3 space-y-1.5">
        <h4 className="text-sm font-semibold line-clamp-2" style={{ color: 'var(--ui-text-primary)' }}>{r.title}</h4>
        <Byline r={r} />
        <Stats r={r} />
      </div>
    </button>
  );
}

function ThreadCard({ r }: { r: SocialResult }) {
  return (
    <a
      href={r.url}
      target="_blank"
      rel="noopener noreferrer"
      className="block rounded-lg border p-4 space-y-1.5 transition-colors hover:opacity-90"
      style={{ borderColor: 'var(--ui-border-default)', background: 'var(--ui-bg-elevated)' }}
    >
      <Byline r={r} />
      <h4 className="text-sm font-semibold" style={{ color: 'var(--ui-text-primary)' }}>{r.title}</h4>
      {r.excerpt && <p className="text-sm line-clamp-3" style={{ color: 'var(--ui-text-secondary)' }}>{r.excerpt}</p>}
      <Stats r={r} />
    </a>
  );
}

function Player({ r, onClose }: { r: SocialResult; onClose: () => void }) {
  const { t } = useTranslation();
  const tall = r.platform !== 'youtube' || r.url.includes('/shorts/');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const src = r.platform === 'youtube' ? `${r.embedUrl}?autoplay=1&playsinline=1` : r.embedUrl;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={onClose} role="dialog" aria-modal="true">
      <div className="relative w-full flex flex-col items-center gap-3" style={{ maxWidth: tall ? 360 : 900 }} onClick={(e) => e.stopPropagation()}>
        <div className={`w-full ${tall ? 'aspect-[9/16] max-h-[78vh]' : 'aspect-video'} rounded-lg overflow-hidden bg-black shadow-lg`}>
          <iframe src={src} title={r.title} className="w-full h-full" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
        </div>
        <div className="flex items-center gap-2">
          <a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-2 text-sm text-white hover:bg-white/25">
            <ExternalLink size={14} />{t('socialOpenOn').replace('{platform}', PLATFORM[r.platform])}
          </a>
          <button type="button" onClick={onClose} aria-label={t('socialClose')} className="rounded-full bg-white/15 p-2 text-white hover:bg-white/25 cursor-pointer"><X size={18} /></button>
        </div>
      </div>
    </div>
  );
}

export default function SocialResultsGrid({ results, loading }: { results: SocialResult[]; loading?: boolean }) {
  const { t } = useTranslation();
  const [playing, setPlaying] = useState<SocialResult | null>(null);
  const isLongYoutube = (r: SocialResult) => r.platform === 'youtube' && !r.url.includes('/shorts/');
  const short = results.filter((r) => r.type !== 'thread' && !isLongYoutube(r));
  const youtube = results.filter((r) => r.type !== 'thread' && isLongYoutube(r));
  const threads = results.filter((r) => r.type === 'thread');
  const play = (r: SocialResult) => (r.embedUrl ? setPlaying(r) : window.open(r.url, '_blank', 'noopener'));

  return (
    <div className="space-y-8">
      {short.length > 0 && (
        <section className="space-y-3">
          <h3 className="font-semibold" style={{ color: 'var(--ui-text-primary)' }}>{t('socialShortVideos')}</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {short.map((r) => <VideoCard key={r.id} r={r} tall onPlay={play} />)}
          </div>
        </section>
      )}
      {youtube.length > 0 && (
        <section className="space-y-3">
          <h3 className="font-semibold" style={{ color: 'var(--ui-text-primary)' }}>YouTube</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {youtube.map((r) => <VideoCard key={r.id} r={r} tall={false} onPlay={play} />)}
          </div>
        </section>
      )}
      {threads.length > 0 && (
        <section className="space-y-3">
          <h3 className="font-semibold" style={{ color: 'var(--ui-text-primary)' }}>{t('socialConversations')}</h3>
          <div className="grid grid-cols-1 gap-3">
            {threads.map((r) => <ThreadCard key={r.id} r={r} />)}
          </div>
        </section>
      )}
      {loading && (
        <p className="text-sm animate-pulse" style={{ color: 'var(--ui-text-tertiary)' }}>{t('socialLooking')}</p>
      )}
      {playing && <Player r={playing} onClose={() => setPlaying(null)} />}
    </div>
  );
}
