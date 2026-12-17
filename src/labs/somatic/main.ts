// Somatic demonstration: a physically simulated human you can steer, push, grab, pelt and reshape on a phone.
// Everything the character does is computed live from physics and motor control; there are no animation clips.

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import "../../platform/tokens.css";
import "./somatic.css";
import { SomaticCharacter } from "../../somatic/character";
import { Attachment, Body, StaticBox, World } from "../../somatic/physics/xpbd";
import { DEFAULT_PHYSIQUE, Physique, SEGMENTS, Seg } from "../../somatic/body";
import { Q, V3, clamp } from "../../somatic/math";
import type { BodyMeshData } from "../../somatic/skin/mesh";
import { distOutside } from "../../somatic/motor/controller";

const BASE = import.meta.env.BASE_URL;
const $ = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", html = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };

// ───────────────────────────────────────────── renderer, scene, light
const canvas = $("canvas", "sm-view");
document.body.append(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x131418);
scene.fog = new THREE.Fog(0x131418, 14, 38);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;
const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 120);
scene.add(new THREE.HemisphereLight(0xd8dfea, 0x3b342c, 0.75));
const key = new THREE.DirectionalLight(0xfff1e0, 2.6);
key.position.set(3.5, 6, 4.5);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -4; key.shadow.camera.right = 4; key.shadow.camera.top = 4; key.shadow.camera.bottom = -4;
key.shadow.camera.near = 0.5; key.shadow.camera.far = 20;
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
scene.add(key, key.target);
const rim = new THREE.DirectionalLight(0xb8c8ff, 1.1);
rim.position.set(-4, 3.5, -5);
scene.add(rim);

