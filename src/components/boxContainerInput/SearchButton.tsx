import { ArrowUp } from 'lucide-react';
import { useAccentColor } from '../../hooks/useAccentColor';

interface SearchButtonProps {
  onClick: () => void;
  disabled: boolean;
  isActive: boolean;
  isRouting?: boolean;
}

export default function SearchButton({ onClick, disabled, isRouting = false }: SearchButtonProps) {
  const accentColor = useAccentColor();
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`
        home-send w-9 h-9 sm:w-10 sm:h-10 rounded-full
        flex items-center justify-center
        ${disabled ? 'cursor-not-allowed' : ''}
      `}
      // The slow ring of light only while it waits to be pressed (not while routing).
      data-ring={!disabled && !isRouting}
      style={{
        backgroundColor: accentColor.primary,
      }}
      onMouseEnter={(e) => {
        if (!disabled) {
          e.currentTarget.style.backgroundColor = accentColor.hover;
        }
      }}
      onMouseLeave={(e) => {
        if (!disabled) {
          e.currentTarget.style.backgroundColor = accentColor.primary;
        }
      }}
      aria-label="Search"
    >
      {isRouting ? (
        <div className="w-4 h-4 border-2 border-[var(--ui-text-on-accent)] border-t-transparent rounded-full animate-spin" />
      ) : (
        <ArrowUp
          size={18}
          strokeWidth={2}
          className="transition-colors duration-250 ease-in-out text-[var(--ui-text-on-accent)]"
        />
      )}
    </button>
  );
}