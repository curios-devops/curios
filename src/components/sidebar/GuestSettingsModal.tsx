import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useTheme } from '../theme/ThemeContext.tsx';
import CreditsSetting from '../settings/CreditsSetting.tsx';
import { LabeledSwitch } from '../settings/ToggleSwitch.tsx';
import ThemePicker from '../theme/ThemePicker.tsx';
import LanguageSelector from '../settings/LanguageSelector.tsx';
import NarratorVoiceSelect from '../settings/NarratorVoiceSelect.tsx';
import AvatarSelect from '../settings/AvatarSelect.tsx';
import { useTranslation } from '../../hooks/useTranslation.ts';
import { useLanguage } from '../../contexts/LanguageContext.tsx';

interface GuestSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

// Compact settings for guests: Theme, Accent and Language only. Signed-in
// users get the full /settings page (this mirrors its General section).
export default function GuestSettingsModal({ isOpen, onClose }: GuestSettingsModalProps) {
  const { accentColor, dayNightAuto, setDayNightAuto } = useTheme();
  const { t } = useTranslation();
  const { autoDetect, setAutoDetect } = useLanguage();

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[200] bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-2xl border"
        style={{ backgroundColor: 'var(--ui-bg-elevated)', borderColor: 'var(--ui-border-default)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b" style={{ borderColor: 'var(--ui-border-subtle)' }}>
          <h2 className="text-lg font-semibold" style={{ color: 'var(--ui-text-primary)' }}>{t('settings')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg transition-colors"
            style={{ color: 'var(--ui-text-muted)' }}
            onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--ui-text-primary)'; e.currentTarget.style.backgroundColor = 'var(--ui-bg-secondary)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--ui-text-muted)'; e.currentTarget.style.backgroundColor = 'transparent'; }}
            aria-label={t('close')}
          >
            <X size={18} />
          </button>
        </div>

        <div className="divide-y px-6" style={{ borderColor: 'var(--ui-border-subtle)' }}>
          {/* Theme: one card per theme (a theme changes looks, not controls). */}
          <div className="py-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold" style={{ color: 'var(--ui-text-primary)' }}>{t('theme')}</h3>
              {/* Auto (light at sunrise, dark at sunset) belongs to Space. */}
              {accentColor === 'space' && (
                <LabeledSwitch compact label="Auto" checked={dayNightAuto} onChange={setDayNightAuto} />
              )}
            </div>
            <p className="text-xs mt-1.5 leading-relaxed text-gray-500 dark:text-gray-400">{t('themeDesc')}</p>
            <div className="mt-3">
              <ThemePicker />
            </div>
          </div>

          {/* Language … Auto Detect (right). Off opens Interface language with its selector. */}
          <div className="py-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold" style={{ color: 'var(--ui-text-primary)' }}>{t('language')}</h3>
              <LabeledSwitch compact label="Auto Detect" checked={autoDetect} onChange={setAutoDetect} title={t('languageAutoTip')} />
            </div>
            {!autoDetect && (
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="text-xs" style={{ color: 'var(--ui-text-secondary)' }}>{t('interfaceLanguage')}</span>
                <LanguageSelector openUp alignRight />
              </div>
            )}
          </div>

          {/* Credits: on/off, then the drawing and digital/analog. */}
          <CreditsSetting compact />

          {/* Avatar: who talks with you (Mia by default). */}
          <div className="py-5 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--ui-text-primary)' }}>{t('settingsAvatar' as never)}</h3>
              <p className="text-xs mt-1.5 leading-relaxed text-gray-500 dark:text-gray-400">{t('settingsAvatarDesc' as never)}</p>
            </div>
            <AvatarSelect openUp />
          </div>

          {/* Narrator voice (follows the avatar unless one is picked) */}
          <div className="py-5 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--ui-text-primary)' }}>{t('settingsNarrator')}</h3>
              <p className="text-xs mt-1.5 leading-relaxed text-gray-500 dark:text-gray-400">{t('settingsNarratorDesc')}</p>
            </div>
            <NarratorVoiceSelect openUp />
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
