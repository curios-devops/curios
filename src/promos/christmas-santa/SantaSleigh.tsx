// Christmas 2026 promo: a tiny Santa in his sleigh, pulled by two reindeer, flies
// once across the pricing window just under the Premium price, left to right, with a gentle bob,
// then is gone. The price drops as he passes over it (index.tsx, dropAtMs). Flat shapes only.
// Not shown with reduced motion.

export default function SantaSleigh() {
  return (
    <div aria-hidden className="santa-flight pointer-events-none absolute left-1/2 top-full mt-1 z-10">
      <style>{`
        .santa-flight { animation: santa-cross 2.6s linear both; }
        .santa-flight svg { animation: santa-bob 0.65s ease-in-out infinite alternate; }
        @keyframes santa-cross {
          from { transform: translateX(calc(-50vw - 112px)); }
          96% { opacity: 1; }
          to { transform: translateX(50vw); opacity: 0; }
        }
        @keyframes santa-bob { from { translate: 0 -3px; } to { translate: 0 3px; } }
        @media (prefers-reduced-motion: reduce) { .santa-flight { display: none; } }
      `}</style>
      <svg width="112" height="30" viewBox="0 0 112 30">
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
