import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { THEME_PRESETS, type ThemePreset } from '../../config/themePresets';
import { useTheme } from './ThemeContext';

/** A theme's thumbnail: its ground, two lines of text and its accent — a tiny page. */
function Thumb({ preset }: { preset: ThemePreset }) {
  const { bg, bg2, line, accent, ground } = preset.swatch;
  const fill = ground ?? (bg2 ? `linear-gradient(135deg, ${bg} 0 50%, ${bg2} 50% 100%)` : bg);
  return (
    <span className="theme-card__thumb" style={{ background: fill }} aria-hidden>
      <span className="theme-card__line" style={{ background: bg2 ? '#888' : line, width: '62%' }} />
      <span className="theme-card__line" style={{ background: bg2 ? '#888' : line, width: '40%', opacity: 0.55 }} />
      <span className="theme-card__dot" style={{ background: accent, boxShadow: bg2 ? '0 0 0 1px #888' : undefined }} />
    </span>
  );
}

/**
 * The theme picker, a roulette on one line: the themes slide sideways (swipe, trackpad or the
 * arrows), the picked one sits in the middle and the others shrink and fade toward the edges.
 * Tapping a card (or an arrow) picks it: the whole look and its light / dark; controls stay the
 * same in every theme.
 */
export default function ThemePicker({ compact = false }: { compact?: boolean }) {
  const { accentColor, setAccentColor, setTheme } = useTheme();
  const railRef = useRef<HTMLDivElement>(null);
  const index = Math.max(0, THEME_PRESETS.findIndex((p) => p.id === accentColor));

  const pick = (p: ThemePreset) => {
    setAccentColor(p.id);
    setTheme(p.mode);
  };
  const step = (by: number) => pick(THEME_PRESETS[(index + by + THEME_PRESETS.length) % THEME_PRESETS.length]);

  // The roulette: each card's distance from the middle (0 there, 1 a card and a half away) scales
  // and fades it. Measured on scroll, once per frame.
  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const r = rail.getBoundingClientRect();
      const mid = r.left + r.width / 2;
      for (const card of Array.from(rail.children) as HTMLElement[]) {
        const c = card.getBoundingClientRect();
        const d = Math.min(1, Math.abs(c.left + c.width / 2 - mid) / (c.width * 1.6));
        card.style.setProperty('--d', d.toFixed(3));
      }
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(measure); };
    measure();
    rail.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      rail.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // The picked theme rolls to the middle (at once the first time).
  const first = useRef(true);
  useEffect(() => {
    const rail = railRef.current;
    const card = rail?.children[index] as HTMLElement | undefined;
    if (!rail || !card) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    rail.scrollTo({ left: card.offsetLeft + card.offsetWidth / 2 - rail.clientWidth / 2, behavior: first.current || reduced ? 'auto' : 'smooth' });
    first.current = false;
  }, [index]);

  return (
    <div className={`theme-roulette ${compact ? 'theme-roulette--compact' : ''}`}>
      <button type="button" className="theme-roulette__arrow" onClick={() => step(-1)} aria-label="Previous theme">
        <ChevronLeft size={16} />
      </button>
      <div ref={railRef} role="radiogroup" aria-label="Theme" className="theme-picker">
        {THEME_PRESETS.map((p) => {
          const selected = accentColor === p.id;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => pick(p)}
              className="theme-card"
              data-selected={selected}
            >
              <Thumb preset={p} />
              <span className="theme-card__name">{p.name}</span>
            </button>
          );
        })}
      </div>
      <button type="button" className="theme-roulette__arrow" onClick={() => step(1)} aria-label="Next theme">
        <ChevronRight size={16} />
      </button>
    </div>
  );
}
