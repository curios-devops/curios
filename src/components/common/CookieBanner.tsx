import { Cookie } from 'lucide-react';
import { useTranslation } from '../../hooks/useTranslation.ts';

interface CookieBannerProps {
  onClick: () => void;
  hidden: boolean;
}

/** Cookie preferences: the bottom-right tab, icon + the word, in the theme's surface, ink and page font. */
export default function CookieBanner({ onClick, hidden }: CookieBannerProps) {
  const { t } = useTranslation();

  if (hidden) return null;

  return (
    <button
      type="button"
      onClick={onClick}
      className="fixed bottom-0 right-0 z-[190] flex items-center gap-2 px-5 py-2.5 text-sm transition-all duration-300 hover:-translate-y-0.5 text-[var(--ui-text-muted)] hover:text-[var(--ui-text-primary)]"
      style={{
        backgroundColor: 'var(--ui-bg-secondary)',
        border: '1px solid var(--ui-border-subtle)',
        borderRight: 'none',
        borderBottom: 'none',
        borderTopLeftRadius: '16px',
        boxShadow: 'var(--ui-shadow-soft)',
      }}
      aria-label={t('cookiePreferences') || 'Cookie preferences'}
    >
      <Cookie className="h-4 w-4" strokeWidth={1.75} />
      Cookies
    </button>
  );
}
