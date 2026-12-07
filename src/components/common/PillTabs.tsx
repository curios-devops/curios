import { useLayoutEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';

export interface PillTab {
  id: string;
  label: string;
  icon?: LucideIcon;
}

interface PillTabsProps {
  tabs: PillTab[];
  active: string;
  onChange: (id: string) => void;
  ariaLabel?: string;
  className?: string;
}

/**
 * The default tab style (DESIGN.md → Components), after motionsites.ai's segmented tabs: a hairline
 * pill (ink at 10 %) holding the tabs, and a tinted pill that slides to the active one — the page
 * lifted by 6 % ink with a 17 % ink ring (on Modern's night: #202020 ringed #3B3B3B, as on
 * motionsites). Idle tabs in 72 % ink; the active icon takes the accent. Scrolls sideways on phones.
 */
const ink = (pct: number, over = 'transparent') => `color-mix(in srgb, var(--ui-text-primary) ${pct}%, ${over})`;
export default function PillTabs({ tabs, active, onChange, ariaLabel, className = '' }: PillTabsProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const place = () => {
      const el = list.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(active)}"]`);
      if (!el) return setPill(null);
      setPill({ x: el.offsetLeft, w: el.offsetWidth });
      // Keep the active tab in view when the row scrolls (phones).
      if (el.offsetLeft < list.scrollLeft || el.offsetLeft + el.offsetWidth > list.scrollLeft + list.clientWidth) {
        list.scrollTo({ left: el.offsetLeft - 16, behavior: 'smooth' });
      }
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(list);
    return () => observer.disconnect();
  }, [active, tabs]);

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`relative inline-flex max-w-full items-center gap-0.5 overflow-x-auto scrollbar-hide rounded-full border p-1 ${className}`}
      style={{ borderColor: ink(10) }}
    >
      {pill && (
        <span
          aria-hidden
          className="absolute left-0 top-1 bottom-1 rounded-full border transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          style={{
            transform: `translateX(${pill.x}px)`,
            width: pill.w,
            backgroundColor: ink(6, 'var(--ui-bg-primary)'),
            borderColor: ink(17, 'var(--ui-bg-primary)'),
          }}
        />
      )}
      {tabs.map(({ id, label, icon: Icon }) => {
        const isActive = id === active;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={isActive}
            data-tab-id={id}
            onClick={() => onChange(id)}
            className={`relative z-[1] flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 sm:px-5 py-1.5 text-sm font-medium transition-colors duration-200 active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] ${
              isActive ? '' : 'opacity-[0.72] hover:opacity-100'
            }`}
            style={{ color: 'var(--ui-text-primary)' }}
          >
            {Icon && <Icon size={15} style={isActive ? { color: 'var(--accent-primary)' } : undefined} />}
            {label}
          </button>
        );
      })}
    </div>
  );
}
