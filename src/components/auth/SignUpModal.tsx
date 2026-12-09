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

// Sign up is the welcome screen ("Log in or create your account", over the world): the email code
// creates the account when it's new.
export default function SignUpModal(props: SignUpModalProps) {
  return <SignInModal {...props} welcome />;
}
