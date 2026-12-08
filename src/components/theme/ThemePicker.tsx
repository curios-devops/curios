import { PICKER_PRESETS, type ThemePreset } from '../../config/themePresets';
import { useTheme } from './ThemeContext';

/** A theme's thumbnail: its ground, two lines of text and its accent — a tiny page. */
function Thumb({ preset }: { preset: ThemePreset }) {
  const { bg, bg2, line, accent } = preset.swatch;
  const ground = bg2 ? `linear-gradient(135deg, ${bg} 0 50%, ${bg2} 50% 100%)` : bg;
  return (
    <span className="theme-card__thumb" style={{ background: ground }} aria-hidden>
      <span className="theme-card__line" style={{ background: bg2 ? '#888' : line, width: '62%' }} />
      <span className="theme-card__line" style={{ background: bg2 ? '#888' : line, width: '40%', opacity: 0.55 }} />
      <span className="theme-card__dot" style={{ background: accent, boxShadow: bg2 ? '0 0 0 1px #888' : undefined }} />
    </span>
  );
}

/**
 * The theme picker (poffle.app style): one card per theme. Picking a card sets the whole look and
 * its light / dark; controls stay the same in every theme.
 */
export default function ThemePicker({ compact = false }: { compact?: boolean }) {
  const { accentColor, setAccentColor, setTheme } = useTheme();
  const pick = (p: ThemePreset) => {
    setAccentColor(p.id);
    setTheme(p.mode);
  };
  return (
    <div role="radiogroup" aria-label="Theme" className={`theme-picker ${compact ? 'theme-picker--compact' : ''}`} style={{ gridTemplateColumns: `repeat(${PICKER_PRESETS.length}, minmax(0, 1fr))` }}>
      {PICKER_PRESETS.map((p) => {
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
  );
}
