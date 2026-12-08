
interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

export default function ToggleSwitch({ checked, onChange, disabled = false }: ToggleSwitchProps) {
  return (
    <div className={`relative inline-block w-11 h-6 ${disabled ? 'opacity-50' : ''}`}>
      <input
        type="checkbox"
        className="sr-only peer"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <div className={`
        w-11 h-6 
        bg-night-800 
        peer-checked:bg-[var(--accent-primary)] 
        rounded-full 
        peer 
        peer-checked:after:translate-x-full 
        after:content-[''] 
        after:absolute 
        after:top-0.5 
        after:left-[2px] 
        after:bg-white 
        peer-checked:after:bg-[var(--ui-text-on-accent)] 
        after:rounded-full 
        after:h-5 
        after:w-5 
        after:transition-all
        ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}
      `} />
    </div>
  );
}
/**
 * The one format for an on/off setting beside a heading: optional name, the switch, then On/Off,
 * all in the same size and colour (Settings and the guest settings window, which is compact).
 */
export function LabeledSwitch({ label, checked, onChange, title, compact = false }: {
  label?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  title?: string;
  compact?: boolean;
}) {
  return (
    <label
      className={`flex items-center ${compact ? 'gap-1.5 text-xs' : 'gap-2 text-sm'} font-medium cursor-pointer`}
      style={{ color: 'var(--ui-text-secondary)' }}
      title={title}
    >
      {label}
      <ToggleSwitch checked={checked} onChange={onChange} />
      <span className="w-6">{checked ? 'On' : 'Off'}</span>
    </label>
  );
}
