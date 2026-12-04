import { useEffect, useRef } from 'react';

/**
 * The Home backdrop, after motionsites.ai's tile wall: rounded tiles in front of a light. Near the
 * pointer the tiles are pulled out of the screen — a soft gaussian bump that also tilts them like a
 * dome — so they spread apart in perspective and the light behind leaks through the joints, and
 * their edges catch it. A ripple runs out from the headline once on load. Touch screens have no
 * pointer, so a slow virtual one wanders the field. With reduced motion the tiles stay flat.
 * CSS 3D transforms only (no WebGL); the loop sleeps whenever nothing moves. Decorative, aria-hidden.
 */
const LIFT = 1; // peak pull, in tiles
const SIGMA = 0.9; // bump width, in tiles
const RIPPLE = { speed: 10, width: 0.55, height: 0.45, fade: 10 };

export default function HomeTiles() {
  const rootRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const grid = gridRef.current;
    if (!root || !grid) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    let step = 0;
    let tiles: { el: HTMLElement; x: number; y: number; lift: number; tx: number; ty: number }[] = [];
    let light = { x: 0, y: 0 };
    const build = () => {
      const w = root.clientWidth;
      const h = root.clientHeight;
      const tile = w <= 640 ? 44 : 56;
      step = Math.round(tile * 1.06);
      root.style.setProperty('--tile', `${tile}px`);
      grid.style.perspective = `${step * 12}px`;
      light = { x: w / 2, y: Math.min(h * 0.34, 300) };
      root.style.setProperty('--light-x', `${light.x}px`);
      root.style.setProperty('--light-y', `${light.y}px`);
      // Columns centred on the light, so the field is symmetric around the headline.
      const cols = Math.ceil(w / step / 2) + 1;
      const rows = Math.ceil(h / step) + 1;
      grid.replaceChildren();
      tiles = [];
      for (let c = -cols; c <= cols; c++) {
        for (let r = 0; r < rows; r++) {
          const el = document.createElement('span');
          el.className = 'home-tile';
          const x = light.x + c * step;
          const y = r * step + step / 2 - 8;
          el.style.left = `${x}px`;
          el.style.top = `${y}px`;
          grid.appendChild(el);
          tiles.push({ el, x, y, lift: 0, tx: 0, ty: 0 });
        }
      }
    };
    build();
    if (reduced) {
      const ro = new ResizeObserver(build);
      ro.observe(root);
      return () => ro.disconnect();
    }

    let pointer: { x: number; y: number } | null = null;
    let hover = 0;
    let rippleStart: number | null = performance.now() + 250;
    let frame = 0;
    let last = performance.now();
    let visible = true;

    const tick = (now: number) => {
      frame = 0;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      // Touch: a virtual pointer drifting slowly across the field (a long Lissajous loop).
      if (!finePointer) {
        const t = now / 1000;
        pointer = { x: light.x + Math.sin(t * 0.21) * root.clientWidth * 0.42, y: light.y + 40 + Math.sin(t * 0.33 + 1) * 150 };
      }
      hover += ((pointer ? (finePointer ? 1 : 0.7) : 0) - hover) * (1 - Math.exp(-dt * 6));
      const k = 1 - Math.exp(-dt * 9);
      const ripple = rippleStart === null || now < rippleStart ? null : ((now - rippleStart) / 1000) * RIPPLE.speed * SIGMA;
      let moving = hover > 0.001 || ripple !== null || !finePointer;
      for (const t of tiles) {
        const dx = pointer ? (t.x - pointer.x) / step : 0;
        const dy = pointer ? (t.y - pointer.y) / step : 0;
        const bump = pointer ? LIFT * Math.exp(-(dx * dx + dy * dy) / (2 * SIGMA * SIGMA)) * hover : 0;
        let wave = 0;
        let rx = 0;
        let ry = 0;
        if (ripple !== null) {
          const px = (t.x - light.x) / step;
          const py = (t.y - light.y) / step;
          const p = Math.hypot(px, py) || 1e-6;
          const wdt = RIPPLE.width * SIGMA;
          wave = RIPPLE.height * LIFT * Math.exp(-((p - ripple) ** 2) / (2 * wdt * wdt)) * Math.exp(-p / (RIPPLE.fade * SIGMA));
          const g = (p - ripple) / p;
          rx = px * g * wave;
          ry = py * g * wave;
        }
        const target = bump + wave;
        t.lift += (target - t.lift) * k;
        const sum = target || 1;
        const vx = (dx * bump + rx) / sum;
        const vy = (dy * bump + ry) / sum;
        const b = (t.lift / (SIGMA * SIGMA)) * 0.45;
        t.tx += (-vy * b - t.tx) * k;
        t.ty += (vx * b - t.ty) * k;
        if (t.lift > 5e-4) moving = true;
        t.el.style.transform = t.lift > 5e-4
          ? `translate3d(-50%, -50%, ${(t.lift * step).toFixed(2)}px) rotateX(${t.tx.toFixed(4)}rad) rotateY(${t.ty.toFixed(4)}rad)`
          : 'translate(-50%, -50%)';
        t.el.style.setProperty('--l', Math.min(1, t.lift).toFixed(3));
      }
      if (ripple !== null && ripple > 40) rippleStart = null;
      if (moving && visible) frame = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (!frame && visible) { last = performance.now(); frame = requestAnimationFrame(tick); }
    };

    const onMove = (e: PointerEvent) => {
      const r = root.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      pointer = y >= 0 && y <= r.height ? { x, y } : null;
      wake();
    };
    const onLeave = () => { pointer = null; wake(); };
    if (finePointer) {
      window.addEventListener('pointermove', onMove, { passive: true });
      document.documentElement.addEventListener('pointerleave', onLeave);
    }
    const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); });
    io.observe(root);
    const ro = new ResizeObserver(() => { build(); wake(); });
    ro.observe(root);
    wake();
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      io.disconnect();
      ro.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={rootRef} className="home-tiles" aria-hidden>
      <div className="home-tiles__backlight" />
      <div ref={gridRef} className="home-tiles__grid" />
    </div>
  );
}
