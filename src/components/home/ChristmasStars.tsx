// Christmas landing, Space theme: in place of the snow, a sky of tiny stars over the headline, never
// below the top of the question box. Each star fades in, shines and fades out, then comes back
// somewhere else, so the sky keeps changing. One Christmas star, much bigger than the rest, glows
// slowly: its light stretches a little along its four points, in a cross, never a round halo. Tilted
// 15°. Ink only (white at night, black by day), as Space is black and
// white. No JS per frame: CSS runs the fades, and a star only moves while it's invisible (at the end
// of each fade). Reduced motion: still stars.
import { useEffect, useRef } from 'react';

const STARS = 28; // half the first sky: quieter

const place = (el: HTMLElement) => {
  el.style.left = `${Math.random() * 98 + 1}%`;
  el.style.top = `${Math.random() * 94 + 2}%`;
};

export default function ChristmasStars() {
  const skyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sky = skyRef.current;
    if (!sky) return;
    // The sky ends at the top of the question box.
    const fit = () => {
      const box = document.querySelector('.home-composer-enter');
      const parent = sky.offsetParent ?? document.body;
      if (!box) return;
      const h = box.getBoundingClientRect().top - parent.getBoundingClientRect().top - 12;
      sky.style.height = `${Math.max(120, Math.round(h))}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(document.body);
    // The fade's end: the star is invisible, so it moves to a new spot for its next shine.
    const onCycle = (e: AnimationEvent) => {
      if (e.animationName === 'star-blink' && e.target instanceof HTMLElement) place(e.target);
    };
    sky.addEventListener('animationiteration', onCycle);
    return () => { ro.disconnect(); sky.removeEventListener('animationiteration', onCycle); };
  }, []);

  return (
    <div ref={skyRef} aria-hidden className="christmas-stars">
      {Array.from({ length: STARS }, (_, i) => {
        const size = 1 + Math.random() * 1.6;
        return (
          <span
            key={i}
            ref={(el) => { if (el && !el.style.left) place(el); }}
            style={{
              width: size,
              height: size,
              ['--peak' as string]: (0.2 + Math.random() * 0.35).toFixed(2),
              animationDelay: `${-Math.random() * 11}s`,
              animationDuration: `${6 + Math.random() * 5}s`,
            }}
          />
        );
      })}
      {/* The Christmas star: four long points and a soft glow that stretches along them. */}
      <div className="christmas-stars__star">
        <span className="christmas-stars__rays" />
        <svg viewBox="0 0 24 24" width="24" height="24">
          <path d="M12 0 L13.4 10.6 L24 12 L13.4 13.4 L12 24 L10.6 13.4 L0 12 L10.6 10.6 Z" fill="currentColor" />
        </svg>
      </div>
    </div>
  );
}
