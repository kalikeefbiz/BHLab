// The BH Lab studio viewport: a neutral review stage every laboratory inherits.
//
// - Material-accurate light: Khronos PBR Neutral tone mapping, a dim room environment for reflections, and a
//   three-point rig (warm-neutral key with soft shadows, cool fill, rim) at photographic ratios.
// - A seamless floor that fades into the page backdrop (the canvas is transparent; the backdrop is CSS), a
//   shadow catcher for the key's shadow and a soft contact shadow under the subject.
// - An optional measurement grid (10 cm minor, 1 m major lines) and a height ruler.
// - Damped orbit control, framing and preset views; size follows the stage element, not the window.
//
// Presentation only: nothing here touches a subject's geometry, skeleton or materials.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type ViewPreset = "front" | "three-quarter" | "side" | "back";

const FLOOR_VERT = /* glsl */ `
varying vec3 vWorld;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FLOOR_FRAG = /* glsl */ `
uniform vec3 uColor; uniform float uInner; uniform float uOuter;
uniform float uGrid; uniform vec3 uGridColor;
varying vec3 vWorld;
float lineAA(float coord, float width) {
  float d = abs(fract(coord - 0.5) - 0.5) / fwidth(coord);
  return 1.0 - min(d / width, 1.0);
}
void main() {
  float r = length(vWorld.xz);
  float fade = 1.0 - smoothstep(uInner, uOuter, r);
  vec3 col = uColor;
  float g = 0.0;
  if (uGrid > 0.5) {
    float minor = max(lineAA(vWorld.x * 10.0, 1.0), lineAA(vWorld.z * 10.0, 1.0)) * 0.22;
    float major = max(lineAA(vWorld.x, 1.3), lineAA(vWorld.z, 1.3)) * 0.55;
    g = max(minor, major) * (1.0 - smoothstep(1.5, 4.5, r));
  }
  col = mix(col, uGridColor, g);
  gl_FragColor = vec4(col, fade);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function contactTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(0,0,0,0.85)");
  grad.addColorStop(0.35, "rgba(0,0,0,0.45)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface StudioOptions {
  /** Cap on device pixel ratio (iPhone: 2 keeps text-sharp detail at a sane fill cost). */
  maxPixelRatio?: number;
  shadowMapSize?: number;
}

export class StudioViewport {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(36, 1, 0.02, 100);
  readonly controls: OrbitControls;
  /** Holds the subject; labs may move it (e.g. grounding) without moving the studio. */
  readonly stage = new THREE.Group();
  readonly key: THREE.DirectionalLight;
  private readonly floor: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly catcher: THREE.Mesh;
  private readonly contact: THREE.Mesh;
  private readonly ruler = new THREE.Group();
  private rulerHeight = 0;
  private subjectRadius = 0.6;
  private readonly resizeObserver: ResizeObserver;
  private insets = { top: 0, bottom: 0 };

  constructor(readonly canvas: HTMLCanvasElement, opts: StudioOptions = {}) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(opts.maxPixelRatio ?? 2, devicePixelRatio));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.info.autoReset = true;
    this.renderer = renderer;

    const scene = this.scene;
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    scene.environmentIntensity = 0.45;
    scene.add(new THREE.HemisphereLight(0xe9e4dc, 0x1a1816, 0.45));

    // Key: warm-neutral, high front-left, the only shadow caster.
    const key = new THREE.DirectionalLight(0xfff3e6, 2.6);
    key.position.set(-2.4, 5.2, 3.6);
    key.castShadow = true;
    const size = opts.shadowMapSize ?? (matchMedia("(pointer: coarse)").matches ? 1024 : 2048);
    key.shadow.mapSize.set(size, size);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 4;
    const sc = key.shadow.camera;
    sc.left = -1.6; sc.right = 1.6; sc.top = 2.4; sc.bottom = -0.6; sc.near = 0.5; sc.far = 14;
    key.target.position.set(0, 0.9, 0);
    scene.add(key, key.target);
    this.key = key;
    // Fill: cool, low, opposite side (about 1:3 to the key). Rim: behind, separates the silhouette.
    const fill = new THREE.DirectionalLight(0xdfe6f2, 0.85);
    fill.position.set(3.2, 2.2, 2.4);
    const rim = new THREE.DirectionalLight(0xfaf2e8, 1.6);
    rim.position.set(0.8, 3.6, -4.2);
    scene.add(fill, rim);

    // Floor: matte graphite, fading out to the backdrop; grid drawn in the same pass.
    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.ShaderMaterial({
        vertexShader: FLOOR_VERT, fragmentShader: FLOOR_FRAG, transparent: true, depthWrite: false,
        uniforms: {
          uColor: { value: new THREE.Color(0x24262a) }, uInner: { value: 2.2 }, uOuter: { value: 9.0 },
          uGrid: { value: 0 }, uGridColor: { value: new THREE.Color(0x8d8578) },
        },
      }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.renderOrder = -2;
    scene.add(this.floor);
    this.catcher = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ opacity: 0.38, depthWrite: false }));
    this.catcher.rotation.x = -Math.PI / 2;
    this.catcher.position.y = 0.0005;
    this.catcher.receiveShadow = true;
    this.catcher.renderOrder = -1;
    scene.add(this.catcher);
    this.contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: contactTexture(), transparent: true, depthWrite: false, opacity: 0.7, toneMapped: false }));
    this.contact.rotation.x = -Math.PI / 2;
    this.contact.position.y = 0.001;
    this.contact.renderOrder = -1;
    scene.add(this.contact);
    this.ruler.visible = false;
    scene.add(this.ruler);
    scene.add(this.stage);

    this.camera.position.set(0, 1.2, 3.4);
    const controls = new OrbitControls(this.camera, canvas);
    controls.target.set(0, 0.95, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.minDistance = 0.15;
    controls.maxDistance = 12;
    controls.maxPolarAngle = Math.PI * 0.53; // a little under the floor, for checking feet
    controls.zoomSpeed = 0.9;
    controls.panSpeed = 0.8;
    controls.screenSpacePanning = true;
    this.controls = controls;

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement ?? canvas);
    this.resize();
  }

  resize() {
    const host = this.canvas.parentElement ?? this.canvas;
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Portrait screens get a wider lens so a standing figure fits with room for the dock. (The Character
    // Lab's camera presets were tuned on these two lenses.)
    this.camera.fov = w / h < 0.75 ? 50 : 36;
    // Centre the picture in the part of the stage not covered by overlays (the HUD above, the dock below).
    const shift = Math.round((this.insets.bottom - this.insets.top) / 2);
    if (shift) this.camera.setViewOffset(w, h, 0, shift, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  /** Stage pixels covered by overlays at the top and bottom; the picture centres in what is left. */
  setInsets(top: number, bottom: number) {
    if (Math.abs(top - this.insets.top) < 1 && Math.abs(bottom - this.insets.bottom) < 1) return;
    this.insets = { top, bottom };
    this.resize();
  }

  /** Fits shadows, contact shadow and ruler to a subject standing at the origin. */
  fitSubject(height: number, footprint = 0.5) {
    this.subjectRadius = Math.max(0.3, footprint);
    const k = height / 1.8;
    const sc = this.key.shadow.camera;
    sc.left = -1.6 * k; sc.right = 1.6 * k; sc.top = 2.4 * k; sc.bottom = -0.6 * k;
    sc.updateProjectionMatrix();
    this.key.target.position.set(0, height / 2, 0);
    this.contact.scale.set(footprint * 2.2, footprint * 2.2, 1);
    this.buildRuler(height);
  }

  private buildRuler(height: number) {
    this.rulerHeight = height;
    this.ruler.clear();
    const pts: number[] = [];
    const x = -this.subjectRadius - 0.25;
    pts.push(x, 0, 0, x, height, 0);
    for (let y = 0; y <= height + 1e-6; y += 0.1) {
      const major = Math.abs(y - Math.round(y * 2) / 2) < 1e-6;
      pts.push(x, y, 0, x + (major ? 0.08 : 0.04), y, 0);
    }
    pts.push(x - 0.04, height, 0, x + 0.14, height, 0);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    this.ruler.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xb8925a, transparent: true, opacity: 0.85, depthTest: false })));
  }

  get rulerTop(): THREE.Vector3 { return new THREE.Vector3(-this.subjectRadius - 0.25, this.rulerHeight, 0); }

  setGrid(on: boolean) { this.floor.material.uniforms.uGrid.value = on ? 1 : 0; }
  get grid() { return this.floor.material.uniforms.uGrid.value > 0.5; }
  setRuler(on: boolean) { this.ruler.visible = on; }
  get rulerOn() { return this.ruler.visible; }

  /** Points the camera at `target` from a preset direction at `dist` (scaled by subject height). */
  view(preset: ViewPreset, target: THREE.Vector3, dist: number) {
    const dirs: Record<ViewPreset, [number, number, number]> = {
      front: [0, 0.06, 1], "three-quarter": [0.62, 0.12, 0.78], side: [1, 0.06, 0], back: [0, 0.08, -1],
    };
    const d = new THREE.Vector3(...dirs[preset]).normalize().multiplyScalar(dist);
    this.controls.target.copy(target);
    this.camera.position.copy(target).add(d);
    this.controls.update();
  }

  /** Distance at which a standing figure `height` tall (and about 0.6 of that wide) fills the picture. */
  fitDistance(height: number, fill = 0.8) {
    const host = this.canvas.parentElement ?? this.canvas;
    const h = Math.max(1, host.clientHeight);
    fill *= Math.max(0.3, (h - this.insets.top - this.insets.bottom) / h); // only the uncovered part counts
    const v = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const byHeight = height / fill / 2 / v;
    const byWidth = (height * 0.6) / fill / 2 / (v * this.camera.aspect);
    return Math.max(byHeight, byWidth);
  }

  render() {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  /** Projects a world point to stage pixel coordinates (for HUD labels). */
  toScreen(p: THREE.Vector3) {
    const v = p.clone().project(this.camera);
    const host = this.canvas.parentElement ?? this.canvas;
    const shift = this.camera.view?.enabled ? this.camera.view.offsetY : 0;
    return { x: (v.x * 0.5 + 0.5) * host.clientWidth, y: (-v.y * 0.5 + 0.5) * host.clientHeight - shift, visible: v.z < 1 };
  }
}

/** Frame timing for live performance readouts (shared by every lab). */
export class FrameMonitor {
  private times: number[] = [];
  private last = performance.now();
  /** Call once a frame; returns the frame's length in ms. */
  tick() {
    const now = performance.now(), dt = now - this.last;
    this.last = now;
    this.times.push(dt);
    if (this.times.length > 120) this.times.shift();
    return dt;
  }
  get avg() { return this.times.reduce((s, x) => s + x, 0) / Math.max(1, this.times.length); }
  get fps() { return 1000 / Math.max(1e-3, this.avg); }
  get p95() { const s = [...this.times].sort((a, b) => a - b); return s[Math.floor(s.length * 0.95)] ?? 0; }
}
