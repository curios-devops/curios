import { useEffect, useRef } from 'react';
import landUrl from '../../../assets/earth-land.png';

/**
 * The sign-in backdrop, after chat.usepunk.ai's login: a pixel-art Earth turning slowly in a dark
 * starfield. Our own WebGL fragment shader over a 1-bit land mask (Natural Earth 1:50m, public
 * domain): the canvas is drawn at half resolution and scaled up with crisp pixels; land is greens
 * with ordered-dither noise, beige in the dry belts, ice near the poles, a lighter shelf along the
 * coasts; blocky clouds with a side face and a shadow; a little pink and yellow dotting the land;
 * lit from the upper left with dithered shade bands; a blue rim of atmosphere. One turn every 40 s,
 * 30 fps, paused off screen; reduced motion draws one still frame. Decorative, aria-hidden.
 */
const FRAGMENT = `
precision highp float;
uniform vec2 uRes;
uniform float uR;
uniform float uTime;
uniform sampler2D uMap;

const float PI = 3.14159265;
const float TILT = 0.40;
const vec3 LIGHT = vec3(-0.50, 0.55, 0.67);

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), s = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), s.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), s.x), s.y);
}
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int k = 0; k < 4; k++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; } return v; }
float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }

// Screen pixel → point on the globe (view-space normal) and map coordinates. false when off the disc.
bool globe(vec2 px, out vec3 n, out vec2 uv) {
  vec2 d = (px - 0.5 * uRes) / uR;
  float r2 = dot(d, d);
  if (r2 > 1.0) return false;
  n = vec3(d, sqrt(1.0 - r2));
  vec3 axis = vec3(0.0, cos(TILT), sin(TILT));
  vec3 front = vec3(0.0, -sin(TILT), cos(TILT));
  float lat = asin(clamp(dot(n, axis), -1.0, 1.0));
  float lon = atan(n.x, dot(n, front)) - uTime * (2.0 * PI / 40.0) + 0.6;
  uv = vec2(lon / (2.0 * PI) + 0.5, 0.5 - lat / PI);
  return true;
}

// Blocky clouds that drift a little faster than the ground.
float cloudAt(vec2 uv) {
  vec2 cell = floor(vec2(fract(uv.x + uTime * 0.0035) * 256.0, uv.y * 128.0));
  float v = fbm(cell * vec2(0.11, 0.22) + 3.0) + 0.12 * hash(cell);
  float polar = smoothstep(0.08, 0.2, uv.y) * smoothstep(0.08, 0.2, 1.0 - uv.y);
  return step(0.74, v) * polar;
}

void main() {
  vec2 px = floor(gl_FragCoord.xy) + 0.5;
  vec3 n; vec2 uv;
  if (!globe(px, n, uv)) {
    // Space: sparse twinkling stars and the atmosphere's glow just outside the rim.
    float r = length(px - 0.5 * uRes) / uR;
    float h = hash(floor(px));
    float star = step(0.9965, h) * (0.35 + 0.3 * sin(uTime * 1.7 + h * 400.0));
    float glow = exp(-(r - 1.0) * 26.0) * 0.55;
    vec3 c = vec3(0.86, 0.9, 1.0) * star + vec3(0.36, 0.62, 1.0) * glow;
    float a = clamp(max(star, glow), 0.0, 1.0);
    gl_FragColor = vec4(c, a);
    return;
  }

  vec4 m = texture2D(uMap, uv);
  vec2 tex = floor(uv * vec2(1024.0, 512.0));
  float lat = abs(0.5 - uv.y) * 180.0;
  float dith = bayer4(px);
  float checker = mod(px.x + px.y, 2.0);
  vec3 col;

  if (m.r > 0.5) {
    float g = fbm(tex * 0.06) * 0.75 + hash(tex) * 0.25;
    vec3 green = g < 0.42 ? vec3(0.22, 0.45, 0.28) : g < 0.52 ? vec3(0.30, 0.58, 0.33) : g < 0.62 ? vec3(0.44, 0.71, 0.39) : vec3(0.60, 0.81, 0.46);
    float dry = smoothstep(9.0, 20.0, lat) * (1.0 - smoothstep(30.0, 42.0, lat));
    float arid = step(0.62 - dith * 0.12, dry * 0.75 + fbm(tex * 0.035 + 7.0) * 0.55);
    vec3 sand = hash(tex + 3.0) > 0.5 ? vec3(0.84, 0.77, 0.55) : vec3(0.76, 0.68, 0.48);
    col = mix(green, sand, arid);
    float sp = hash(tex + 9.1);
    if (sp > 0.988) col = sp > 0.994 ? vec3(1.0, 0.47, 0.78) : vec3(1.0, 0.84, 0.47);
    if (lat > 70.0 + 6.0 * noise(tex * 0.08)) col = hash(tex) > 0.3 ? vec3(0.91, 0.95, 0.99) : vec3(0.80, 0.88, 0.96);
  } else {
    float shelf = m.g + (dith - 0.5) * 0.18;
    col = shelf > 0.7 ? vec3(0.78, 0.93, 1.0) : shelf > 0.32 ? vec3(0.64, 0.87, 1.0) : vec3(0.47, 0.76, 0.98);
    if (lat > 76.0 + 5.0 * noise(tex * 0.1)) col = vec3(0.82, 0.90, 0.96);
  }

  // Clouds: top face, a side face just below it, a shadow cast down and to the right.
  vec3 n2; vec2 uv2;
  if (cloudAt(uv) > 0.5) {
    col = mix(vec3(0.95, 0.97, 1.0), vec3(0.86, 0.91, 0.97), step(0.75, dith));
  } else if (globe(px + vec2(0.0, 3.0), n2, uv2) && cloudAt(uv2) > 0.5) {
    col = vec3(0.68, 0.76, 0.87);
  } else if (globe(px + vec2(-5.0, 6.0), n2, uv2) && cloudAt(uv2) > 0.5) {
    col *= 0.78;
  }

  // Light: flat where it's lit; toward the lower right a checkerboard steps it down to the shade.
  float lambert = clamp(dot(n, normalize(LIGHT)), 0.0, 1.0);
  float shade = lambert > 0.42 ? 1.0 : lambert > 0.26 ? mix(1.0, 0.86, checker) : lambert > 0.12 ? 0.86 : mix(0.86, 0.74, checker);
  col *= shade;
  col = mix(col, vec3(0.72, 0.86, 1.0), pow(1.0 - n.z, 3.0) * 0.55);
  gl_FragColor = vec4(col, 1.0);
}`;