// Floor: concrete with a faint metre grid, so speed, stride and drift are readable.
function floorTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 1024;
  const g = c.getContext("2d")!;
  g.fillStyle = "#5d5c59"; g.fillRect(0, 0, 1024, 1024);
  const img = g.getImageData(0, 0, 1024, 1024);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 18;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? 40 : 120},${Math.random() < 0.5 ? 40 : 118},${Math.random() < 0.5 ? 38 : 112},0.025)`; g.beginPath(); g.arc(Math.random() * 1024, Math.random() * 1024, 30 + Math.random() * 120, 0, 7); g.fill(); }
  g.strokeStyle = "rgba(20,20,22,0.35)"; g.lineWidth = 3;
  g.strokeRect(0, 0, 1024, 1024);
  g.strokeStyle = "rgba(230,225,215,0.07)"; g.lineWidth = 2;
  g.beginPath(); g.moveTo(512, 0); g.lineTo(512, 1024); g.moveTo(0, 512); g.lineTo(1024, 512); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 30); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.92 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
scene.add(floor);

// ───────────────────────────────────────────── physical world and props
const world = new World();
const propMat = new THREE.MeshStandardMaterial({ color: 0x8b8780, roughness: 0.85 });
const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.75 });
const metalMat = new THREE.MeshStandardMaterial({ color: 0x3c4046, roughness: 0.4, metalness: 0.7 });
function prop(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, mat: THREE.Material, yaw = 0, tag = "") {
  const q = new Q().setAxisAngle(0, 1, 0, yaw);
  world.boxes.push(new StaticBox(new V3(cx, cy, cz), new V3(hx, hy, hz), q, 0.8, tag));
  const m = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), mat);
  m.position.set(cx, cy, cz); m.rotation.y = yaw; m.castShadow = true; m.receiveShadow = true;
  scene.add(m);
}
prop(2.35, 1.2, 0.6, 0.15, 1.2, 2.2, propMat, 0, "wall");            // wall to his left: something to catch
prop(-1.9, 0.45, 2.3, 0.45, 0.45, 0.45, woodMat, 0.3, "crate");      // crate: lean on it, fall over it
for (let i = 0; i < 4; i++) prop(-2.6, 0.08 + i * 0.08, -2.2 - i * 0.32, 1.0, 0.08 + i * 0.08, 0.16, propMat, 0, "step");
prop(-2.6, 0.32, -4.4, 1.0, 0.32, 0.9, propMat, 0, "platform");     // platform at 0.64 m to step down from
prop(-1.65, 1.06, -4.4, 0.025, 0.025, 0.9, metalMat, 0, "rail");     // rail along the platform edge
prop(0.6, 0.11, 4.2, 1.3, 0.11, 0.18, propMat, 0, "curb");          // kerb: trips the careless

// ───────────────────────────────────────────── character
let reqId = 0;
const worker = new Worker(new URL("../../somatic/skin/worker.ts", import.meta.url), { type: "module" });
const pending = new Map<number, { resolve: (d: BodyMeshData) => void; progress: (f: number) => void }>();
worker.onmessage = (ev) => {
  const p = pending.get(ev.data.id);
  if (!p) return;
  if (ev.data.data) { pending.delete(ev.data.id); p.resolve(ev.data.data); } else p.progress(ev.data.progress);
};
const builder = (physique: Physique, progress: (f: number) => void) => new Promise<BodyMeshData>((resolve) => {
  const id = ++reqId; pending.set(id, { resolve, progress }); worker.postMessage({ id, physique });
});
const ch = new SomaticCharacter(world, DEFAULT_PHYSIQUE, builder);
scene.add(ch.group);

// ───────────────────────────────────────────── UI
const load = $("div", "sm-load", `<div class="box"><b>Somatic</b><span>Sculpting anatomy from signed-distance muscle volumes, then binding it to a simulated skeleton.</span><div class="sm-bar"><i></i></div></div>`);
document.body.append(load);
const top = $("div", "sm-top");
top.append($("div", "sm-brand", `<a href="${BASE}character/">BH Lab · Character</a><b>Somatic</b>`));
const state = $("div", "sm-state", `<div class="lbl">Standing</div><div class="sm-meters">
  <span>BALANCE</span><span class="sm-bar" data-m="auth"><i></i></span>
  <span>THREAT</span><span class="sm-bar threat" data-m="thr"><i></i></span>
  <span>EXERTION</span><span class="sm-bar exert" data-m="exe"><i></i></span>
  <span>SPEED</span><span data-m="spd">0.0 m/s</span></div>`);
top.append(state);
document.body.append(top);
const lbl = state.querySelector(".lbl") as HTMLElement;
const meter = (m: string) => state.querySelector(`[data-m=${m}]`) as HTMLElement;

type Tool = "push" | "grab" | "throw";
let tool: Tool = "push";
const tools = $("div", "sm-tools");
for (const [t, name] of [["push", "Push"], ["grab", "Grab"], ["throw", "Throw"]] as const) {
  const b = $("button", t === tool ? "on" : "", name);
  b.onclick = () => { tool = t; tools.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); hint(HINTS[t]); };
  tools.append(b);
}
document.body.append(tools);
const HINTS: Record<Tool, string> = { push: "Tap his body to shove it there", grab: "Drag any part of his body", throw: "Tap to throw a 4 kg ball" };
const hintEl = $("div", "sm-hint", "Left thumb moves · tap his body to push");
document.body.append(hintEl);
let hintT = 0;
function hint(s: string) { hintEl.textContent = s; hintEl.style.opacity = "1"; hintT = 3.5; }

const disturb = $("div", "sm-disturb");
const chip = (label: string, fn: () => void) => { const b = $("button", "sm-chip", label); b.onclick = fn; disturb.append(b); return b; };
document.body.append(disturb);
const toast = $("div", "sm-toast"); document.body.append(toast);
let toastT = 0;
function say(s: string) { toast.textContent = s; toast.classList.add("on"); toastT = 2.2; }

const pad = $("div", "sm-pad");
const crouchB = $("button", "sm-btn", "Crouch"), runB = $("button", "sm-btn", "Run"), jumpB = $("button", "sm-btn jump", "Jump");
pad.append(runB, jumpB, crouchB);
document.body.append(pad);
const stickHome = $("div", "sm-stickhome", "move"); document.body.append(stickHome);
const stick = $("div", "sm-stick", "<i></i>"); document.body.append(stick);
const knob = stick.querySelector("i") as HTMLElement;

const sheet = $("div", "sm-sheet");
sheet.innerHTML = `<h3>Body</h3><p>Change the physique and the body is re-sculpted and re-simulated: mass, build and strength change how he carries himself, accelerates, turns, lands and recovers.</p>
<div class="sm-presets"></div>
<div class="sm-row"><span>Height</span><input type="range" data-k="height" min="1.55" max="2.02" step="0.01"><output></output></div>
<div class="sm-row"><span>Mass</span><input type="range" data-k="mass" min="52" max="125" step="1"><output></output></div>
<div class="sm-row"><span>Muscle</span><input type="range" data-k="muscle" min="0" max="1" step="0.05"><output></output></div>
<div class="sm-row"><span>Body fat</span><input type="range" data-k="fat" min="0" max="1" step="0.05"><output></output></div>
<div class="sm-row"><span>Strength</span><input type="range" data-k="strength" min="0.3" max="1.6" step="0.05"><output></output></div>
<div class="sm-row"><span>Push force</span><input type="range" data-k="pushForce" min="20" max="260" step="5"><output></output></div>
<div class="sm-toggles"></div>`;
document.body.append(sheet);
const physique: Physique & { pushForce: number } = { ...DEFAULT_PHYSIQUE, pushForce: 90 };
const PRESETS: [string, Partial<Physique>][] = [
  ["Athletic", { height: 1.8, mass: 78, muscle: 0.55, fat: 0.25, strength: 1 }],
  ["Heavy", { height: 1.78, mass: 112, muscle: 0.4, fat: 0.85, strength: 0.9 }],
  ["Slight", { height: 1.66, mass: 56, muscle: 0.15, fat: 0.2, strength: 0.75 }],
  ["Frail", { height: 1.72, mass: 64, muscle: 0.05, fat: 0.3, strength: 0.38 }],
  ["Powerful", { height: 1.9, mass: 98, muscle: 0.95, fat: 0.2, strength: 1.5 }],
];
const presets = sheet.querySelector(".sm-presets")!;
for (const [name, p] of PRESETS) {
  const b = $("button", "sm-chip", name);
  b.onclick = () => { Object.assign(physique, p); refreshSliders(); rebuild(); };
  presets.append(b);
}
let rebuildTimer = 0;
function refreshSliders() {
  sheet.querySelectorAll<HTMLInputElement>("input[type=range]").forEach((inp) => {
    const k = inp.dataset.k as keyof typeof physique;
    inp.value = String(physique[k]);
    (inp.nextElementSibling as HTMLOutputElement).value = fmt(k, physique[k]);
  });
}
const fmt = (k: string, v: number) => k === "height" ? `${v.toFixed(2)} m` : k === "mass" ? `${v} kg` : k === "pushForce" ? `${v} N·s` : k === "strength" ? `${v.toFixed(2)}×` : `${Math.round(v * 100)}%`;
sheet.querySelectorAll<HTMLInputElement>("input[type=range]").forEach((inp) => {
  inp.oninput = () => {
    const k = inp.dataset.k as keyof typeof physique;
    physique[k] = Number(inp.value);
    (inp.nextElementSibling as HTMLOutputElement).value = fmt(k, physique[k]);
    if (k === "strength") { ch.setStrength(physique.strength); return; }
    if (k === "pushForce") return;
    clearTimeout(rebuildTimer);
    rebuildTimer = window.setTimeout(rebuild, 350);
  };
});
refreshSliders();
async function rebuild() {
  say("Re-sculpting body…");
  clearGrab();
  const { pushForce: _pf, ...p } = physique; void _pf;
  await ch.setPhysique(p);
  say(`${p.mass} kg · ${p.height.toFixed(2)} m · strength ${p.strength.toFixed(2)}×`);
}
const toggles = sheet.querySelector(".sm-toggles")!;
let slow = false, xray = false;
const tog = (label: string, fn: (on: boolean) => void) => { const b = $("button", "sm-chip", label); let on = false; b.onclick = () => { on = !on; b.classList.toggle("on", on); fn(on); }; toggles.append(b); return b; };
tog("Slow motion", (on) => { slow = on; });
tog("X-ray: physics & balance", (on) => { xray = on; xrayGroup.visible = on; if (ch.mesh) { (ch.mesh.material as THREE.Material).transparent = on; (ch.mesh.material as THREE.MeshStandardMaterial).opacity = on ? 0.28 : 1; (ch.mesh.material as THREE.Material).depthWrite = !on; } });
const resetB = $("button", "sm-chip", "Reset position"); resetB.onclick = () => { clearGrab(); ch.ctrl.releaseGrip(); ch.ctrl.placeAt(0, 0, 0); }; toggles.append(resetB);
const bodyBtn = $("button", "sm-chip", "Body ▾");
bodyBtn.style.cssText = "pointer-events:auto;align-self:flex-start;margin-top:4px";
bodyBtn.onclick = () => sheet.classList.toggle("open");
(top.querySelector(".sm-brand") as HTMLElement).append(bodyBtn);
const closeSheet = () => sheet.classList.remove("open");

// Disturbances that a reviewer can trigger repeatably.
const rngDir = () => { const a = Math.random() * Math.PI * 2; return new V3(Math.sin(a), 0, Math.cos(a)); };
chip("Shove", () => { const d = rngDir(); ch.ctrl.push("chest", d.scale(physique.pushForce * (0.8 + Math.random() * 0.5)), ch.sk.bodies.chest.pos.clone().add(new V3(0, 0.08, 0))); say("Shove from a random direction"); });
chip("Shove toward wall", () => {
  const p = ch.sk.bodies.chest.pos; const d = new V3(2.2 - p.x, 0, 0.6 - p.z).normalize();
  ch.ctrl.push("chest", d.scale(physique.pushForce * 1.5), p.clone().add(new V3(0, 0.1, 0))); say("Pushed toward the wall: watch him reach");
});
chip("Trip", () => {
  const c = ch.ctrl; const h = c.heading; const fwd = new V3(Math.sin(h), 0, Math.cos(h));
  // Sweep the feet back while the trunk keeps going: a trip.
  ch.ctrl.push("shinL", fwd.clone().scale(-14)); ch.ctrl.push("shinR", fwd.clone().scale(-14));
  ch.ctrl.push("chest", fwd.clone().scale(physique.pushForce * 0.9)); say("Feet swept");
});
chip("Knock down", () => { const d = rngDir(); ch.ctrl.push("chest", d.scale(260)); ch.ctrl.knockdown(); say("Heavy hit: limp, then he gets up"); });

// ───────────────────────────────────────────── input: stick, buttons, keyboard, touch tools, camera
const intent = { move: new V3(), run: false, crouch: false, jump: false, lookAt: null as V3 | null };
let runOn = false, crouchOn = false;
runB.onclick = () => { runOn = !runOn; runB.classList.toggle("on", runOn); };
crouchB.onclick = () => { crouchOn = !crouchOn; crouchB.classList.toggle("on", crouchOn); };
jumpB.addEventListener("pointerdown", (e) => { e.preventDefault(); intent.jump = true; jumpB.classList.add("press"); });
jumpB.addEventListener("pointerup", () => jumpB.classList.remove("press"));
const keys = new Set<string>();
addEventListener("keydown", (e) => { keys.add(e.code); if (e.code === "Space") intent.jump = true; if (e.code === "KeyC") crouchB.click(); if (e.code === "KeyX") (toggles.children[1] as HTMLElement).click(); });
addEventListener("keyup", (e) => keys.delete(e.code));

let camYaw = 0.55, camPitch = 0.16, camDist = 4.2;
const camTarget = new THREE.Vector3(0, 1.1, 0);
let lastCamTouch = -10;
const stickV = { x: 0, y: 0, id: -1, ox: 0, oy: 0 };
interface Grab { id: number; att: Attachment; depth: number; marker: THREE.Mesh }
let grab: Grab | null = null;
const pointers = new Map<number, { x: number; y: number; sx: number; sy: number; t: number; kind: "stick" | "cam" | "grab" | "tap" }>();
let pinch0 = 0, dist0 = 0;
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();

function rayFrom(x: number, y: number) { ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); return ray.ray; }
/** Pick a character segment by ray against its collision spheres (inflated for fingers). */
function pickBody(x: number, y: number) {
  const r = rayFrom(x, y);
  let best: { seg: Seg; t: number; point: V3 } | null = null;
  for (const seg of SEGMENTS) {
    const b = ch.sk.bodies[seg];
    for (const s of b.spheres) {
      const c = b.localToWorld(s.c, new V3());
      const oc = new THREE.Vector3(c.x, c.y, c.z).sub(r.origin);
      const tca = oc.dot(r.direction);
      const d2 = oc.lengthSq() - tca * tca;
      const rr = (s.r * 1.25 + 0.03) ** 2;
      if (d2 > rr || tca < 0) continue;
      const t = tca - Math.sqrt(rr - d2);
      if (!best || t < best.t) { const p = r.origin.clone().addScaledVector(r.direction, t); best = { seg, t, point: new V3(p.x, p.y, p.z) }; }
    }
  }
  return best;
}
function clearGrab() { if (grab) { world.attachments = world.attachments.filter((a) => a !== grab!.att); scene.remove(grab.marker); grab = null; } }

canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId);
  closeSheet();
  const isTouch = e.pointerType === "touch";
  const leftZone = isTouch && e.clientX < innerWidth * 0.42 && e.clientY > innerHeight * 0.45;
  if (leftZone && stickV.id < 0) {
    stickV.id = e.pointerId; stickV.ox = e.clientX; stickV.oy = e.clientY; stickV.x = stickV.y = 0;
    stick.style.left = `${e.clientX}px`; stick.style.top = `${e.clientY}px`; stick.classList.add("on");
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), kind: "stick" });
    return;
  }
  if (tool === "grab" && !grab) {
    const hit = pickBody(e.clientX, e.clientY);
    if (hit) {
      const b = ch.sk.bodies[hit.seg];
      const local = b.worldToLocal(hit.point, new V3());
      const att = new Attachment(b, local, null, hit.point.clone());
      att.compliance = 0.0012; att.maxForce = 2200;
      world.attachments.push(att);
      const marker = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 8), new THREE.MeshBasicMaterial({ color: 0xd4ae72 }));
      scene.add(marker);
      grab = { id: e.pointerId, att, depth: hit.point.clone().sub(new V3(camera.position.x, camera.position.y, camera.position.z)).len(), marker };
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), kind: "grab" });
      return;
    }
  }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), kind: "tap" });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()].filter((p) => p.kind !== "stick");
    if (a && b) { pinch0 = Math.hypot(a.x - b.x, a.y - b.y); dist0 = camDist; }
  }
});
canvas.addEventListener("pointermove", (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (p.kind === "stick") {
    let sx = (e.clientX - stickV.ox) / 52, sy = (e.clientY - stickV.oy) / 52;
    const l = Math.hypot(sx, sy); if (l > 1) { sx /= l; sy /= l; }
    stickV.x = sx; stickV.y = sy;
    knob.style.transform = `translate(${sx * 34}px, ${sy * 34}px)`;
    return;
  }
  if (p.kind === "grab" && grab) {
    const r = rayFrom(e.clientX, e.clientY);
    const t = r.origin.clone().addScaledVector(r.direction, grab.depth);
    grab.att.localB.set(t.x, Math.max(0.05, t.y), t.z);
    return;
  }
  const cams = [...pointers.values()].filter((q) => q.kind === "tap" || q.kind === "cam");
  if (cams.length >= 2) {
    const [a, b] = cams;
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch0 > 0) camDist = clamp((dist0 * pinch0) / d, 1.6, 12);
    for (const q of cams) q.kind = "cam";
    return;
  }
  if (p.kind === "tap" && Math.hypot(p.x - p.sx, p.y - p.sy) > 8) p.kind = "cam";
  if (p.kind === "cam") {
    camYaw -= dx * 0.006; camPitch = clamp(camPitch + dy * 0.004, -0.25, 1.2);
    lastCamTouch = performance.now() / 1000;
  }
});
const endPointer = (e: PointerEvent) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  pointers.delete(e.pointerId);
  if (p.kind === "stick") { stickV.id = -1; stickV.x = stickV.y = 0; stick.classList.remove("on"); knob.style.transform = ""; }
  if (p.kind === "grab") clearGrab();
  if (p.kind === "tap" && performance.now() - p.t < 450) onTap(e.clientX, e.clientY);
  if (pointers.size < 2) pinch0 = 0;
};
canvas.addEventListener("pointerup", endPointer);
canvas.addEventListener("pointercancel", endPointer);
canvas.addEventListener("wheel", (e) => { camDist = clamp(camDist * (1 + e.deltaY * 0.001), 1.6, 12); }, { passive: true });

const balls: { body: Body; mesh: THREE.Mesh }[] = [];
const ballGeo = new THREE.SphereGeometry(0.11, 24, 16);
const ballMat = new THREE.MeshStandardMaterial({ color: 0xc4644f, roughness: 0.55 });
const fx: { mesh: THREE.Mesh; t: number }[] = [];
function ripple(p: V3, n: THREE.Vector3) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.045, 32), new THREE.MeshBasicMaterial({ color: 0xd4ae72, transparent: true, side: THREE.DoubleSide, depthTest: false }));
  m.position.set(p.x, p.y, p.z); m.lookAt(m.position.clone().add(n)); m.renderOrder = 10;
  scene.add(m); fx.push({ mesh: m, t: 0 });
}
function onTap(x: number, y: number) {
  if (tool === "push") {
    const hit = pickBody(x, y);
    if (!hit) return;
    const r = rayFrom(x, y);
    const dir = new V3(r.direction.x, r.direction.y * 0.35, r.direction.z).normalize();
    ch.ctrl.push(hit.seg, dir.scale(physique.pushForce), hit.point);
    ripple(hit.point, r.direction.clone().negate());
  } else if (tool === "throw") {
    const r = rayFrom(x, y);
    const hit = pickBody(x, y);
    const target = hit ? hit.point : new V3(r.origin.x + r.direction.x * 6, r.origin.y + r.direction.y * 6, r.origin.z + r.direction.z * 6);
    const b = new Body("ball");
    const rad = 0.11, m = 4;
    b.setMass(m, 0.4 * m * rad * rad, 0.4 * m * rad * rad, 0.4 * m * rad * rad);
    b.spheres = [{ c: new V3(), r: rad }];
    b.friction = 0.6; b.linDamp = 0.01;
    const start = new V3(camera.position.x, camera.position.y - 0.2, camera.position.z);
    b.pos.copy(start); b.prevPos.copy(start);
    const speed = 13;
    const d = new V3().subVectors(target, start); const dist = d.len(); const t = dist / speed;
    b.vel.copy(d).scale(1 / t); b.vel.y += 0.5 * 9.81 * t;
    world.add(b);
    const mesh = new THREE.Mesh(ballGeo, ballMat); mesh.castShadow = true; scene.add(mesh);
    balls.push({ body: b, mesh });
    if (balls.length > 6) { const o = balls.shift()!; world.remove(o.body); scene.remove(o.mesh); }
  }
}

// ───────────────────────────────────────────── X-ray: colliders, COM, capture point, support polygon
const xrayGroup = new THREE.Group(); xrayGroup.visible = false; scene.add(xrayGroup);
const sphereGeo = new THREE.SphereGeometry(1, 12, 8);
const colMat = new THREE.MeshBasicMaterial({ color: 0x8d96a4, wireframe: true, transparent: true, opacity: 0.35 });
let colliderMeshes: { body: Body; s: { c: V3; r: number }; m: THREE.Mesh }[] = [];
function buildXray() {
  for (const c of colliderMeshes) xrayGroup.remove(c.m);
  colliderMeshes = [];
  for (const seg of SEGMENTS) for (const s of ch.sk.bodies[seg].spheres) {
    const m = new THREE.Mesh(sphereGeo, colMat); m.scale.setScalar(s.r); xrayGroup.add(m);
    colliderMeshes.push({ body: ch.sk.bodies[seg], s, m });
  }
}
const comMark = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 10), new THREE.MeshBasicMaterial({ color: 0xd4ae72, depthTest: false }));
comMark.renderOrder = 11;
const comShadow = new THREE.Mesh(new THREE.RingGeometry(0.025, 0.04, 24), new THREE.MeshBasicMaterial({ color: 0xd4ae72, side: THREE.DoubleSide }));
comShadow.rotation.x = -Math.PI / 2;
const capMark = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.07, 28), new THREE.MeshBasicMaterial({ color: 0xc4644f, side: THREE.DoubleSide }));
capMark.rotation.x = -Math.PI / 2;
const supportLine = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x86a57c }));
const velLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xd4ae72 }));
xrayGroup.add(comMark, comShadow, capMark, supportLine, velLine);

// ───────────────────────────────────────────── loop
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 0.8 ? 52 : 40;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

const DT = 1 / 120;
let acc = 0, last = performance.now() / 1000, frames = 0, fpsT = 0;
const pelvisSmooth = new THREE.Vector3(0, 1, 0);
function frame() {
  const now = performance.now() / 1000;
  let dt = Math.min(0.1, now - last); last = now;
  frames++; fpsT += dt;
  // Intent from stick or keys, relative to the camera.
  let mx = stickV.x, my = stickV.y;
  if (keys.has("KeyW") || keys.has("ArrowUp")) my -= 1;
  if (keys.has("KeyS") || keys.has("ArrowDown")) my += 1;
  if (keys.has("KeyA") || keys.has("ArrowLeft")) mx -= 1;
  if (keys.has("KeyD") || keys.has("ArrowRight")) mx += 1;
  const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
  const fwd = new V3(-Math.sin(camYaw), 0, -Math.cos(camYaw)), right = new V3(Math.cos(camYaw), 0, -Math.sin(camYaw));
  intent.move.set(0, 0, 0).addScaled(right, mx).addScaled(fwd, -my);
  intent.run = runOn || keys.has("ShiftLeft") || keys.has("ShiftRight");
  intent.crouch = crouchOn;
  intent.lookAt = new V3(camera.position.x, camera.position.y, camera.position.z);

  const scale = slow ? 0.25 : 1;
  acc += dt * scale;
  let n = 0;
  while (acc >= DT && n < 8) {
    ch.step(DT, intent);
    intent.jump = false;
    acc -= DT; n++;
  }
  if (n === 8) acc = 0;
  ch.sync(dt * scale);
  for (const b of balls) { b.mesh.position.set(b.body.pos.x, b.body.pos.y, b.body.pos.z); b.mesh.quaternion.set(b.body.rot.x, b.body.rot.y, b.body.rot.z, b.body.rot.w); }
  if (grab) { const p = grab.att.localB; grab.marker.position.set(p.x, p.y, p.z); }

  // Camera: follow the pelvis softly; drift behind him while he travels and nobody is steering the view.
  const pel = ch.sk.bodies.pelvis.pos;
  pelvisSmooth.lerp(new THREE.Vector3(pel.x, Math.max(0.5, pel.y), pel.z), 1 - Math.exp(-dt * 5));
  camTarget.set(pelvisSmooth.x, pelvisSmooth.y + 0.28, pelvisSmooth.z);
  const tel = ch.ctrl.telemetry();
  if (tel.speed > 1.2 && now - lastCamTouch > 2.5 && ml > 0.1) {
    const behind = tel.heading + Math.PI;
    let d = behind - camYaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    camYaw += d * (1 - Math.exp(-dt * 0.6));
  }
  const cp = Math.cos(camPitch);
  camera.position.set(camTarget.x + Math.sin(camYaw) * cp * camDist, camTarget.y + Math.sin(camPitch) * camDist + 0.15, camTarget.z + Math.cos(camYaw) * cp * camDist);
  camera.position.y = Math.max(0.15, camera.position.y);
  camera.lookAt(camTarget);
  key.position.set(pelvisSmooth.x + 3.5, 6, pelvisSmooth.z + 4.5); key.target.position.copy(pelvisSmooth);

  // HUD.
  lbl.textContent = tel.label;
  lbl.className = "lbl" + (tel.mode === "fall" || tel.mode === "down" ? " down" : tel.threat > 0.35 ? " alert" : "");
  (meter("auth").firstChild as HTMLElement).style.width = `${tel.authority * 100}%`;
  (meter("thr").firstChild as HTMLElement).style.width = `${tel.threat * 100}%`;
  (meter("exe").firstChild as HTMLElement).style.width = `${tel.exertion * 100}%`;
  meter("spd").textContent = `${tel.speed.toFixed(1)} m/s`;
  if (hintT > 0) { hintT -= dt; if (hintT <= 0) hintEl.style.opacity = "0"; }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) toast.classList.remove("on"); }
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]; f.t += dt; f.mesh.scale.setScalar(1 + f.t * 8); (f.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - f.t * 2.5);
    if (f.t > 0.4) { scene.remove(f.mesh); fx.splice(i, 1); }
  }
  if (xray) {
    if (colliderMeshes.length === 0 || colliderMeshes[0].body !== ch.sk.bodies[SEGMENTS[0]]) buildXray();
    for (const c of colliderMeshes) { const w = c.body.localToWorld(c.s.c, new V3()); c.m.position.set(w.x, w.y, w.z); }
    comMark.position.set(tel.com.x, tel.com.y, tel.com.z);
    const gy = world.heightAt(tel.com.x, tel.com.z, tel.com.y) + 0.004;
    comShadow.position.set(tel.com.x, gy, tel.com.z);
    capMark.position.set(tel.capture.x, gy + 0.002, tel.capture.z);
    const inside = distOutside(tel.capture, tel.support) <= 0;
    (capMark.material as THREE.MeshBasicMaterial).color.set(inside ? 0x86a57c : 0xc4644f);
    supportLine.geometry.setFromPoints(tel.support.map((p) => new THREE.Vector3(p.x, p.y + 0.006, p.z)));
    velLine.geometry.setFromPoints([new THREE.Vector3(tel.com.x, gy, tel.com.z), new THREE.Vector3(tel.com.x + tel.comVel.x * 0.4, gy, tel.com.z + tel.comVel.z * 0.4)]);
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// Expose for tests and tools.
(window as unknown as { somatic: unknown }).somatic = { ch, world, camera, setCam: (y: number, p: number, d: number) => { camYaw = y; camPitch = p; camDist = d; }, intent };

ch.buildSkin((f) => { (load.querySelector(".sm-bar i") as HTMLElement).style.width = `${f * 100}%`; }).then(() => {
  load.classList.add("done");
  hint("Left thumb moves · tap his body to push");
  document.body.dataset.ready = "1";
});
requestAnimationFrame(frame);
void fpsT;
