import { useState } from 'react';
import GoogleButton from './buttons/GoogleButton.tsx';
import EmailForm from './components/EmailForm.tsx';
import Divider from './components/Divider.tsx';
import AuthShell from './components/AuthShell.tsx';
import VerificationModal from './components/VerificationModal.tsx';
import { useLanguage } from '../../contexts/LanguageContext.tsx';
import { useTranslation } from '../../hooks/useTranslation.ts';
import SignInModal from './SignInModal.tsx';
import type { Language } from '../../types/language.ts';

interface SignUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  context?: 'default' | 'pro';
  currentLanguage?: Language;
  // Optional override for the modal subtitle (e.g. why sign-in is being asked for).
  subtitle?: string;
  // Optional override for the title ("Sign up" when credits ran out, instead of "Welcome").
  title?: string;
}

// Sign up, after gluestack.io's sign-up pattern: same frame as sign in. Email (a code goes to it,
// no password) → Continue, "or continue with" Google, then "Already have an account? Log in".
export default function SignUpModal({ isOpen, onClose, context = 'default', currentLanguage: currentLanguageProp, subtitle, title }: SignUpModalProps) {
  const { currentLanguage } = useLanguage();
  const selectedLanguage = currentLanguageProp ?? currentLanguage;
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);
  const [showSignIn, setShowSignIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t } = useTranslation();
  if (!isOpen && !showSignIn) return null;

  if (verificationEmail) {
    return <VerificationModal email={verificationEmail} mode="signup" onClose={onClose} onChangeEmail={() => setVerificationEmail(null)} />;
  }
  if (showSignIn) {
    return <SignInModal isOpen={true} onClose={() => { setShowSignIn(false); onClose(); }} currentLanguage={selectedLanguage} context={context} />;
  }

  return (
    <AuthShell title={title ?? t('authSignUpTitle')} subtitle={subtitle ?? t('authSignUpSub')} onClose={onClose}>
      {error && (
        <div className="mb-5 p-3 rounded-xl border border-red-500/20 bg-red-500/10">
          <p className="text-red-500 text-sm">{error}</p>
        </div>
      )}
      <div className="space-y-5">
        <EmailForm onSubmit={setVerificationEmail} />
        <Divider text={t('authOrContinue')} />
        <GoogleButton onSuccess={onClose} onError={setError} />
        <p className="pt-3 text-center text-sm" style={{ color: 'var(--ui-text-muted)' }}>
          {t('authHaveAccount')}{' '}
          <button type="button" className="font-semibold hover:underline" style={{ color: 'var(--ui-text-primary)' }} onClick={() => setShowSignIn(true)}>
            {t('logIn')}
          </button>
        </p>
      </div>
    </AuthShell>
  );
}
