interface DividerProps {
  text: string;
}

// "or continue with" between two hairlines.
export default function Divider({ text }: DividerProps) {
  return (
    <div className="flex items-center gap-3 text-sm" style={{ color: 'var(--ui-text-muted)' }}>
      <span className="h-px flex-1" style={{ background: 'var(--ui-border-default)' }} />
      {text}
      <span className="h-px flex-1" style={{ background: 'var(--ui-border-default)' }} />
    </div>
  );
}
