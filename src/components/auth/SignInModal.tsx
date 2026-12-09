import { useState } from "react";
import AuthShell, { AuthAgree } from './components/AuthShell.tsx';
import GoogleButton from './buttons/GoogleButton.tsx';
import EmailForm from './components/EmailForm.tsx';
import Divider from './components/Divider.tsx';
import VerificationModal from './components/VerificationModal.tsx';
import { Language } from '../../types/language.ts';
import { useTranslation } from '../../hooks/useTranslation.ts';

interface SignInModalProps {
  isOpen: boolean;
  currentLanguage?: Language;
  onClose: () => void;
  context?: 'default' | 'pro';
  title?: string;
  subtitle?: string;
  /** The welcome screen (sign up) instead of sign in. */
  welcome?: boolean;
}

// Sign in, after gluestack.io's sign-in pattern: email (a code goes to it, no password) → Continue,
// then "or continue with" Google, then "New here? Create an account" (the welcome screen).
export default function SignInModal({ isOpen, onClose, context = 'default', title, subtitle, welcome = false }: SignInModalProps) {
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const [showWelcome, setShowWelcome] = useState(false);

  if (!isOpen) return null;
  if (verificationEmail) {
    return <VerificationModal email={verificationEmail} mode={welcome ? 'signup' : 'login'} onClose={onClose} onChangeEmail={() => setVerificationEmail(null)} />;
  }
  if (showWelcome) return <SignInModal isOpen welcome onClose={onClose} context={context} />;

  if (!welcome) {
    return (
      <AuthShell title={title || t('welcome_back')} subtitle={subtitle || t('authSignInSub')} onClose={onClose}>
        {error && (
          <div className="mb-5 p-3 rounded-xl border border-red-500/20 bg-red-500/10">
            <p className="text-red-500 text-sm">{error}</p>
          </div>
        )}
        <div className="space-y-5">
          <EmailForm mode="login" onSubmit={setVerificationEmail} />
          <Divider text={t('authOrContinue')} />
          <GoogleButton onError={setError} onSuccess={onClose} />
          <p className="pt-3 text-center text-sm" style={{ color: 'var(--ui-text-muted)' }}>
            {t('authNewHere')}{' '}
            <button type="button" className="font-semibold hover:underline" style={{ color: 'var(--ui-text-primary)' }} onClick={() => setShowWelcome(true)}>
              {t('authCreateAccount')}
            </button>
          </p>
        </div>
      </AuthShell>
    );
  }

  // Welcome (sign up): "Welcome to Curios — Log in or create your account", after usepunk.ai's
  // login: Continue with Google, "or", email → Continue (a code goes to it, no password; the account
  // is created if it's new), then the Terms line, over the turning world.
  return (
    <AuthShell space title={title || t('authWelcome')} subtitle={subtitle || t('authLogInOrCreate')} onClose={onClose}>
      {error && (
        <div className="mb-5 p-3 rounded-xl border border-red-500/20 bg-red-500/10">
          <p className="text-red-400 text-sm">{error}</p>
        </div>
      )}
      <div className="space-y-5">
        <GoogleButton onError={setError} onSuccess={onClose} />
        <Divider text={t('authOr')} />
        <EmailForm onSubmit={setVerificationEmail} />
      </div>
      <AuthAgree onNavigate={onClose} />
    </AuthShell>
  );
}
