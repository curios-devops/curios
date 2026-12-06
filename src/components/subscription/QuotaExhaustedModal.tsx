import { useState } from 'react';
import { X, BatteryWarning } from 'lucide-react';
import { useTranslation } from '../../hooks/useTranslation';
import CreditPack from './CreditPack';
import { useTheme } from '../theme/ThemeContext';

interface QuotaExhaustedModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Situation-specific text (e.g. from requestProAccess); replaces the default body. */
  message?: string;
}

// Shown to Pro subscribers who have used their plan's credits for now: the allowance refills
// (day / week / month); meanwhile they can buy the credit pack.
export default function QuotaExhaustedModal({ isOpen, onClose, message }: QuotaExhaustedModalProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  return (
    <div className={`fixed inset-0 ${theme === 'dark' ? 'bg-black/70' : 'bg-gray-500/50'} flex items-center justify-center z-50`}>
      <div className={`${theme === 'dark' ? 'bg-night-850' : 'bg-white'} w-full max-w-[560px] p-6 sm:p-8 max-h-[100dvh] overflow-y-auto rounded-2xl relative text-center`}>
        <button
          onClick={onClose}
          className={`absolute top-5 right-5 ${theme === 'dark' ? 'text-gray-400 hover:text-white' : 'text-gray-500 hover:text-gray-700'} transition-colors`}
        >
          <X size={20} />
        </button>

        <div className="flex justify-center mb-4 mt-2">
          <BatteryWarning size={40} style={{ color: 'var(--accent-primary)' }} />
        </div>

        <h2 className={`text-2xl font-semibold mb-2 ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`}>
          {t('quotaExhaustedTitle') || "You're out of Pro Credits"}
        </h2>
        <p className={`text-sm mb-6 ${theme === 'dark' ? 'text-gray-400' : 'text-gray-600'}`}>
          {message || t('quotaExhaustedBody') || 'Your daily Pro Credits are used up. They refresh tomorrow.'}
        </p>

        {error && <p className="mb-3 text-red-500 text-sm">{error}</p>}
        <div className="text-left mb-4"><CreditPack onError={setError} /></div>

        <button
          onClick={onClose}
          className="w-full py-3 rounded-lg text-[var(--ui-text-on-accent)] transition-colors"
          style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--ui-text-on-accent)' }}
        >
          {t('gotIt') || 'Got it'}
        </button>
      </div>
    </div>
  );
}
