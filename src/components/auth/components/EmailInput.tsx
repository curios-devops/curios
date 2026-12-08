import { useTranslation } from "../../../hooks/useTranslation.ts";

interface EmailInputProps {
  value: string;
  onChange: (value: string) => void;
  onEnter?: () => void;
  error?: string;
  disabled?: boolean;
}

// A tall soft field (gluestack's sign-in): filled, hairline border, accent ring on focus.
export default function EmailInput({ value, onChange, onEnter, error, disabled }: EmailInputProps) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      <input
        type="email"
        autoComplete="email"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') onEnter?.(); }}
        placeholder={t("enter_email")}
        disabled={disabled}
        aria-invalid={!!error}
        className="auth-field"
      />
      {error && <p className="text-sm text-red-500 pl-1">{error}</p>}
    </div>
  );
}
