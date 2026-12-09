// The frame every sign-in step shares, in two looks:
// - Sign in (default): after gluestack.io's patterns, a card on the blurred page, two soft blooms of
//   light at its top, the Curios mark on an accent tile, a big tight headline and a muted line. Works
//   in every theme (tokens only), light and dark.
// - Welcome (space, sign up): after chat.usepunk.ai's login, a pixel-art Earth turning in a dark
//   starfield (EarthGlobe), the Curios mark top left, a frosted-glass card that comes into focus once
//   the world is there, and Terms · Privacy at the foot. Always dark: index.css (.auth-space) sets the
//   colours the steps use.
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import CuriosLogo from '../../common/CuriosLogo';
import EarthGlobe from './EarthGlobe';
import { useTranslation } from '../../../hooks/useTranslation';

export default function AuthShell({ title, subtitle, onClose, onBack, icon, center = false, space = false, children }: {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  onBack?: () => void;
  /** Replaces the Curios mark (the OTP step shows its own picture). */
  icon?: ReactNode;
  /** Sign-in look: centre the heading (the OTP step). */
  center?: boolean;
  /** The welcome look (sign up): the world, then the glass card. */
  space?: boolean;
  children: ReactNode;
}) {
  if (!space) {
    return (
      <div className="auth-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <div role="dialog" aria-modal="true" className="auth-card relative w-full sm:max-w-[440px] max-h-[100svh] overflow-y-auto px-6 sm:px-9 pt-8 pb-8 sm:pb-9">
          <span aria-hidden className="auth-bloom" />
          <div className="relative flex items-center justify-between mb-6 min-h-9">
            {onBack ? (
              <button type="button" onClick={onBack} aria-label="Back" className="auth-round"><ChevronLeft size={18} /></button>
            ) : <span />}
            <button type="button" onClick={onClose} aria-label="Close" className="auth-round"><X size={17} /></button>
          </div>
          <div className={`relative ${center ? 'text-center flex flex-col items-center' : ''}`}>
            {icon ?? (
              <span className="auth-tile mb-6" aria-hidden>
                <CuriosLogo size={26} frameColor="currentColor" colorOverride="currentColor" />
              </span>
            )}
            <h2 className="auth-title">{title}</h2>
            {subtitle && <p className="auth-sub mt-2">{subtitle}</p>}
          </div>
          <div className="relative mt-7">{children}</div>
        </div>
      </div>
    );
  }
  return <SpaceShell title={title} subtitle={subtitle} onClose={onClose} onBack={onBack} icon={icon}>{children}</SpaceShell>;
}

function SpaceShell({ title, subtitle, onClose, onBack, icon, children }: {
  title: ReactNode; subtitle?: ReactNode; onClose: () => void; onBack?: () => void; icon?: ReactNode; children: ReactNode;
}) {
  const { t } = useTranslation();
  // The world first, then the card comes into focus over it (it used to show alone, then the globe
  // popped in behind it, which read as a flicker).
  const [globe, setGlobe] = useState(false);
  // Portalled to <body>: opened from inside the page, it must still cover the app's own header.
  return createPortal(
    <div className="auth-overlay auth-space fixed inset-0 z-[150] overflow-y-auto">
      <div className="fixed inset-0 pointer-events-none"><EarthGlobe onReady={() => setGlobe(true)} /></div>
      <div className="fixed left-5 top-5 sm:left-8 sm:top-7 flex items-center gap-2 pointer-events-none" aria-hidden>
        <CuriosLogo size={30} frameColor="currentColor" colorOverride="currentColor" />
        <span className="text-xl font-semibold tracking-tight">curios</span>
      </div>
      <button type="button" onClick={onClose} aria-label="Close" className="auth-round fixed right-4 top-4 sm:right-7 sm:top-6 z-10"><X size={18} /></button>

      <div className="relative min-h-full flex flex-col items-center justify-center px-4 pt-20 pb-16" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <div role="dialog" aria-modal="true" data-wait={globe ? undefined : ''} className="auth-card relative w-full max-w-[400px] px-6 sm:px-7 pt-8 pb-7 text-center">
          {onBack && (
            <button type="button" onClick={onBack} aria-label="Back" className="auth-round absolute left-4 top-4"><ChevronLeft size={18} /></button>
          )}
          <div className="flex flex-col items-center">
            {icon ?? (
              <span className="mb-4" aria-hidden>
                <CuriosLogo size={44} frameColor="currentColor" colorOverride="currentColor" />
              </span>
            )}
            <h2 className="auth-title">{title}</h2>
            {subtitle && <p className="auth-sub mt-2">{subtitle}</p>}
          </div>
          <div className="mt-6">{children}</div>
        </div>
        <nav className="absolute bottom-5 inset-x-0 flex justify-center gap-2 text-sm" style={{ color: 'var(--ui-text-muted)' }}>
          <Link to="/policies#terms" onClick={onClose} className="hover:underline">{t('authTerms')}</Link>
          <span aria-hidden>·</span>
          <Link to="/policies#privacy" onClick={onClose} className="hover:underline">{t('authPrivacy')}</Link>
        </nav>
      </div>
    </div>,
    document.body,
  );
}

/** "By continuing, you agree to Curios's Terms and Privacy Policy." with both links. */
export function AuthAgree({ onNavigate }: { onNavigate: () => void }) {
  const { t } = useTranslation();
  return (
    <p className="mt-6 text-xs leading-relaxed" style={{ color: 'var(--ui-text-tertiary)' }}>
      {t('authAgree').split(/(\{terms\}|\{privacy\})/).map((part, i) =>
        part === '{terms}' ? <Link key={i} to="/policies#terms" onClick={onNavigate} className="underline-offset-2 hover:underline">{t('authTerms')}</Link>
        : part === '{privacy}' ? <Link key={i} to="/policies#privacy" onClick={onNavigate} className="underline-offset-2 hover:underline">{t('authPrivacyPolicy')}</Link>
        : part)}
    </p>
  );
}
