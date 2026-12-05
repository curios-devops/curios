import { Cookie } from 'lucide-react';
import { useTranslation } from '../../hooks/useTranslation.ts';

interface CookieBannerProps {
  onClick: () => void;
  hidden: boolean;
}

/** Cookie preferences: just the icon, bottom right, in the Home subtitle's size and muted ink. */
export default function CookieBanner({ onClick, hidden }: CookieBannerProps) {
  const { t } = useTranslation();

  if (hidden) return null;

  return (
    <button
      type="button"
      onClick={onClick}
      className="fixed bottom-3 right-3 z-[190] flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-sm transition-colors text-[var(--ui-text-muted)] hover:text-[var(--ui-text-primary)]"
      style={{ backgroundColor: 'color-mix(in srgb, var(--ui-bg-primary) 70%, transparent)' }}
      aria-label={t('cookiePreferences') || 'Cookie preferences'}
      title={t('cookiePreferences') || 'Cookie preferences'}
    >
      <Cookie className="h-4 w-4 sm:h-[18px] sm:w-[18px]" strokeWidth={1.75} />
    </button>
  );
}
