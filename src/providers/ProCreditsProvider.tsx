// ProCreditsProvider — the global, single source of Pro Credit state.
//
// Resolves the user's tier once, holds the live credit state, and owns the
// modal routing for blocked access (reusing the existing register/upgrade
// modals + the new quota-exhausted modal). Every Pro Feature goes through
// `requestProAccess()`; no feature talks to the service or the modals directly.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useSession } from '../hooks/useSession.ts';
import { useSubscription } from '../hooks/useSubscription.ts';
import { useTranslation } from '../hooks/useTranslation.ts';
import {
  getUserTier,
  getCreditState,
  spendCredits,
  initialState,
  setAutoRecharge as saveAutoRecharge,
  claimCreditPack,
  type ProTier,
  type CreditState,
  type BatteryLevel,
  type WarningState,
} from '../services/proCreditsService.ts';
import SignUpModal from '../components/auth/SignUpModal.tsx';
import ProModal from '../components/subscription/ProModal.tsx';
import QuotaExhaustedModal from '../components/subscription/QuotaExhaustedModal.tsx';
import { celebrate } from '../utils/confetti';

type BlockedModal = 'register' | 'upgrade' | 'quota' | null;

interface ProCreditsContextValue {
  tier: ProTier;
  remaining: number;
  max: number;
  /** Purchased credits (never expire), included in `remaining`. */
  purchased: number;
  /** Full credit state (day / week / month left, plan limits, auto-recharge). */
  state: CreditState;
  /** Switch auto-recharge on/off; resolves to the saved value. */
  setAutoRecharge: (enabled: boolean) => Promise<boolean>;
  battery: BatteryLevel;
  warning: WarningState;
  loading: boolean;
  canUseProFeature: boolean;
  /** Refresh the credit state from storage/DB (applies lazy reset). */
  refresh: () => void;
  /**
   * Single gate for paid actions. If `cost` credits (default 1) are available they are spent
   * and `true` is returned; otherwise the tier-appropriate modal opens and `false` is
   * returned. Never throws. `message` replaces the modal's default text so it fits the
   * situation (e.g. "out of free credits for today" on Listen).
   */
  requestProAccess: (message?: string, cost?: number) => Promise<boolean>;
  /**
   * Opens the tier-appropriate promo modal: guests are offered sign in, free
   * users are offered the upgrade. No-op for pro users (nothing to promote).
   * Used by the Pro Credits battery to turn the indicator into a soft prompt.
   */
  promptUpgrade: () => void;
  /**
   * Spend `cost` credits (default 1) silently (no modal). Used where running out has a
   * graceful fallback (Astra → Sol), so the caller shows its own notice instead.
   */
  tryConsumeCredit: (cost?: number) => Promise<boolean>;
}

const ProCreditsContext = createContext<ProCreditsContextValue | null>(null);

