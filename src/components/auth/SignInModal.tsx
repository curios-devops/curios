import { useState } from "react";
import AuthShell from './components/AuthShell.tsx';
import GoogleButton from './buttons/GoogleButton.tsx';
import EmailForm from './components/EmailForm.tsx';
import Divider from './components/Divider.tsx';
import VerificationModal from './components/VerificationModal.tsx';
import { Language } from '../../types/language.ts';
import { useTranslation } from '../../hooks/useTranslation.ts';
import SignUpModal from './SignUpModal.tsx';

interface SignInModalProps {
  isOpen: boolean;
  currentLanguage?: Language;
  onClose: () => void;
  context?: 'default' | 'pro';
  title?: string;
  subtitle?: string;
}

// Sign in, after gluestack.io's sign-in pattern: email (a code goes to it, no password) → Continue,
// then "or continue with" Google, then "New here? Create an account".
export default function SignInModal({ isOpen, currentLanguage: _currentLanguage, onClose, context = 'default', title, subtitle }: SignInModalProps) {
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const [showSignUp, setShowSignUp] = useState(false);

  if (!isOpen) return null;
  if (verificationEmail) {
    return <VerificationModal email={verificationEmail} mode="login" onClose={onClose} onChangeEmail={() => setVerificationEmail(null)} />;
  }
  if (showSignUp) {
    return <SignUpModal isOpen={true} onClose={() => setShowSignUp(false)} context={context} />;
  }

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
          <button type="button" className="font-semibold hover:underline" style={{ color: 'var(--ui-text-primary)' }} onClick={() => setShowSignUp(true)}>
            {t('authCreateAccount')}
          </button>
        </p>
      </div>
    </AuthShell>
  );
}
