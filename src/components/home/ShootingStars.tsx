// Space home: now and then (every 9-20 s) a shooting star crosses the top of the sky: a thin ink
// line, bright at its head, that slides down at a slant for about a second and fades. One at a
// time, never while the tab is hidden; none with reduced motion. CSS runs each flight
// (home.css → .shooting-star); this only picks where and when.
import { useEffect, useRef } from 'react';

const between = (a: number, b: number) => a + Math.random() * (b - a);

export default function ShootingStars() {
  const skyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sky = skyRef.current;
    if (!sky || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timer = 0;
    const launch = () => {
      if (!document.hidden) {
        const star = document.createElement('span');
        star.className = 'shooting-star';
        // Heading down-right or down-left, from the upper part of the sky.
        const right = Math.random() < 0.5;
        star.style.left = `${right ? between(5, 55) : between(45, 95)}%`;
        star.style.top = `${between(4, 40)}%`;
        star.style.setProperty('--angle', `${right ? between(18, 32) : between(148, 162)}deg`);
        star.style.setProperty('--run', `${Math.round(between(220, 340))}px`);
        star.addEventListener('animationend', () => star.remove(), { once: true });
        sky.appendChild(star);
      }
      timer = window.setTimeout(launch, between(9000, 20000));
    };
    timer = window.setTimeout(launch, between(3000, 7000));
    return () => window.clearTimeout(timer);
  }, []);

  return <div ref={skyRef} aria-hidden className="shooting-stars" />;
}
