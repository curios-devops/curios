import { useEffect, useRef } from 'react';
import { useTheme } from '../theme/ThemeContext';
import { WALL, buildField, rippleDuration, stepField, unitPx, type Field, type Frame } from './tileField';

/**
 * The Home backdrop, after motionsites.ai's tile wall: rounded tiles that the pointer — or a
 * finger sliding over a phone, even while it scrolls — pulls out of the screen, in a gaussian bump that tilts them
 * like a dome; a ripple runs out from the headline once on load. Same geometry and motion in
 * every theme (tileField.ts).
 *  - Modern (dark): motionsites' own scene in WebGL, its colours and light (tileWallGL.ts).
 *  - Every other theme: the same tiles in CSS 3D, in the theme's colours, no light behind; they
 *    show most in the top corners and fade toward the centre and down (home.css).
 * Reduced motion: still tiles. Decorative, aria-hidden.
 */
export default function HomeTiles() {
  const { accentColor, theme } = useTheme();
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const gl = accentColor === 'modern' && isDark;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // The light sits at the headline's centre, as on motionsites.
    const frame = (): Frame => {
      const r = root.getBoundingClientRect();
      const title = document.querySelector('.home-title')?.getBoundingClientRect();
      const lightY = title ? title.top - r.top + title.height / 2 : Math.min(root.clientHeight * 0.34, 300);
      return { width: root.clientWidth, height: root.clientHeight, lightX: root.clientWidth / 2, lightY };
    };
    // Modern's wall ends about 300 px under the light (motionsites: 460 px from 80 px above the hero).
    const fit = () => {
      if (!gl) return;
      const h = `${Math.round(frame().lightY + 300)}px`;
      if (root.style.height !== h) root.style.height = h;
    };
    // Resizing changes the wall's own height, so react a frame later (no ResizeObserver loop).
    const observe = (fn: () => void) => {
      let id = 0;
      const ro = new ResizeObserver(() => { cancelAnimationFrame(id); id = requestAnimationFrame(fn); });
      ro.observe(root);
      return () => { cancelAnimationFrame(id); ro.disconnect(); };
    };
    fit();

    let wall: { setPointer: (p: { x: number; y: number } | null) => void; dispose: () => void } | null = null;
    let cancelled = false;
    let detach = () => {};

    // Mouse and pen as on motionsites (pointer events). A finger counts from the moment it
    // touches until it lifts, also while it scrolls the page: touch events keep coming during a
    // scroll, where pointer events are cancelled as soon as the page starts to move.
    type Point = { clientX: number; clientY: number };
    const listen = (setPointer: (e: Point | null, r: DOMRect) => void) => {
      const at = (e: Point) => {
        const r = root.getBoundingClientRect();
        const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        setPointer(inside ? e : null, r);
      };
      const onPointer = (e: PointerEvent) => { if (e.pointerType !== 'touch') at(e); };
      const onTouch = (e: TouchEvent) => { if (e.touches[0]) at(e.touches[0]); };
      const onLift = (e: TouchEvent) => { if (!e.touches.length) setPointer(null, root.getBoundingClientRect()); };
      const opts = { passive: true } as const;
      window.addEventListener('pointermove', onPointer, opts);
      window.addEventListener('pointerdown', onPointer, opts);
      window.addEventListener('touchstart', onTouch, opts);
      window.addEventListener('touchmove', onTouch, opts);
      window.addEventListener('touchend', onLift, opts);
      window.addEventListener('touchcancel', onLift, opts);
      return () => {
        window.removeEventListener('pointermove', onPointer);
        window.removeEventListener('pointerdown', onPointer);
        window.removeEventListener('touchstart', onTouch);
        window.removeEventListener('touchmove', onTouch);
        window.removeEventListener('touchend', onLift);
        window.removeEventListener('touchcancel', onLift);
      };
    };

    if (gl && !reduced && canvasRef.current) {
      const canvas = canvasRef.current;
      import('./tileWallGL').then(async ({ createTileWall }) => {
        if (cancelled) return;
        const w = createTileWall(canvas);
        wall = w;
        const unobserve = observe(() => { fit(); w.setFrame(frame()); });
        w.setFrame(frame());
        const unlisten = listen((e, r) => w.setPointer(e ? { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 } : null));
        detach = () => { unobserve(); unlisten(); };
        await w.warmUp();
        if (cancelled) return;
        canvas.style.opacity = '1';
        window.setTimeout(() => w.playRipple(), 250);
      }).catch(() => { /* no WebGL: the glow alone stays */ });
      return () => { cancelled = true; detach(); wall?.dispose(); };
    }

    // CSS wall.
    const grid = gridRef.current;
    if (!grid) return;
    let f = frame();
    let unit = unitPx(f.width);
    let field: Field = buildField(f);
    let tiles: HTMLElement[] = [];
    const build = () => {
      fit();
      f = frame();
      unit = unitPx(f.width);
      root.style.setProperty('--tile', `${(unit * WALL.tile).toFixed(2)}px`);
      root.style.setProperty('--tile-radius', `${(unit * WALL.radius).toFixed(2)}px`);
      grid.style.perspective = `${(unit * WALL.cameraZ).toFixed(0)}px`;
      grid.style.perspectiveOrigin = `${f.lightX}px ${f.lightY}px`;
      field = buildField(f);
      grid.replaceChildren();
      tiles = [];
      for (let i = 0; i < field.x.length; i++) {
        const el = document.createElement('span');
        el.className = 'home-tile';
        el.style.left = `${f.lightX + field.x[i] * unit}px`;
        el.style.top = `${f.lightY - field.y[i] * unit}px`;
        // Height in the wall (0 top, 1 bottom) and a fixed random: Sky dissolves its sky into the
        // page with them (themes.css).
        el.style.setProperty('--y', Math.min(1, Math.max(0, (f.lightY - field.y[i] * unit) / f.height)).toFixed(3));
        el.style.setProperty('--r', ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1 + '');
        grid.appendChild(el);
        tiles.push(el);
      }
    };
    build();
    if (reduced) return observe(build);

    let target = { x: 0, y: 0 };
    let pointerOn = false;
    let hover = 0;
    let rippleStart: number | null = performance.now() + 250;
    let rippleEnd = rippleDuration(field);
    let raf = 0;
    let last = performance.now();
    let visible = true;
    const tick = (now: number) => {
      raf = 0;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      hover += ((pointerOn ? 1 : 0) - hover) * (1 - Math.exp(-dt * 6));
      const elapsed = rippleStart === null ? 0 : (now - rippleStart) / 1000;
      if (rippleStart !== null && elapsed > rippleEnd) rippleStart = null;
      const ripple = rippleStart === null || elapsed < 0 ? null : elapsed * 10 * WALL.sigma;
      const moving = stepField(field, target, hover, ripple, dt) || rippleStart !== null;
      for (let i = 0; i < tiles.length; i++) {
        const l = field.lift[i];
        const el = tiles[i];
        // CSS y runs down, so the tilt about x turns the other way than in WebGL.
        el.style.transform = l > 5e-4
          ? `translate(-50%, -50%) translateZ(${(l * unit).toFixed(2)}px) rotateX(${(-field.tiltX[i]).toFixed(4)}rad) rotateY(${field.tiltY[i].toFixed(4)}rad)`
          : 'translate(-50%, -50%)';
        el.style.setProperty('--l', Math.min(1, l).toFixed(3));
      }
      if (moving && visible) raf = requestAnimationFrame(tick);
    };
    const wake = () => { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    const unlisten = listen((e, r) => {
      pointerOn = !!e;
      if (e) target = { x: (e.clientX - r.left - f.lightX) / unit, y: (f.lightY - (e.clientY - r.top)) / unit };
      wake();
    });
    const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); });
    io.observe(root);
    const unobserve = observe(() => { build(); rippleEnd = rippleDuration(field); wake(); });
    wake();
    return () => {
      unlisten();
      io.disconnect();
      unobserve();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [gl]);

  return (
    <div ref={rootRef} className={`home-tiles${gl ? ' home-tiles--gl' : ''}`} aria-hidden>
      {gl ? (
        <>
          {/* motionsites' glow, shown at once and kept if WebGL can't start. */}
          <div className="home-tiles__glow" />
          <canvas ref={canvasRef} className="home-tiles__canvas" />
        </>
      ) : (
        <div ref={gridRef} className="home-tiles__grid" />
      )}
    </div>
  );
}
