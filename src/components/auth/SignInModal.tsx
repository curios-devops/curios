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
}

// "Welcome to Curios — Log in or create your account." One screen for both, after usepunk.ai's
// login: Continue with Google, "or", email → Continue (a code goes to it, no password; the account
// is created if it's new), then the Terms line. Sign up (SignUpModal) is this same screen.
export default function SignInModal({ isOpen, onClose, title, subtitle }: SignInModalProps) {
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;
  if (verificationEmail) {
    return <VerificationModal email={verificationEmail} mode="signup" onClose={onClose} onChangeEmail={() => setVerificationEmail(null)} />;
  }

  return (
    <AuthShell title={title || t('authWelcome')} subtitle={subtitle || t('authLogInOrCreate')} onClose={onClose}>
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
