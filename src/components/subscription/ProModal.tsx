import { X, Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSession } from '../../hooks/useSession';
import { useTranslation, type TranslationKey } from '../../hooks/useTranslation';
import { useAccentColor } from '../../hooks/useAccentColor';
import { useTheme } from '../theme/ThemeContext';
import CheckoutButton from './CheckoutButton';
import ChristmasGarland from './ChristmasGarland';
import { pricePromo } from '../../promos/pricePromo';
import CreditPack from './CreditPack';
import { appSettings } from '../../config/appSettings.ts';

interface ProModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Situation-specific text (e.g. from requestProAccess); replaces the default subtitle. */
  message?: string;
}

export default function ProModal({ isOpen, onClose, message }: ProModalProps) {
  const { session } = useSession();
  const { t } = useTranslation();
  const accentColor = useAccentColor();
  const { theme } = useTheme();
  const [selectedInterval, setSelectedInterval] = useState<'month' | 'year'>('month');
  const [error, setError] = useState<string | null>(null);
  const promo = appSettings.pricingPromo;
  // The note may be a locale key (e.g. twoMonthsFree); t() returns plain text unchanged.
  const yearlyNote = promo.yearlyNote ? t(promo.yearlyNote as TranslationKey) : '';
  // The label may be a locale key too (promoChristmas).
  const promoLabel = promo.label ? t(promo.label as TranslationKey) : '';
  // Promo animation (src/promos/<name>/, optional): each time the window opens it plays over the
  // price; the regular price (monthly, and yearly when PROMO_REGULAR_YEARLY is set) shows until it
  // drops to the promo one.
  const PromoAnimation = pricePromo?.Animation;
  const promoAnim = !!pricePromo && !!promoLabel && !!promo.regularMonthly
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [dropped, setDropped] = useState(!promoAnim);
  const regular = selectedInterval === 'month' ? promo.regularMonthly : promo.regularYearly;
  useEffect(() => {
    if (!isOpen || !promoAnim) return;
    setDropped(false);
    const id = window.setTimeout(() => setDropped(true), pricePromo?.dropAtMs ?? 0);
    return () => window.clearTimeout(id);
  }, [isOpen, promoAnim]);

  if (!isOpen) return null;

  return (
    // Scrolls when the plans are taller than the screen (phones, short laptops).
    <div className={`fixed inset-0 ${theme === 'dark' ? 'bg-black/70' : 'bg-gray-500/50'} z-50 overflow-y-auto`}>
      <div className="min-h-full flex items-center justify-center p-4">
      <div className={`${theme === 'dark' ? 'bg-night-850' : 'bg-white'} w-full max-w-[900px] p-5 sm:p-8 rounded-2xl relative overflow-hidden`}>
        {promoLabel && promo.style === 'garland' && <ChristmasGarland />}
        <button
          onClick={onClose}
          className={`absolute top-6 right-6 ${theme === 'dark' ? 'text-gray-400 hover:text-white' : 'text-gray-500 hover:text-gray-700'} transition-colors z-20`}
        >
          <X size={20} />
        </button>

        <div className="text-center mb-4 mt-6">
          <h2 className={`text-2xl font-semibold ${theme === 'dark' ? 'text-white' : 'text-gray-900'} mb-1`}>{t('upgradeToPremium')}</h2>
          <p className={`${theme === 'dark' ? 'text-gray-400' : 'text-gray-600'}`}>{message || t('unlockPremiumFeatures')}</p>
          {error && <p className="mt-2 text-red-500 text-sm">{error}</p>}

          <div className="flex justify-center items-center mt-4">
            <button
              onClick={() => setSelectedInterval('month')}
              className={`px-4 py-2 rounded-l-lg text-sm font-medium ${selectedInterval === 'month' ? 'text-[var(--ui-text-on-accent)]' : theme === 'dark' ? 'bg-night-700 text-gray-400' : 'bg-gray-200 text-gray-600'}`}
              style={selectedInterval === 'month' ? { backgroundColor: accentColor.primary } : {}}
            >
              {t('monthly')}
            </button>
            <button
              onClick={() => setSelectedInterval('year')}
              className={`px-4 py-2 rounded-r-lg text-sm font-medium ${selectedInterval === 'year' ? 'text-[var(--ui-text-on-accent)]' : theme === 'dark' ? 'bg-night-700 text-gray-400' : 'bg-gray-200 text-gray-600'}`}
              style={selectedInterval === 'year' ? { backgroundColor: accentColor.primary } : {}}
            >
              {t('yearly')}
            </button>
          </div>
        </div>

        {promoLabel && promo.style === 'band' && (
          <PromoBand
            parts={[
              // "🎄 Christmas Special — 50% off" → "Christmas Special", "50% off"
              ...promoLabel.split(/\s+[—–-]\s+/).map((p) => p.replace(/^[^\p{L}\p{N}$]+/u, '')),
              `${promo.monthly}${t('perMonth')}`,
              `${promo.yearly}${t('perYear')}`,
              yearlyNote,
            ].filter(Boolean)}
          />
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          {/* Standard Plan */}
          <div className={`${theme === 'dark' ? 'bg-night-800 border-gray-800' : 'bg-gray-50 border-gray-200'} p-6 rounded-xl border flex flex-col justify-between h-full`}>
            <div>
              <div className="text-center mb-8">
                <h3 className={`text-lg font-semibold ${theme === 'dark' ? 'text-white' : 'text-gray-900'} mb-4`}>{t('standard')}</h3>
                <div className="flex items-center justify-center gap-2 mb-16">
                  <span className={`${theme === 'dark' ? 'text-gray-400' : 'text-gray-500'} text-sm`}>{t('freeForever')}</span>
                </div>
              </div>

              <ul className={`space-y-4 mb-6 border-t ${theme === 'dark' ? 'border-gray-700' : 'border-gray-200'} pt-4`}>
                <Feature text={t('unlimitedBasicSearches')} theme={theme} />
                <Feature text={t('creditsPerDayFree')} theme={theme} />
                <Feature text={t('standardAiModel')} theme={theme} />
                <Feature text={t('createProfilePersonalize')} theme={theme} />
              </ul>
            </div>

            <button
              onClick={onClose}
              className={`w-full ${theme === 'dark' ? 'bg-gray-700 hover:bg-gray-600' : 'bg-gray-300 hover:bg-gray-400'} text-white py-3 rounded-lg transition-colors`}
            >
              {t('continueWithStandard')}
            </button>
          </div>

          {/* Premium Plan */}
          <div className={`${theme === 'dark' ? 'bg-night-800 border-gray-800' : 'bg-gray-50 border-gray-200'} p-6 rounded-xl border flex flex-col justify-between h-full`}>
            <div>
              <div className="text-center mb-6">
                <h3 className={`text-lg font-semibold ${theme === 'dark' ? 'text-white' : 'text-gray-900'} mb-2`}>{t('premium')}</h3>
                {promoLabel && (
                  <div className="mb-2">
                    <span
                      className="inline-block text-xs font-semibold px-2.5 py-1 rounded-full"
                      style={{ backgroundColor: accentColor.primary, color: 'var(--ui-text-on-accent)' }}
                    >
                      {promoLabel}
                    </span>
                  </div>
                )}
                <div className="relative flex items-center justify-center gap-2">
                  {promoAnim && PromoAnimation && <PromoAnimation />}
                  {regular && !dropped ? (
                    <span className={`text-3xl font-bold ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`}>
                      {regular}
                    </span>
                  ) : (
                  <>
                  {regular && (
                    <span className={`text-xl line-through ${theme === 'dark' ? 'text-gray-500' : 'text-gray-400'}`}>
                      {regular}
                    </span>
                  )}
                  <span key={dropped ? 'promo' : 'plain'} className={`text-3xl font-bold ${theme === 'dark' ? 'text-white' : 'text-gray-900'} ${promoAnim ? 'anim-callout' : ''}`}>
                    {selectedInterval === 'month' ? promo.monthly : promo.yearly}
                  </span>
                  </>
                  )}
                  <span className={`${theme === 'dark' ? 'text-gray-400' : 'text-gray-500'}`}>
                    {selectedInterval === 'month' ? t('perMonth') : t('perYear')}
                  </span>
                </div>
                <div className="mt-2 h-6">
                  {selectedInterval === 'year' && yearlyNote && (
                    <span className="text-sm" style={{ color: accentColor.primary }}>{yearlyNote}</span>
                  )}
                </div>
              </div>

              <ul className={`space-y-4 mb-6 border-t ${theme === 'dark' ? 'border-gray-700' : 'border-gray-200'} pt-4`}>
                <Feature text={t('unlimitedBasicSearches')} theme={theme} />
                <Feature text={t('creditsPerDayPro')} theme={theme} />
                <Feature text={t('uploadUnlimitedFiles')} theme={theme} />
                <Feature text={t('moreVideoGeneration')} theme={theme} />
                <Feature text={t('moreAvatarMinutes')} theme={theme} />
                <Feature text={t('premiumModelsAccess')} theme={theme} />
                <Feature text={t('earlyAccessFeatures')} theme={theme} />
              </ul>
            </div>

            <CheckoutButton
              interval={selectedInterval}
              disabled={!session?.user}
              onError={setError}
            >
              {!session?.user ? t('signInToUpgrade') : t('upgradeToPremium')}
            </CheckoutButton>
          </div>
        </div>

        <CreditPack onError={setError} />

        {/* Maybe Later Button */}
        <button
          onClick={onClose}
          className={`mt-4 ${theme === 'dark' ? 'text-gray-400 hover:text-gray-300' : 'text-gray-500 hover:text-gray-700'} transition-colors text-sm w-full text-center`}
        >
          {t('maybeLater')}
        </button>
      </div>
      </div>
    </div>
  );
}

function Feature({ text, theme }: { text: string; theme: string }) {
  const accentColor = useAccentColor();
  const isDark = theme === 'dark';
  return (
    <li className={`flex items-center gap-2 ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>
      <Check size={16} style={{ color: accentColor.primary }} />
      <span>{text}</span>
    </li>
  );
}
// One promo ribbon on a slight diagonal scrolling very slowly (the upcomers.com effect):
// Nebula violet with darker edges, black lettering, numbers picked out in white, triple
// slashes between the parts. Still with reduced motion.
const SLASHES =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 22 20'%3E%3Cg transform='skewX(-16) translate(3 0)' fill='%23000'%3E%3Crect x='3' width='2.8' height='20' rx='.7' fill-opacity='.55'/%3E%3Crect x='7.6' width='2.8' height='20' rx='.7'/%3E%3Crect x='12.2' width='2.8' height='20' rx='.7' fill-opacity='.55'/%3E%3C/g%3E%3C/svg%3E\")";

function PromoBand({ parts }: { parts: string[] }) {
  const run = parts.map((part, i) => (
    <span key={i} className="flex shrink-0 items-center">
      <span aria-hidden className="h-5 w-[22px] shrink-0" style={{ backgroundImage: SLASHES, backgroundRepeat: 'no-repeat', backgroundPosition: '50%' }} />
      <span className="px-3.5 sm:px-4 text-[20px] sm:text-[24px] leading-none font-bold uppercase whitespace-nowrap">
        {part.split(/(\$?\d+%?)/).map((bit, j) => (j % 2 ? <span key={j} className="text-white">{bit}</span> : bit))}
      </span>
    </span>
  ));
  return (
    <div className="-mx-5 sm:-mx-8 py-5 mb-2 overflow-hidden select-none" role="img" aria-label={parts.join(' · ')}>
      <div
        className="relative flex h-9 sm:h-[38px] w-[108%] -translate-x-[4%] items-center overflow-hidden"
        style={{
          backgroundImage: `linear-gradient(90deg, rgba(0,0,0,.45), transparent 22%, rgba(255,255,255,.14) 50%, transparent 78%, rgba(0,0,0,.45)), linear-gradient(${appSettings.themes.night.nebula}, ${appSettings.themes.night.nebula})`,
          transform: 'rotate(-1.6deg)',
          color: '#000000',
          fontFamily: 'var(--font-display)',
        }}
      >
        {/* Two identical groups translated by -50% loop seamlessly (as PromoBanner). */}
        <div className="flex min-w-max items-center animate-[slide-infinite_80s_linear_infinite] motion-reduce:animate-none">
          {[0, 1].map((group) => (
            <div key={group} className="flex shrink-0">{run}{run}{run}</div>
          ))}
        </div>
      </div>
    </div>
  );
}
