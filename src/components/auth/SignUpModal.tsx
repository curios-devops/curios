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

// Sign up is the same screen as sign in ("Log in or create your account"): the email code creates
// the account when it's new. Kept so callers can keep asking for "sign up".
export default function SignUpModal(props: SignUpModalProps) {
  return <SignInModal {...props} />;
}
