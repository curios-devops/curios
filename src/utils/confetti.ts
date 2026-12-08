// A celebration (signed in, signed up, a plan or credits bought), after transitions.dev's "confetti
// burst": paper confetti rains from the top of the screen with a little physics — gravity, air drag,
// a sideways flutter, pieces tumbling end over end — lands on the button it's given (or the floor),
// rests there a moment and fades. Our own canvas code, no library. One fixed canvas above
// everything, ~3.5 s, then removed. Skipped for reduced motion.

const COLORS = ['#3B82F6', '#EF4444', '#F59E0B', '#22C55E', '#A855F7', '#06B6D4', '#F97316', '#EC4899'];
const FADE_AT = 2900; // ms
const END_AT = 3600;

type Piece = {
  x: number; y: number; vx: number; vy: number; w: number; h: number; color: string;
  angle: number; spin: number; flip: number; flipSpeed: number; sway: number; resting: boolean;
};

export function celebrate({ land }: { land?: Element | null } = {}) {
  if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const W = window.innerWidth;
  const H = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: `${W}px`, height: `${H}px`, pointerEvents: 'none', zIndex: '10000' });
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) { canvas.remove(); return; }
  ctx.scale(dpr, dpr);

  const shelf = land?.getBoundingClientRect();
  const count = Math.round(Math.min(220, Math.max(90, W / 6)));
  const pieces: Piece[] = Array.from({ length: count }, () => {
    const strip = Math.random() < 0.3;
    return {
      x: Math.random() * W,
      y: -10 - Math.random() * H * 0.35,
      vx: (Math.random() - 0.5) * 3,
      vy: 1 + Math.random() * 3,
      w: strip ? 2 + Math.random() : 5 + Math.random() * 4,
      h: strip ? 8 + Math.random() * 4 : 3 + Math.random() * 2,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.25,
      flip: Math.random() * Math.PI * 2,
      flipSpeed: 0.08 + Math.random() * 0.12,
      sway: Math.random() * Math.PI * 2,
      resting: false,
    };
  });

  const start = performance.now();
  let last = start;
  const frame = (now: number) => {
    const t = now - start;
    const k = Math.min(3, (now - last) / (1000 / 60)); // steps of a 60 fps frame
    last = now;
    ctx.clearRect(0, 0, W, H);
    ctx.globalAlpha = t < FADE_AT ? 1 : Math.max(0, 1 - (t - FADE_AT) / (END_AT - FADE_AT));

    for (const p of pieces) {
      if (!p.resting) {
        const prevY = p.y;
        p.vy = Math.min(p.vy + 0.32 * k, 8.5);
        p.vx = p.vx * Math.pow(0.985, k) + Math.sin(t / 260 + p.sway) * 0.06 * k;
        p.x += p.vx * k;
        p.y += p.vy * k;
        p.angle += p.spin * k;
        p.flip += p.flipSpeed * k;
        // Lands on the button's top edge, else on the floor; then lies flat.
        const onShelf = shelf && p.x > shelf.left + 2 && p.x < shelf.right - 2 && prevY < shelf.top && p.y >= shelf.top;
        if (onShelf || p.y >= H - 2) {
          p.y = onShelf ? shelf.top - 1.5 : H - 1.5;
          p.resting = true;
          p.angle = Math.random() < 0.5 ? (Math.random() - 0.5) * 0.6 : Math.PI / 2 + (Math.random() - 0.5) * 0.6;
          p.flip = 0;
        }
      }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.scale(1, p.resting ? 1 : Math.max(0.15, Math.abs(Math.cos(p.flip))));
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }

    if (t < END_AT) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}
