// Christmas landing, Space theme: in place of the snow, a few tiny stars that twinkle (they dim
// and come back, never go out) and one Christmas star, a little bigger, that glows slowly. Ink
// only (white at night, black by day), as Space is black and white. Fixed per load, no JS per
// frame. Reduced motion: still stars.
import { useMemo } from 'react';

const STARS = 26;

export default function ChristmasStars() {
  const stars = useMemo(
    () =>
      Array.from({ length: STARS }, (_, i) => ({
        left: ((i * 37) % 100) + Math.random() * 3, // spread across the width, never in clumps
        top: Math.random() * 62, // the sky above and around the headline
        size: 1.5 + Math.random() * 1.5,
        delay: -Math.random() * 6,
        duration: 2.8 + Math.random() * 3.2,
      })),
    [],
  );
  return (
    <div aria-hidden className="christmas-stars">
      {stars.map((s, i) => (
        <span
          key={i}
          style={{
            left: `${s.left}%`,
            top: `${s.top}%`,
            width: s.size,
            height: s.size,
            animationDelay: `${s.delay}s`,
            animationDuration: `${s.duration}s`,
          }}
        />
      ))}
      {/* The Christmas star: four long points and a soft halo. */}
      <svg className="christmas-stars__star" viewBox="0 0 24 24" width="22" height="22">
        <path d="M12 0 L13.4 10.6 L24 12 L13.4 13.4 L12 24 L10.6 13.4 L0 12 L10.6 10.6 Z" fill="currentColor" />
      </svg>
    </div>
  );
}
