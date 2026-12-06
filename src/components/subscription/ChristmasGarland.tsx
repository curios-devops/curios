// Christmas promo (app-settings.md → PROMO_STYLE = GARLAND): a garland of coloured lights hung across
// the top of the pricing window. A thin dark wire in two soft swags, small bulbs that twinkle out
// of step. Colours: the logo red and the map palette's inks. Still with reduced motion.
const BULB_COLORS = ['#E5484D', '#4E8C3F', '#FFC400', '#3C78B8', '#6A55C9'];
const BULBS = 15;
const W = 600;
const SAG = 22;

/** Height of the wire at x: two swags (sine arches) across the width. */
const wireY = (x: number) => 8 + SAG * Math.abs(Math.sin((x / W) * Math.PI * 2));

export default function ChristmasGarland() {
  const wire = Array.from({ length: 61 }, (_, i) => {
    const x = (i / 60) * W;
    return `${i ? 'L' : 'M'}${x.toFixed(1)} ${wireY(x).toFixed(1)}`;
  }).join(' ');
  return (
    <div aria-hidden className="-mx-5 sm:-mx-8 -mt-5 sm:-mt-8 mb-2 pointer-events-none">
      <style>{`
        @keyframes garland-twinkle { 0%, 100% { opacity: 1; } 50% { opacity: .45; } }
        .garland-bulb { animation: garland-twinkle 2.4s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .garland-bulb { animation: none; } }
      `}</style>
      <svg viewBox={`0 0 ${W} 48`} preserveAspectRatio="none" className="block w-full h-12">
        <path d={wire} fill="none" stroke="currentColor" strokeOpacity=".35" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      {/* Bulbs in HTML over the stretched wire, so they stay round at any width. */}
      <div className="relative -mt-12 h-12">
        {Array.from({ length: BULBS }, (_, i) => {
          const x = ((i + 0.5) / BULBS) * W;
          const color = BULB_COLORS[i % BULB_COLORS.length];
          return (
            <span
              key={i}
              className="garland-bulb absolute h-[11px] w-[8px] rounded-full"
              style={{
                left: `${(x / W) * 100}%`,
                top: `${((wireY(x) + 2) / 48) * 100}%`,
                transform: 'translateX(-50%)',
                backgroundColor: color,
                boxShadow: `0 0 8px 1px ${color}99`,
                animationDelay: `${(i * 0.37) % 2.4}s`,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
