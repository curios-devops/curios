import { useState } from 'react';
import { signUpWithEmail, signInWithEmail } from '../../../commonApp/auth/authService';
import { validateEmail } from '../../../utils/validation.ts';
import EmailInput from './EmailInput.tsx';
import { useTranslation } from '../../../hooks/useTranslation.ts';
import { ArrowRight } from 'lucide-react';
interface EmailFormProps {
  mode?: 'signup' | 'login';
  onSubmit: (email: string) => void;
}


export default function EmailForm({ mode = 'signup', onSubmit }: EmailFormProps) {
  const [email, setEmail] = useState('');
  const [_error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { t } = useTranslation();

  const handleSubmit = async () => {
    // Validate email format
    const validation = validateEmail(email);
    if (!validation.valid) {
      setError(validation.error || 'Invalid email format');
      return;
    }

    setLoading(true);
    setError('');

    const authFn = mode === 'signup' ? signUpWithEmail : signInWithEmail;
    const response = await authFn(email);

    if (!response.error) {
      onSubmit(email);
    } else {
      let errorMessage = 'An error occurred';
      if (typeof response.error === 'object' && response.error !== null && 'message' in response.error) {
        errorMessage = (response.error.message as string) || 'An error occurred';
      }
      setError(errorMessage);
    }

    setLoading(false);
  };

  return (
    <div className="space-y-3">
      <EmailInput
        value={email}
        onChange={(value) => {
          setEmail(value as string);
          setError('');
        }}
        onEnter={() => { if (email.trim() && !loading) void handleSubmit(); }}
        error={_error || undefined}
        disabled={loading}
      />
      <button
        type="button"
        onClick={handleSubmit}
        disabled={!email.trim() || loading}
        className="auth-primary"
      >
        {loading ? t('authVerifying') : t('continue_with_email_button')}
        {!loading && <ArrowRight size={18} />}
      </button>
    </div>
  );
}
