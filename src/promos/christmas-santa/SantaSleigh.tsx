// Christmas 2026 promo: Santa in his sleigh, pulled by two reindeer, rises once across the
// pricing window, from low on the left, over the Premium price, to high on the right, with a gentle
// bob and sleigh bells (sleighBells.ts), then is gone. The prices halve as he passes over them
// (index.tsx, dropAtMs). Flat shapes only. Not shown, and silent, with reduced motion.
import { useEffect } from 'react';
import { playSleighBells } from './sleighBells';

/** The flight, in seconds; index.tsx drops the price at its middle. */
export const FLIGHT_S = 4.4;

export default function SantaSleigh() {
  useEffect(() => playSleighBells(FLIGHT_S), []);
  return (
    <div aria-hidden className="santa-flight pointer-events-none absolute left-1/2 top-full mt-1 z-10">
      <style>{`
        .santa-flight { animation: santa-cross ${FLIGHT_S}s cubic-bezier(0.45, 0.1, 0.55, 0.9) both; }
        .santa-flight svg { animation: santa-bob 0.8s ease-in-out infinite alternate; }
        /* Rising: from under the price on the left, over it at the middle, up and out on the right. */
        @keyframes santa-cross {
          from { transform: translate(calc(-50vw - 196px), 90px) rotate(-8deg); }
          50% { transform: translate(-98px, -44px) rotate(-8deg); }
          94% { opacity: 1; }
          to { transform: translate(50vw, -190px) rotate(-10deg); opacity: 0; }
        }
        @keyframes santa-bob { from { translate: 0 -4px; } to { translate: 0 4px; } }
        @media (prefers-reduced-motion: reduce) { .santa-flight { display: none; } }
      `}</style>
      <svg width="196" height="53" viewBox="0 0 112 30">
        {/* Reins from the sleigh to the reindeer. */}
        <path d="M30 15 L62 13 L90 11" fill="none" stroke="#8A5A2B" strokeWidth="1" />
        {/* Sleigh: red body on a gold runner. */}
        <path d="M4 12 H30 Q34 12 33 18 L31 22 H8 Q4 22 4 18 Z" fill="#E5484D" />
        <path d="M2 25 H30 Q35 25 36 21" fill="none" stroke="#FFC400" strokeWidth="1.6" strokeLinecap="round" />
        {/* Santa: red coat, white beard, red hat with a white bobble. */}
        <circle cx="18" cy="9" r="4.5" fill="#E5484D" />
        <circle cx="21" cy="6" r="2.4" fill="#F6D7B8" />
        <path d="M19 7.5 Q22 11 24 7.5" fill="#FFFFFF" />
        <path d="M18 4.5 L24 4 L20 0.5 Z" fill="#E5484D" />
        <circle cx="19.5" cy="0.8" r="1.1" fill="#FFFFFF" />
        {/* Two reindeer: brown body, legs, head and antlers; the front one has the red nose. */}
        {[0, 1].map((i) => {
          const x = 52 + i * 28;
          return (
            <g key={i}>
              <ellipse cx={x} cy={14} rx={8} ry={3.6} fill="#8A5A2B" />
              <path d={`M${x - 5} 17 L${x - 8} 22 M${x - 2} 17 L${x - 1} 22 M${x + 3} 17 L${x + 1} 22 M${x + 6} 16 L${x + 9} 21`} stroke="#8A5A2B" strokeWidth="1.3" strokeLinecap="round" />
              <path d={`M${x + 6} 12 L${x + 10} 7`} stroke="#8A5A2B" strokeWidth="2" strokeLinecap="round" />
              <circle cx={x + 11} cy={6.5} r={2.4} fill="#8A5A2B" />
              <path d={`M${x + 10} 4.5 L${x + 8} 0.5 M${x + 9} 2.5 L${x + 7} 2.5 M${x + 12} 4.5 L${x + 13} 0.5`} stroke="#C49A6C" strokeWidth="1" strokeLinecap="round" />
              {i === 1 && <circle cx={x + 13.5} cy={7} r={1.3} fill="#E5484D" />}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
