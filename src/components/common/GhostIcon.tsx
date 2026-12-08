// The incognito ghost: an arcade-style ghost (round head, wavy hem, eyes looking aside), in the
// current colour with eyes in `eyeColor`.
export default function GhostIcon({ size = 18, eyeColor = 'var(--ui-bg-primary)' }: { size?: number; eyeColor?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path d="M4 21.5V11a8 8 0 0 1 16 0v10.5l-2.67-2.2-2.66 2.2L12 19.3l-2.67 2.2-2.66-2.2L4 21.5Z" fill="currentColor" />
      <circle cx="9" cy="11" r="2.3" fill={eyeColor} />
      <circle cx="15" cy="11" r="2.3" fill={eyeColor} />
      <circle cx="9.9" cy="11.5" r="1.1" fill="currentColor" />
      <circle cx="15.9" cy="11.5" r="1.1" fill="currentColor" />
    </svg>
  );
}
