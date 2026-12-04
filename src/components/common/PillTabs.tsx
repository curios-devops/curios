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
 * The default tab style (DESIGN.md → Components): a hairline pill holding the tabs, with a raised pill
 * that slides to the active one. The active icon takes the accent. Scrolls sideways on narrow screens.
 */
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
      className={`relative inline-flex max-w-full items-center gap-0.5 overflow-x-auto scrollbar-hide rounded-full border border-gray-200 dark:border-gray-800 p-1 ${className}`}
    >
      {pill && (
        <span
          aria-hidden
          className="absolute left-0 top-1 bottom-1 rounded-full bg-white dark:bg-night-800 ring-1 ring-gray-200 dark:ring-night-700 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          style={{ transform: `translateX(${pill.x}px)`, width: pill.w }}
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
            className={`relative z-[1] flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 sm:px-4 py-1.5 text-sm font-medium transition-colors duration-200 active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] ${
              isActive ? 'text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
            }`}
          >
            {Icon && <Icon size={15} style={isActive ? { color: 'var(--accent-primary)' } : undefined} />}
            {label}
          </button>
        );
      })}
    </div>
  );
}
