/**
 * Modern theme's tile wall: a WebGL port of motionsites.ai's own (createTileWall, 2026-12), same
 * scene and colours — beveled glossy tiles in front of a hot backlight, a soft glow and light rays
 * at the headline, rim light catching the tile edges, a light bloom. Motion is shared with the CSS
 * wall (tileField.ts). Loaded on demand (HomeTiles.tsx), so three.js stays out of the main bundle.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { WALL, buildField, rippleDuration, stepField, unitPx, type Field, type Frame } from './tileField';

/** motionsites.ai's palette, as live on their home page. */
export const MOTIONSITES_LIGHT = { accent: '#ff2a77', hot: '#ffdbe8', deep: '#9c0b47', tile: '#2c0a19', page: '#121212' };
type Palette = typeof MOTIONSITES_LIGHT;

// Light rays fanning out from the glow: [angle°, length, spread, opacity].
const RAYS: [number, number, number, number][] = [[33, 11, 0.55, 0.6], [27, 8, 0.12, 0.4], [207, 11, 0.6, 0.55], [199, 8, 0.14, 0.35], [122, 4, 0.35, 0.1], [302, 3.5, 0.3, 0.08]];
const ADDITIVE = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending };

function canvasTexture(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) paint(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const rayTexture = () => canvasTexture(512, 64, (c) => {
  const g = c.createLinearGradient(0, 0, 512, 0);
  g.addColorStop(0, '#fff'); g.addColorStop(0.25, 'rgba(255,255,255,.55)'); g.addColorStop(0.6, 'rgba(255,255,255,.15)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 512, 64);
  c.globalCompositeOperation = 'destination-in';
  const v = c.createLinearGradient(0, 0, 0, 64);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.5, '#000'); v.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = v; c.fillRect(0, 0, 512, 64);
});
const glowTexture = () => canvasTexture(256, 256, (c) => {
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, '#fff'); g.addColorStop(0.15, 'rgba(255,255,255,.6)'); g.addColorStop(0.45, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 256, 256);
});
const backlightTexture = (p: Palette) => canvasTexture(1024, 1024, (c) => {
  const fade = `#${new THREE.Color(p.deep).lerp(new THREE.Color(p.page), 0.7).getHexString()}`;
  c.fillStyle = p.page; c.fillRect(0, 0, 1024, 1024);
  const g = c.createRadialGradient(512, 512, 0, 512, 512, 512);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.015, p.hot); g.addColorStop(0.04, p.accent); g.addColorStop(0.09, p.deep); g.addColorStop(0.18, fade); g.addColorStop(0.32, p.page);
  c.fillStyle = g; c.fillRect(0, 0, 1024, 1024);
});

function roundedSquare(size: number, r: number) {
  const s = new THREE.Shape();
  const h = size / 2;
  s.moveTo(-h + r, -h); s.lineTo(h - r, -h); s.quadraticCurveTo(h, -h, h, -h + r);
  s.lineTo(h, h - r); s.quadraticCurveTo(h, h, h - r, h);
  s.lineTo(-h + r, h); s.quadraticCurveTo(-h, h, -h, h - r);
  s.lineTo(-h, -h + r); s.quadraticCurveTo(-h, -h, -h + r, -h);
  return s;
}

/** Rim light: edges that face the light behind the wall glow, fading with distance from it. */
function withRim(mat: THREE.MeshPhysicalMaterial, light: { position: { value: THREE.Vector3 }; color: { value: THREE.Color } }) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uLight: light.position, uRimColor: light.color,
      uRimStr: { value: 12 }, uRimPow: { value: 1.5 }, uFall: { value: 1.1 }, uWrap: { value: 0.35 }, uFace: { value: 0 },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNrm;')
      .replace('#include <project_vertex>', `#include <project_vertex>
#ifdef USE_INSTANCING
  vWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  vWNrm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
#else
  vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vWNrm = normalize(mat3(modelMatrix) * objectNormal);
#endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNrm;\nuniform vec3 uLight; uniform vec3 uRimColor; uniform float uRimStr, uRimPow, uFall, uWrap, uFace;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  vec3 N = normalize(vWNrm); vec3 V = normalize(cameraPosition - vWPos);
  vec3 toL = uLight - vWPos; float d = length(toL); vec3 Ld = toL / d;
  float fres = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), uRimPow);
  float facing = clamp((dot(N, Ld) + uWrap) / (1.0 + uWrap), 0.0, 1.0);
  totalEmissiveRadiance += uRimColor * (uRimStr * fres * facing * facing + uFace) / (1.0 + d * d * uFall);
}`);
  };
  return mat;
}