const PIXEL = 2; // CSS pixels per art pixel

// The land mask → RGBA texture: R = land, G = coast shelf (the mask box-blurred, wrapping east–west).
function buildMap(img: HTMLImageElement): Uint8Array {
  const W = 1024, H = 512, R = 6;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0, W, H);
  const src = g.getImageData(0, 0, W, H).data;
  const land = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) land[i] = src[i * 4] > 127 ? 1 : 0;
  const tmp = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let k = -R; k <= R; k++) s += land[y * W + ((x + k + W) % W)];
      tmp[y * W + x] = s / (2 * R + 1);
    }
  }
  const out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let k = -R; k <= R; k++) s += tmp[Math.min(H - 1, Math.max(0, y + k)) * W + x];
      const i = y * W + x;
      out[i * 4] = land[i] * 255;
      out[i * 4 + 1] = Math.min(255, (s / (2 * R + 1)) * 2.2 * 255);
      out[i * 4 + 3] = 255;
    }
  }
  return out;
}

/** onReady: the first frame is on screen (or the globe can't be drawn), so the card may come in. */
export default function EarthGlobe({ onReady }: { onReady?: () => void } = {}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext('webgl', { premultipliedAlpha: false, alpha: true, antialias: false, powerPreference: 'low-power' });
    if (!canvas || !gl) { readyRef.current?.(); return; }
    let disposed = false;
    let raf = 0;
    let cleanup = () => {};

    const img = new Image();
    img.onload = () => {
      if (disposed) return;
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

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1024, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, buildMap(img));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      const uRes = gl.getUniformLocation(prog, 'uRes');
      const uR = gl.getUniformLocation(prog, 'uR');
      const uTime = gl.getUniformLocation(prog, 'uTime');
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const start = performance.now();

      const size = () => {
        const r = canvas.getBoundingClientRect();
        canvas.width = Math.max(1, Math.round(r.width / PIXEL));
        canvas.height = Math.max(1, Math.round(r.height / PIXEL));
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(uRes, canvas.width, canvas.height);
        // About 850 px across on a laptop; on a phone it overflows the sides, as on usepunk.
        gl.uniform1f(uR, Math.min(425, r.height * 0.44) / PIXEL);
      };
      const draw = (now: number) => {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(uTime, (now - start) / 1000);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      size();
      draw(performance.now());
      readyRef.current?.();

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
      cleanup = () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        io.disconnect();
        document.removeEventListener('visibilitychange', update);
        gl.deleteTexture(tex);
        gl.deleteProgram(prog);
        gl.deleteBuffer(buf);
      };
    };
    img.onerror = () => readyRef.current?.();
    img.src = landUrl;
    return () => { disposed = true; cleanup(); };
  }, []);

  return <canvas ref={ref} aria-hidden className="auth-globe pointer-events-none absolute inset-0 h-full w-full" />;
}
