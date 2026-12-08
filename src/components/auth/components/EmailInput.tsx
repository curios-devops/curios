import { Mail } from "lucide-react";
import { useTranslation } from "../../../hooks/useTranslation.ts";

interface EmailInputProps {
  value: string;
  onChange: (value: string) => void;
  onEnter?: () => void;
  error?: string;
  disabled?: boolean;
}

// A glass pill with a mail icon (usepunk.ai's login): hairline border, brighter on focus.
export default function EmailInput({ value, onChange, onEnter, error, disabled }: EmailInputProps) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      <label className="relative block">
        <Mail size={17} aria-hidden className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--ui-text-muted)' }} />
        <input
          type="email"
          autoComplete="email"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') onEnter?.(); }}
          placeholder={t("authEmailAddress")}
          disabled={disabled}
          aria-invalid={!!error}
          className="auth-field"
        />
      </label>
      {error && <p className="text-sm text-red-500 pl-1">{error}</p>}
    </div>
  );
}