export function createTileWall(canvas: HTMLCanvasElement, palette: Palette = MOTIONSITES_LIGHT) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(palette.page);
  scene.add(new THREE.AmbientLight(palette.tile, 0.08));
  const point = new THREE.PointLight(palette.accent, 38, 0, 2);
  point.position.set(0, 0, -0.6);
  scene.add(point);

  const backlight = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshBasicMaterial({ toneMapped: false, map: backlightTexture(palette) }));
  backlight.position.set(0, 0, -0.9);
  scene.add(backlight);

  const glow = new THREE.Group();
  glow.position.set(0, 0, 0.2);
  glow.add(new THREE.Mesh(new THREE.PlaneGeometry(6, 3.2), new THREE.MeshBasicMaterial({ ...ADDITIVE, map: glowTexture(), opacity: 0.85, color: palette.accent })));
  const rayMap = rayTexture();
  const rayColor = new THREE.Color(palette.accent).multiplyScalar(1.6);
  for (const [angle, length, spread, opacity] of RAYS) {
    const geo = new THREE.PlaneGeometry(length, 1, 24, 1);
    geo.translate(length / 2 + 0.55, 0, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = (pos.getX(i) - 0.55) / length;
      pos.setY(i, pos.getY(i) * (0.12 + spread * 2.4 * t));
    }
    const ray = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ ...ADDITIVE, map: rayMap, opacity: opacity * 0.4, color: rayColor }));
    ray.rotation.z = THREE.MathUtils.degToRad(angle);
    glow.add(ray);
  }
  scene.add(glow);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.NoToneMapping;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0, WALL.cameraZ);
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.35, 0.8));
  composer.addPass(new OutputPass());

  const tileGeo = new THREE.ExtrudeGeometry(roundedSquare(WALL.tile, WALL.radius), {
    depth: 0.08, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.018, bevelSegments: 4, curveSegments: 14,
  });
  tileGeo.center();
  const rim = { position: { value: new THREE.Vector3(0, 0, -0.35) }, color: { value: new THREE.Color(palette.accent).lerp(new THREE.Color(palette.hot), 0.3) } };
  const tileMat = withRim(new THREE.MeshPhysicalMaterial({ color: palette.tile, metalness: 0.1, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.25 }), rim);

  let field: (Field & { mesh: THREE.InstancedMesh }) | null = null;
  let ready = false;
  let pointer: THREE.Vector2 | null = null;
  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const target = new THREE.Vector3();
  const dummy = new THREE.Object3D();
  let hover = 0;
  let raf = 0;
  let last = 0;
  let rippleStart: number | null = null;
  let rippleEnd = 0;

  const place = () => {
    if (!field) return;
    for (let i = 0; i < field.x.length; i++) {
      dummy.position.set(field.x[i], field.y[i], field.lift[i]);
      dummy.rotation.set(field.tiltX[i], field.tiltY[i], 0);
      dummy.updateMatrix();
      field.mesh.setMatrixAt(i, dummy.matrix);
    }
    field.mesh.instanceMatrix.needsUpdate = true;
  };
  const render = () => { if (ready) composer.render(); };
  const tick = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    raf = 0;
    if (!field) return;
    if (pointer) {
      raycaster.setFromCamera(pointer, camera);
      raycaster.ray.intersectPlane(plane, target);
    }
    hover += ((pointer ? 1 : 0) - hover) * (1 - Math.exp(-dt * 6));
    const elapsed = rippleStart === null ? 0 : (now - rippleStart) / 1000;
    if (elapsed > rippleEnd) rippleStart = null;
    const ripple = rippleStart === null ? null : elapsed * 10 * WALL.sigma;
    const moving = stepField(field, target, hover, ripple, dt) || ripple !== null;
    place();
    render();
    if (moving) raf = requestAnimationFrame(tick);
  };
  const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };

  return {
    setFrame(f: Frame) {
      const unit = unitPx(f.width);
      renderer.setSize(f.width, f.height, false);
      composer.setSize(f.width, f.height);
      camera.aspect = f.width / f.height;
      camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(f.height / unit / 2 / WALL.cameraZ));
      camera.setViewOffset(f.width, f.height, f.width / 2 - f.lightX, f.height / 2 - f.lightY, f.width, f.height);
      camera.updateProjectionMatrix();
      const next = buildField(f);
      if (field?.key !== next.key) {
        if (field) { scene.remove(field.mesh); field.mesh.dispose(); }
        field = { ...next, mesh: new THREE.InstancedMesh(tileGeo, tileMat, next.x.length) };
        place();
        scene.add(field.mesh);
      }
      render();
    },
    async warmUp() {
      await renderer.compileAsync(scene, camera);
      ready = true;
      render();
    },
    /** Pointer in normalised device coordinates (-1…1, y up), or null when it leaves. */
    setPointer(p: { x: number; y: number } | null) {
      pointer = p ? new THREE.Vector2(p.x, p.y) : null;
      wake();
    },
    playRipple() {
      if (!field) return;
      rippleStart = performance.now();
      rippleEnd = rippleDuration(field);
      wake();
    },
    dispose() {
      cancelAnimationFrame(raf);
      field?.mesh.dispose();
      tileGeo.dispose();
      tileMat.dispose();
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        const m = o.material as THREE.MeshBasicMaterial;
        m.map?.dispose();
        m.dispose();
      });
      composer.dispose();
      renderer.dispose();
    },
  };
}
