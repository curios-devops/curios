import { useEffect, useId, useRef, useState } from 'react';

const TILE = 56; // px, plus a 6 px joint
const PITCH = 62;

/**
 * The Home backdrop: a field of rounded tiles lit faintly from behind. On a mouse the light follows
 * the pointer; on touch screens it drifts on its own (CSS); with reduced motion it stays still.
 * Purely decorative — no clicks, hidden from assistive tech.
 */
export default function HomeTiles() {
  const rootRef = useRef<HTMLDivElement>(null);
  const lightRef = useRef<HTMLDivElement>(null);
  const patternId = `home-tiles-${useId().replace(/:/g, '')}`;
  const [small, setSmall] = useState(() => window.matchMedia('(max-width: 640px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)');
    const onChange = () => setSmall(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    const light = lightRef.current;
    if (!root || !light) return;
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!finePointer.matches || reduced.matches) return;

    let frame = 0;
    let x = 0;
    let y = 0;
    const paint = () => {
      frame = 0;
      light.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    };
    const onMove = (e: PointerEvent) => {
      const r = root.getBoundingClientRect();
      x = e.clientX - r.left;
      y = e.clientY - r.top;
      root.dataset.lit = String(y >= 0 && y <= r.height);
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const onLeave = () => { root.dataset.lit = 'false'; };
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={rootRef} className="home-tiles" data-lit="false" aria-hidden>
      <div className="home-tiles__ambient" />
      <div ref={lightRef} className="home-tiles__light" />
      <svg>
        <defs>
          {/* Phones get smaller tiles (≈ 44 px) so the field reads as texture, not as blocks. */}
          <pattern id={patternId} width={PITCH} height={PITCH} patternUnits="userSpaceOnUse" x="-31" y="-12" patternTransform={small ? 'scale(0.78)' : undefined}>
            <rect className="home-tiles__tile" x="3.5" y="3.5" width={TILE - 1} height={TILE - 1} rx="12" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${patternId})`} />
      </svg>
    </div>
  );
}
