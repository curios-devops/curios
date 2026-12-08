import { useState } from 'react';
import { type LucideIcon } from 'lucide-react';
import CreditsSetting from './CreditsSetting';
import ToggleSwitch, { LabeledSwitch } from './ToggleSwitch';
import ThemePicker from '../theme/ThemePicker.tsx';
import LanguageSelector from './LanguageSelector';
import NarratorVoiceSelect from './NarratorVoiceSelect';
import AvatarSelect from './AvatarSelect';
import GhostIcon from '../common/GhostIcon';
import { useIncognito } from '../../utils/incognito';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTheme } from '../theme/ThemeContext';
import { useTranslation } from '../../hooks/useTranslation';


type CookieOption = 'all' | 'necessary' | 'none';

interface SegmentedOption<T extends string> {
  key: T;
  label: string;
  icon?: LucideIcon;
}

function Segmented<T extends string>({ options, value, onChange }: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      className="flex items-center gap-1 rounded-lg p-1 border"
      style={{ backgroundColor: 'var(--ui-bg-secondary)', borderColor: 'var(--ui-border-default)' }}
    >
      {options.map((opt) => {
        const selected = value === opt.key;
        const Icon = opt.icon;
        return (
          <button
            key={opt.key}
            type="button"
            onClick={() => onChange(opt.key)}
            className="px-3 py-1.5 rounded-md text-sm font-medium transition-colors flex items-center gap-1.5"
            style={
              selected
                ? { backgroundColor: 'var(--accent-primary)', color: 'var(--ui-text-on-accent)' }
                : { backgroundColor: 'transparent', color: 'var(--ui-text-secondary)' }
            }
          >
            {Icon && <Icon size={15} />}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export default function GeneralSection() {
  const { accentColor, dayNightAuto, setDayNightAuto } = useTheme();
  const { autoDetect, setAutoDetect } = useLanguage();
  const { t } = useTranslation();
  const [incognito, setIncognito] = useIncognito();

  const [cookieChoice, setCookieChoice] = useState<CookieOption>(() => {
    const stored = localStorage.getItem('cookieConsent');
    return stored === 'necessary' || stored === 'none' ? stored : 'all';
  });

  const handleCookieChange = (choice: CookieOption) => {
    setCookieChoice(choice);
    localStorage.setItem('cookieConsent', choice);
  };

  const cookieOptions: SegmentedOption<CookieOption>[] = [
    { key: 'all', label: 'All' },
    { key: 'necessary', label: 'Necessary' },
    { key: 'none', label: 'None' },
  ];

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold" style={{ color: 'var(--ui-text-primary)' }}>General</h2>
      <div className="rounded-xl border" style={{ backgroundColor: 'var(--ui-bg-elevated)', borderColor: 'var(--ui-border-default)' }}>
        <div className="divide-y mx-6" style={{ borderColor: 'var(--ui-border-subtle)' }}>
          {/* Theme: one card per theme (a theme changes looks, not controls). */}
          <div className="py-6">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-semibold" style={{ color: 'var(--ui-text-primary)' }}>{t('theme')}</h3>
              {/* Auto (light at sunrise, dark at sunset) belongs to Space. */}
              {accentColor === 'space' && (
                <LabeledSwitch label="Auto" checked={dayNightAuto} onChange={setDayNightAuto} />
              )}
            </div>
            <p className="text-sm mt-1 text-gray-500 dark:text-gray-400">{t('themeDesc')}</p>
            <div className="mt-3">
              <ThemePicker />
            </div>
          </div>

          {/* Language … Auto Detect (right): follows each question's language. Off opens one more
              line, Interface language with its selector. */}
          <div className="py-6">
            <div className="flex items-center justify-between gap-4">
              <h3 className="font-semibold" style={{ color: 'var(--ui-text-primary)' }}>{t('language')}</h3>
              <LabeledSwitch label="Auto Detect" checked={autoDetect} onChange={setAutoDetect} title={t('languageAutoTip')} />
            </div>
            {!autoDetect && (
              <div className="mt-3 flex items-center justify-between gap-4">
                <span className="text-sm" style={{ color: 'var(--ui-text-secondary)' }}>{t('interfaceLanguage')}</span>
                <LanguageSelector alignRight />
              </div>
            )}
          </div>

          {/* Credits: on/off, then the drawing and digital/analog. */}
          <CreditsSetting />

          {/* Incognito: the ghost takes the place of their photo. */}
          <div className="py-6">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-start gap-3">
                <span className="mt-0.5" style={{ color: 'var(--ui-text-primary)' }}><GhostIcon size={22} /></span>
                <div>
                  <h3 className="font-semibold" style={{ color: 'var(--ui-text-primary)' }}>{t('settingsIncognito' as never)}</h3>
                  <p className="text-sm mt-1 text-gray-500 dark:text-gray-400">{t('settingsIncognitoDesc' as never)}</p>
                </div>
              </div>
              <LabeledSwitch checked={incognito} onChange={setIncognito} />
            </div>
          </div>

          {/* Avatar: who talks with you (Mia by default). */}
          <div className="py-6">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h3 className="font-semibold" style={{ color: 'var(--ui-text-primary)' }}>{t('settingsAvatar' as never)}</h3>
                <p className="text-sm mt-1 text-gray-500 dark:text-gray-400">{t('settingsAvatarDesc' as never)}</p>
              </div>
              <AvatarSelect />
            </div>
          </div>

          {/* Narrator voice (follows the avatar unless one is picked) */}
          <div className="py-6">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h3 className="font-semibold" style={{ color: 'var(--ui-text-primary)' }}>{t('settingsNarrator')}</h3>
                <p className="text-sm mt-1 text-gray-500 dark:text-gray-400">{t('settingsNarratorDesc')}</p>
              </div>
              <NarratorVoiceSelect />
            </div>
          </div>

          {/* Cookies */}
          <div className="py-6">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h3 className="font-semibold" style={{ color: 'var(--ui-text-primary)' }}>Cookies</h3>
                <p className="text-sm mt-1 text-gray-500 dark:text-gray-400">Manage cookie preferences</p>
              </div>
              <Segmented options={cookieOptions} value={cookieChoice} onChange={handleCookieChange} />
            </div>
          </div>

          {/* Auto-suggest */}
          <div className="py-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold" style={{ color: 'var(--ui-text-primary)' }}>Auto-suggest</h3>
                <p className="text-sm mt-1 text-gray-500 dark:text-gray-400">Enable dropdown and tab-complete suggestions while typing a query</p>
              </div>
              {/* Disabled for now — feature is off */}
              <ToggleSwitch checked={false} onChange={() => {}} disabled />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
