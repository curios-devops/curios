// The frame every sign-in step shares, after gluestack.io's sign-in / sign-up / OTP patterns: a
// card on a blurred page, two soft blooms of light at its top (the theme's accent and a cyan), the
// Curios mark on an accent tile, a big tight headline and a muted line under it. Works in every
// theme (tokens only) and in light and dark.
import type { ReactNode } from 'react';
import { ChevronLeft, X } from 'lucide-react';
import CuriosLogo from '../../common/CuriosLogo';

export default function AuthShell({ title, subtitle, onClose, onBack, icon, center = false, children }: {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  onBack?: () => void;
  /** Replaces the Curios tile (the OTP step shows its own picture). */
  icon?: ReactNode;
  center?: boolean;
  children: ReactNode;
}) {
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
