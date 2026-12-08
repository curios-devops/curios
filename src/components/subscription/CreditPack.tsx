// The credit pack under the plans: credits without a subscription that never expire, with an
// optional auto-recharge (buys the next pack with the saved card when they run out).
import { useState } from 'react';
import { Zap } from 'lucide-react';
import { useSession } from '../../hooks/useSession';
import { useTranslation } from '../../hooks/useTranslation';
import { useAccentColor } from '../../hooks/useAccentColor';
import { useProCredits } from '../../providers/ProCreditsProvider.tsx';
import { createCreditsCheckout } from '../../commonApp/stripe/api';
import { appSettings } from '../../config/appSettings.ts';

export default function CreditPack({ onError }: { onError: (message: string) => void }) {
  const { session } = useSession();
  const { t } = useTranslation();
  const accent = useAccentColor();
  const { purchased, state, setAutoRecharge } = useProCredits();
  const [auto, setAuto] = useState(false); // opt-in: it charges the card without the user present
  const [busy, setBusy] = useState(false);
  const pack = appSettings.creditPack;
  const signedIn = !!session?.user;

  const buy = async () => {
    if (!session?.user || busy) return;
    setBusy(true);
    try {
      const { url } = await createCreditsCheckout(session.user.id, session.user.email || '', auto);
      window.location.href = url;
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Checkout failed');
      setBusy(false);
    }
  };

  return (
    <section className="mt-6 rounded-xl border p-5 sm:p-6 bg-[var(--ui-bg-secondary)] border-[var(--ui-border-subtle)]">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
        <div className="flex-1 min-w-0">
          <h3 className="flex items-center gap-2 text-lg font-semibold text-[var(--ui-text-primary)]">
            <Zap size={18} style={{ color: accent.primary }} /> {t('creditPackTitle')}
          </h3>
          <p className="mt-1 text-sm text-[var(--ui-text-secondary)]">{t('creditPackBody')} {t('creditPackPremium')}</p>
          <p className="mt-1 text-xs text-[var(--ui-text-muted)]">{t('creditsHowItWorks')}</p>
          {purchased > 0 && (
            <p className="mt-2 text-sm text-[var(--ui-text-secondary)]">{t('creditsYouHave').replace('{n}', purchased.toLocaleString())}</p>
          )}
        </div>
        <div className="sm:w-60 shrink-0 text-center">
          <div className="flex items-baseline justify-center gap-2">
            {pack.regular && <span className="text-lg line-through text-[var(--ui-text-muted)]">{pack.regular}</span>}
            <span className="text-3xl font-bold text-[var(--ui-text-primary)]">{pack.price}</span>
          </div>
          <p className="text-sm text-[var(--ui-text-secondary)]">{t('creditPackAmount').replace('{n}', pack.credits.toLocaleString())}</p>
          {state.canRecharge ? (
            <label className="mt-3 flex items-center justify-center gap-2 text-sm text-[var(--ui-text-secondary)] cursor-pointer">
              <input type="checkbox" checked={state.autoRecharge} onChange={(e) => void setAutoRecharge(e.target.checked)} style={{ accentColor: accent.primary }} />
              {t('autoRecharge')}
            </label>
          ) : (
            <label className="mt-3 flex items-center justify-center gap-2 text-sm text-[var(--ui-text-secondary)] cursor-pointer">
              <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} disabled={!signedIn} style={{ accentColor: accent.primary }} />
              {t('autoRecharge')}
            </label>
          )}
          <p className="mt-1 text-xs text-[var(--ui-text-muted)]">{t('autoRechargeHint')}</p>
          <button
            type="button"
            onClick={() => void buy()}
            disabled={!signedIn || busy}
            className="mt-3 w-full py-3 rounded-lg text-[var(--ui-text-on-accent)] transition-opacity disabled:opacity-50"
            style={{ backgroundColor: accent.primary }}
          >
            {!signedIn ? t('creditPackSignIn') : busy ? '…' : t('creditPackBuy')}
          </button>
        </div>
      </div>
    </section>
  );
}
