import { useEffect, useRef, useState } from 'react';
import { CircleAlert } from 'lucide-react';
import { useTranslation } from '../../../hooks/useTranslation';
import { verifyOtp } from '../../../lib/auth';
import { celebrate } from '../../../utils/confetti';
import { signInWithEmail, signUpWithEmail } from '../../../commonApp/auth/authService';
import AuthShell from './AuthShell';

interface VerificationModalProps {
  email: string;
  mode?: 'login' | 'signup';
  onClose: () => void;
  /** Back to the email step ("Change"). */
  onChangeEmail?: () => void;
}

const LENGTH = 6;
const RESEND_SECONDS = 30;

/**
 * OTP verification, after gluestack.io's pattern: a little picture over soft rings, "Enter the code",
 * "Sent to <email> · Change", six boxes (type, paste or let the phone fill them; it checks itself at
 * the sixth digit), and "Resend code in 0:30" with a ring that runs down. The email's link still
 * works too.
 */
export default function VerificationModal({ email, mode = 'login', onClose, onChangeEmail }: VerificationModalProps) {
  const { t } = useTranslation();
  const [digits, setDigits] = useState<string[]>(() => Array(LENGTH).fill(''));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(RESEND_SECONDS);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => { boxes.current[0]?.focus(); }, []);
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const check = async (code: string) => {
    setBusy(true);
    setError('');
    const res = await verifyOtp(email, code);
    if (!res.error && (res.user || res.session)) {
      celebrate();
      setTimeout(onClose, 600); // the session hook picks up the sign-in
      return;
    }
    setError(t('authBadCode'));
    setDigits(Array(LENGTH).fill(''));
    setBusy(false);
    boxes.current[0]?.focus();
  };

  const fill = (from: number, text: string) => {
    const clean = text.replace(/\D/g, '').slice(0, LENGTH - from);
    if (!clean) return;
    const next = [...digits];
    clean.split('').forEach((d, i) => { next[from + i] = d; });
    setDigits(next);
    setError('');
    const at = Math.min(from + clean.length, LENGTH - 1);
    boxes.current[at]?.focus();
    if (next.every(Boolean)) void check(next.join(''));
  };

  const onKey = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[i] && i > 0) {
      const next = [...digits];
      next[i - 1] = '';
      setDigits(next);
      boxes.current[i - 1]?.focus();
      e.preventDefault();
    }
  };

  const paste = async () => {
    try { fill(0, await navigator.clipboard.readText()); } catch { /* clipboard blocked */ }
  };

  const resend = async () => {
    setWait(RESEND_SECONDS);
    setError('');
    await (mode === 'signup' ? signUpWithEmail : signInWithEmail)(email);
  };

  const picture = (
    <div className="auth-otp-art mb-6" aria-hidden>
      <span className="auth-otp-rings" />
      <span className="auth-otp-phone"><i /><i /><i /></span>
      <span className="auth-otp-bubble"><i /><i /><i /></span>
    </div>
  );

  return (
    <AuthShell
      space={mode === 'signup'}
      center={mode !== 'signup'}
      icon={picture}
      title={t('authEnterCode')}
      subtitle={<>{t('authSentTo')} <b style={{ color: 'var(--ui-text-primary)' }}>{email}</b>{onChangeEmail && <> <button type="button" className="font-semibold hover:underline" style={{ color: 'var(--accent-primary)' }} onClick={onChangeEmail}>{t('authChange')}</button></>}</>}
      onClose={onClose}
      onBack={onChangeEmail}
    >
      <div className="flex items-center justify-center gap-2 sm:gap-2.5" onPaste={(e) => { e.preventDefault(); fill(0, e.clipboardData.getData('text')); }}>
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => { boxes.current[i] = el; }}
            value={d}
            inputMode="numeric"
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            aria-label={`${i + 1}`}
            disabled={busy}
            maxLength={LENGTH}
            onChange={(e) => fill(i, e.target.value)}
            onKeyDown={(e) => onKey(i, e)}
            className="auth-otp-box"
            data-filled={d ? '' : undefined}
            data-error={error ? '' : undefined}
          />
        ))}
      </div>
      {error && (
        <p className="mt-4 flex items-center justify-center gap-1.5 text-sm text-red-500"><CircleAlert size={15} />{error}</p>
      )}
      <div className="mt-6 flex flex-col items-center gap-3 text-sm" style={{ color: 'var(--ui-text-muted)' }}>
        {busy ? (
          <span className="flex items-center gap-2"><span className="auth-spin" />{t('authVerifying')}</span>
        ) : wait > 0 ? (
          <span className="flex items-center gap-2">
            <span className="auth-countdown" style={{ ['--p' as string]: `${(wait / RESEND_SECONDS) * 100}%` }} />
            {t('authResendIn')} <b style={{ color: 'var(--ui-text-primary)' }}>0:{String(wait).padStart(2, '0')}</b>
          </span>
        ) : (
          <button type="button" onClick={resend} className="font-semibold hover:underline" style={{ color: 'var(--accent-primary)' }}>{t('authResend')}</button>
        )}
        <button type="button" onClick={paste} className="font-semibold" style={{ color: 'var(--accent-primary)' }}>{t('authPaste')}</button>
        <span className="text-xs">{t('authOrLink')}</span>
      </div>
    </AuthShell>
  );
}
