// Christmas landing: a light, slow snowfall behind the welcome headline. Few small flakes in the
// muted ink (so they show on paper and on night pages alike), fixed per load, no JS per frame.
// Gone with reduced motion.
import { useMemo } from 'react';

const FLAKES = 22;

export default function ChristmasSnow() {
  const flakes = useMemo(
    () =>
      Array.from({ length: FLAKES }, (_, i) => ({
        left: (i * 97) % 100 + Math.random() * 3, // spread across the width, never in clumps
        size: 3 + Math.random() * 3,
        delay: -Math.random() * 14,
        duration: 11 + Math.random() * 7,
        drift: (Math.random() - 0.5) * 40,
      })),
    [],
  );
  return (
    <div aria-hidden className="christmas-snow">
      {flakes.map((f, i) => (
        <span
          key={i}
          style={{
            left: `${f.left}%`,
            width: f.size,
            height: f.size,
            animationDelay: `${f.delay}s`,
            animationDuration: `${f.duration}s`,
            ['--drift' as string]: `${f.drift}px`,
          }}
        />
      ))}
    </div>
  );
}
