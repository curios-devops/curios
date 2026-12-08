import { useEffect, useRef } from 'react';

/**
 * System's first-visit backdrop, after gluestack.io's hero: blue silk drifting in the upper corners
 * and down the sides, calm behind the headline, gone toward the question box. A WebGL fragment
 * shader: the plane is warped twice with fractal noise and cut by a sine field, so its zero lines
 * read as folds of cloth (lit faces, bright creases). Half resolution, 30 fps, paused when off
 * screen or in a background tab; reduced motion draws one still frame. Decorative, aria-hidden.
 */
const FRAGMENT = `
precision mediump float;
uniform vec2 uRes;
uniform float uTime;
uniform float uDark;

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 15731.743); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 s = f * f * (3.0 - 2.0 * f);
  float a = hash(i), b = hash(i + vec2(1.0, 0.0)), c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, s.x), mix(c, d, s.x), s.y);
}
float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int k = 0; k < 4; k++) { sum += amp * noise(p); p = p * 2.02 + 7.3; amp *= 0.5; }
  return sum;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  float s = uTime * 0.035;

  vec2 warp = vec2(fbm(p * 1.15 + s), fbm(p * 1.15 - s + 4.7));
  vec2 w = p + warp * 1.75;
  float wave = sin(w.x * 3.3 - w.y * 2.3 + s * 3.0 + fbm(w * 1.45 + s) * 4.4);
  float face = pow(0.5 + 0.5 * wave, 2.2);
  float crease = pow(1.0 - abs(wave), 12.0);
  float light = face * 0.95 + crease * 0.45;

  // Strongest in the top corners and along the sides, quiet behind the headline, fading downward.
  vec2 c = (uv - vec2(0.5, 0.58)) * vec2(1.25, 1.0);
  float show = smoothstep(0.18, 0.75, length(c)) * smoothstep(0.0, 0.45, uv.y);
  show = max(show, 0.28 * smoothstep(0.35, 0.95, uv.y));
  float alpha = clamp(light * show, 0.0, 1.0);

  vec3 deep = vec3(0.02, 0.10, 0.78);
  vec3 bright = vec3(0.10, 0.45, 1.00);
  vec3 glint = vec3(0.70, 0.85, 1.00);
  vec3 col = mix(deep, bright, face) + glint * (pow(face, 6.0) * 0.35 + crease * 0.25);
  if (uDark < 0.5) alpha *= 0.85;
  gl_FragColor = vec4(col * alpha, alpha);
}`;

export default function SilkBackground({ dark }: { dark: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const darkRef = useRef(dark);
  darkRef.current = dark;

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, powerPreference: 'low-power' });
    if (!canvas || !gl) return;
    const shader = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }'));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(prog, 'uRes');
    const uTime = gl.getUniformLocation(prog, 'uTime');
    const uDark = gl.getUniformLocation(prog, 'uDark');

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now() - 20_000; // start mid-drift, never on a blank frame
    const size = () => {
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(r.width * 0.5));
      canvas.height = Math.max(1, Math.round(r.height * 0.5));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
    };
    const draw = (now: number) => {
      gl.uniform1f(uTime, (now - start) / 1000);
      gl.uniform1f(uDark, darkRef.current ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    size();
    draw(performance.now());

    let raf = 0;
    let last = 0;
    let running = false;
    let visible = true;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 1000 / 30) return;
      last = now;
      draw(now);
    };
    const update = () => {
      const go = !reduced && visible && !document.hidden;
      if (go && !running) { running = true; raf = requestAnimationFrame(loop); }
      else if (!go && running) { running = false; cancelAnimationFrame(raf); }
    };
    const ro = new ResizeObserver(() => { size(); draw(performance.now()); });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; update(); });
    io.observe(canvas);
    document.addEventListener('visibilitychange', update);
    update();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', update);
      gl.deleteProgram(prog);
      gl.deleteBuffer(buf);
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[100svh] overflow-hidden" style={{ zIndex: 0 }}>
      <canvas ref={ref} className="absolute inset-0 h-full w-full" />
      <div className="absolute inset-x-0 bottom-0 h-40" style={{ background: 'linear-gradient(to bottom, transparent, var(--ui-bg-primary))' }} />
    </div>
  );
}
