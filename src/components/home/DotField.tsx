// Space, on a return visit (after alphasignal.ai/newsletter): a field of fine dots, one per 4 px,
// in the ink color. It is born at the question box and opens outward in a wide ellipse, its front a
// little brighter, until it fills the screen; then it barely breathes (each dot dims and brightens
// slowly on its own). Brighter round the box, fading out towards the bottom of the screen.
// One canvas at CSS-pixel resolution, redrawn ~15 times a second once the field is open, and not
// at all while it is scrolled out of view. Reduced motion: the open field, still.
import { useEffect, useRef } from 'react';

const PITCH = 4;          // px between dots
const OPEN_MS = 2000;     // the field opens in this long
const DELAY_MS = 250;     // after the question box has risen in
const FRONT = 70;         // px: the brighter band at the opening edge
const STRETCH = 1.35;     // wider than tall
const FPS = 15;           // once open

// A stable 0..1 value per dot (no Math.random per frame).
const hash = (i: number) => {
  let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
};

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

export default function DotField({ dark }: { dark: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const peak = dark ? 0.34 : 0.22;
    const [r, g, b] = (getComputedStyle(canvas).color.match(/\d+/g) ?? ['255', '255', '255']).map(Number);

    let w = 0, h = 0, img: ImageData | null = null;
    // Per dot: pixel offset, distance from the box (ellipse), its own level and rhythm.
    let off = new Int32Array(0), dist = new Float32Array(0), level = new Float32Array(0), phase = new Float32Array(0), speed = new Float32Array(0);
    let maxR = 1;

    const setup = () => {
      w = Math.max(1, canvas.clientWidth); h = Math.max(1, canvas.clientHeight);
      canvas.width = w; canvas.height = h;
      img = ctx.createImageData(w, h);
      const box = document.querySelector('.home-composer-enter')?.getBoundingClientRect();
      const top = canvas.getBoundingClientRect().top;
      const ox = box ? box.left + box.width / 2 : w / 2;
      const oy = box ? box.top - top + box.height / 2 : h / 2;
      const cols = Math.ceil(w / PITCH), rows = Math.ceil(h / PITCH), n = cols * rows;
      off = new Int32Array(n); dist = new Float32Array(n); level = new Float32Array(n); phase = new Float32Array(n); speed = new Float32Array(n);
      maxR = 1;
      for (let y = 0, i = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++, i++) {
          const px = x * PITCH + 1, py = y * PITCH + 1;
          off[i] = (py * w + px) * 4;
          const d = Math.hypot((px - ox) / STRETCH, py - oy);
          dist[i] = d; if (d > maxR) maxR = d;
          const v = hash(i);
          // Like film grain: about half the dots are lit, at uneven levels; fading near the bottom.
          const bottom = Math.min(1, Math.max(0, (h - py) / (h * 0.3)));
          level[i] = v < 0.45 ? 0 : (v - 0.45) / 0.55 * bottom;
          phase[i] = hash(i + 7919) * Math.PI * 2;
          speed[i] = 0.4 + hash(i + 104729) * 0.9;
        }
      }
    };

    const draw = (ms: number, radius: number) => {
      if (!img) return;
      const data = img.data, t = ms / 1000, open = radius >= maxR;
      for (let i = 0; i < off.length; i++) {
        const o = off[i];
        let a = 0;
        if (level[i] > 0 && dist[i] <= radius) {
          const near = 1 - 0.5 * (dist[i] / maxR);                       // brighter round the box
          const breathe = reduced ? 1 : 0.75 + 0.25 * Math.sin(t * speed[i] + phase[i]);
          const front = open ? 1 : 1 + 1.6 * Math.max(0, 1 - (radius - dist[i]) / FRONT);
          a = Math.min(1, peak * level[i] * near * breathe * front);
        }
        data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = a * 255;
      }
      ctx.putImageData(img, 0, 0);
    };

    setup();
    if (reduced) { draw(0, Infinity); return; }

    let raf = 0, last = 0;
    const start = performance.now() + DELAY_MS;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now < start) return;
      const opening = now - start < OPEN_MS;
      if (!opening && now - last < 1000 / FPS) return;
      if (canvas.getBoundingClientRect().bottom < 0) return; // scrolled away
      last = now;
      draw(now, opening ? easeOut((now - start) / OPEN_MS) * maxR : Infinity);
    };
    raf = requestAnimationFrame(tick);
    const ro = new ResizeObserver(() => { if (canvas.clientWidth !== w || canvas.clientHeight !== h) setup(); });
    ro.observe(canvas);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [dark]);

  return <canvas ref={ref} aria-hidden className="dot-field" />;
}