export function ProCreditsProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const { subscription, loading: subLoading } = useSubscription(session);
  const tier = getUserTier(session, subscription);

  const [state, setState] = useState<CreditState>(() => initialState(tier));
  const [loading, setLoading] = useState(true);
  const { t } = useTranslation();
  const [blockedModal, setBlockedModal] = useState<BlockedModal>(null);
  const [blockedMessage, setBlockedMessage] = useState<string | undefined>(undefined);

  // Guard against concurrent consume calls causing double-decrements.
  const consuming = useRef(false);
  // Latest credit state for back-to-back consumes (e.g. Character's conversation credit
  // then its Astra credit) that run before React re-renders with the new count.
  const stateRef = useRef(state);
  stateRef.current = state;

  const load = useCallback(async () => {
    // Wait until the subscription has resolved before reading/writing credits.
    // Otherwise a Pro user is briefly seen as 'free', and a daily reset firing
    // in that window would persist the free allowance under today's reset date,
    // pinning them to the free count until the next reset.
    if (subLoading) return;
    setLoading(true);
    const next = await getCreditState(tier, session);
    setState(next);
    setLoading(false);
  }, [tier, session, subLoading]);

  useEffect(() => {
    void load();
  }, [load]);

  // Back from a credit-pack checkout (?credits=<Checkout session id>): credits-claim checks the
  // payment with Stripe and adds the credits once; then the balance is read again.
  useEffect(() => {
    if (!session?.user) return;
    const params = new URLSearchParams(window.location.search);
    const checkout = params.get('credits');
    if (!checkout?.startsWith('cs_')) return;
    params.delete('credits');
    window.history.replaceState(null, '', `${window.location.pathname}${params.toString() ? `?${params}` : ''}${window.location.hash}`);
    void claimCreditPack(checkout).then((claimed) => { if (claimed) celebrate(); }).finally(() => void load());
  }, [session?.user, load]);

  const openBlockedModal = useCallback((t: ProTier, message?: string) => {
    setBlockedMessage(message);
    setBlockedModal(t === 'guest' ? 'register' : t === 'free' ? 'upgrade' : 'quota');
  }, []);

  const requestProAccess = useCallback(async (message?: string, cost = 1): Promise<boolean> => {
    if (consuming.current) return false;

    // Short with no auto-recharge to save it: the modal at once, no round trip.
    if (stateRef.current.remaining < cost && !stateRef.current.autoRecharge) {
      openBlockedModal(tier, message);
      return false;
    }

    consuming.current = true;
    try {
      const { ok, state: next } = await spendCredits(tier, session, cost, stateRef.current);
      stateRef.current = next;
      setState(next);
      if (!ok) {
        openBlockedModal(tier, message);
        return false;
      }
      return true;
    } finally {
      consuming.current = false;
    }
  }, [tier, session, openBlockedModal]);

  const tryConsumeCredit = useCallback(async (cost = 1): Promise<boolean> => {
    if (consuming.current) return false;
    if (stateRef.current.remaining < cost && !stateRef.current.autoRecharge) return false;
    consuming.current = true;
    try {
      const { ok, state: next } = await spendCredits(tier, session, cost, stateRef.current);
      stateRef.current = next;
      setState(next);
      return ok;
    } finally {
      consuming.current = false;
    }
  }, [tier, session]);

  const promptUpgrade = useCallback(() => {
    setBlockedMessage(undefined);
    if (tier === 'guest') setBlockedModal('register');
    else if (tier === 'free') setBlockedModal('upgrade');
    // pro: nothing to promote
  }, [tier]);

  const value: ProCreditsContextValue = {
    tier,
    remaining: state.remaining,
    max: state.max,
    purchased: state.purchased,
    state,
    setAutoRecharge: async (enabled: boolean) => {
      const saved = await saveAutoRecharge(enabled);
      setState((s) => ({ ...s, autoRecharge: saved }));
      return saved;
    },
    battery: state.battery,
    warning: state.warning,
    loading,
    canUseProFeature: state.canUse,
    refresh: () => void load(),
    requestProAccess,
    promptUpgrade,
    tryConsumeCredit,
  };

  const closeModal = () => setBlockedModal(null);

  return (
    <ProCreditsContext.Provider value={value}>
      {children}

      {/* Centralized modal routing — reuse existing modals, single open-state. */}
      {blockedModal === 'register' && (
        <SignUpModal isOpen onClose={closeModal} context="pro" subtitle={blockedMessage} title={blockedMessage ? t('signUp') : undefined} />
      )}
      {blockedModal === 'upgrade' && (
        <ProModal isOpen onClose={closeModal} message={blockedMessage} />
      )}
      {blockedModal === 'quota' && (
        <QuotaExhaustedModal isOpen onClose={closeModal} message={blockedMessage} />
      )}
    </ProCreditsContext.Provider>
  );
}

export function useProCredits(): ProCreditsContextValue {
  const ctx = useContext(ProCreditsContext);
  if (!ctx) {
    throw new Error('useProCredits must be used within a ProCreditsProvider');
  }
  return ctx;
}
