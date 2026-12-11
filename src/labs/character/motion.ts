import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { athlete } from "./athlete";
import { Human, axis, up, clamp } from "./dynamics";
import "@fontsource-variable/inter/index.css";
import "./motion.css";
const icons = {
  settings: "M3 7h6m4 0h8M3 17h10m4 0h4M9 4v6m8 4v6",
  reset: "M4 10a8 8 0 1 1 1 7M4 4v6h6",
  jump: "M12 18V3m-6 6 6-6 6 6M4 21h16",
  crouch: "M12 3v13m-6-6 6 6 6-6M4 21h16",
  push: "M2 8h7m-8 4h6m-4 4h6m3-11 7 7-7 7m5-14 6 7-6 7",
  pause: "M8 5v14M16 5v14",
  play: "M6 4v16l14-8Z",
  help: "M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3v.1M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0",
};
const svg = (key: keyof typeof icons) =>
  `<svg viewBox="0 0 24 24"><path d="${icons[key]}"/></svg>`;
const button = (key: keyof typeof icons, label: string, show = false) =>
  `<button id="${key}" aria-label="${label}" title="${label}">${svg(key)}${show ? label : ""}</button>`;
document.body.innerHTML = `
<canvas></canvas>
<header><div class="brand"><i></i>BH LAB</div><span>Character</span><aside>${button("help", "Instructions")}${button("settings", "Settings")}</aside></header>
<main><small><b></b> LIVE SIMULATION</small><h1>Motion Lab</h1><div id="status"></div></main>
<section><div id="stick"><div></div></div><aside>${button("crouch", "Crouch", true)}${button("jump", "Jump", true)}${button("push", "Push", true)}</aside></section>
<footer>${button("pause", "Pause")}<button id="slow">1×</button><em></em><button id="wall">Wall</button><button id="trace">Vectors</button><em></em>${button("reset", "Reset")}</footer>
<article hidden></article>`;
const el = (id: string) => document.getElementById(id)!;
const canvas = document.querySelector("canvas")!;
const r = new T.WebGLRenderer({ canvas, antialias: true });
r.shadowMap.enabled = true;
r.shadowMap.type = T.PCFSoftShadowMap;
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(34, 0.5, 0.035, 80);
scene.background = new T.Color(0xe8e7e3);
scene.fog = new T.FogExp2(0xe8e7e3, 0.063);
const controls = new OrbitControls(camera, canvas);
controls.enablePan = false;
controls.minDistance = 1.25;
controls.maxDistance = 10;
controls.maxPolarAngle = 1.6;
controls.enableDamping = true;
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  r.setPixelRatio(Math.min(devicePixelRatio, 1.8));
  r.setSize(innerWidth, innerHeight);
}
resize();
window.onresize = resize;
const sun = new T.DirectionalLight(0xfff4de, 2.35);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, {
  left: -2,
  right: 2,
  top: 2,
  bottom: -2,
  near: 0.1,
  far: 14,
});
sun.shadow.normalBias = 0.008;
const rim = new T.DirectionalLight(0xfffcf0, 2);
rim.position.set(1, 2, -3);
scene.add(
  new T.HemisphereLight(0xfffeff, 0xd0c4b9, 1.65),
  sun,
  sun.target,
  rim,
);
const floor = new T.Mesh(
  new T.PlaneGeometry(120, 120),
  new T.MeshBasicMaterial({ color: 0xe8e7e3 }),
);
floor.rotation.x = -Math.PI / 2;
scene.add(floor);
const shadow = new T.Mesh(
  floor.geometry,
  new T.ShadowMaterial({ opacity: 0.21 }),
);
shadow.rotation.copy(floor.rotation);
shadow.receiveShadow = true;
scene.add(shadow);
const grid = new T.GridHelper(60, 120, 0xadb0ac, 0xadb0ac);
Object.assign(grid.material, { transparent: true, opacity: 0.34 });
scene.add(grid);
const marking = document.createElement("canvas");
marking.width = marking.height = 1024;
const ctx = marking.getContext("2d")!;
ctx.translate(512, 512);
ctx.strokeStyle = "#fa5017";
ctx.lineWidth = 3;
ctx.beginPath();
ctx.arc(0, 0, 442, 0, Math.PI * 2);
ctx.stroke();
for (let i = 0; i < 120; i++) {
  ctx.fillStyle = i % 10 ? "#777975" : "#fa5017";
  ctx.fillRect(-1, 450, 2, i % 10 ? 7 : 23);
  ctx.rotate(Math.PI / 60);
}
const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 242);
gradient.addColorStop(0, "#21160458");
gradient.addColorStop(1, "#21160400");
ctx.fillStyle = gradient;
ctx.fillRect(-242, -242, 484, 484);
const texture = new T.CanvasTexture(marking);
texture.colorSpace = T.SRGBColorSpace;
texture.anisotropy = 4;
const ring = new T.Mesh(
  new T.PlaneGeometry(2.45, 2.45),
  new T.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  }),
);
ring.rotation.x = -Math.PI / 2;
scene.add(ring);
const wall = new T.Mesh(
  new T.BoxGeometry(0.14, 1.56, 16),
  new T.MeshStandardMaterial({
    color: 0x939795,
    transparent: true,
    opacity: 0.55,
  }),
);
wall.receiveShadow = true;
scene.add(wall);
const contact = new T.Mesh(
  new T.RingGeometry(0.075, 0.088, 40),
  new T.MeshBasicMaterial({ color: 0xff5414, side: T.DoubleSide, depthTest: false, transparent: true }),
);
contact.rotation.y = Math.PI / 2;
contact.renderOrder = 3;
scene.add(contact);
const actor = new T.Group();
scene.add(actor);
const pose = athlete(actor);
const velocity = new T.ArrowHelper(up, new T.Vector3(), 1, 0x1967da),
  response = new T.ArrowHelper(up, new T.Vector3(), 1, 0xff4900);
scene.add(velocity, response);
let h = new Human(),
  paused = false,
  rate = 1,
  force = 185;
const stick = el("stick"),
  input = new T.Vector3(),
  keys = new Set<string>();
function reset() {
  h = new Human();
  camera.position.set(1.95, 1.68, innerWidth < 600 ? 5.25 : 4.45);
  controls.target.set(0, 0.89, 0);
  controls.update();
  for (const id of ["wall", "crouch"]) el(id).classList.remove("on");
  paused = true;
  pause();
  rate = 1;
  force = 185;
  el("slow").textContent = "1×";
  el("trace").classList.remove("on");
  document.querySelector("article")!.hidden = true;
}
function pause() {
  paused = !paused;
  el("pause").innerHTML = svg(paused ? "play" : "pause");
  el("pause").setAttribute("aria-label", paused ? "Play" : "Pause");
  document.querySelector("small")!.innerHTML =
    "<b></b> " + (paused ? "PAUSED" : "LIVE SIMULATION");
}
reset();
function steer(e: PointerEvent) {
  const box = stick.getBoundingClientRect();
  input
    .set(
      e.clientX - box.left - box.width / 2,
      0,
      e.clientY - box.top - box.height / 2,
    )
    .divideScalar(box.width * 0.33)
    .clampLength(0, 1);
  stick.firstElementChild!.setAttribute(
    "style",
    `transform:translate(${input.x * box.width * 0.31}px,${input.z * box.width * 0.31}px)`,
  );
}
stick.onpointerdown = (e) => {
  stick.setPointerCapture(e.pointerId);
  steer(e);
};
stick.onpointermove = (e) => {
  if (stick.hasPointerCapture(e.pointerId)) steer(e);
};
stick.onlostpointercapture = () => {
  input.setScalar(0);
  stick.firstElementChild!.removeAttribute("style");
};
const yaw = () => controls.getAzimuthalAngle();
el("push").onclick = () => h.push(axis(yaw() + 1.85).multiplyScalar(force));
el("jump").onclick = () => h.jump();
el("reset").onclick = reset;
el("pause").onclick = pause;
el("slow").onclick = () => {
  rate = rate === 1 ? 0.5 : rate === 0.5 ? 0.25 : 1;
  el("slow").textContent = rate + "×";
};
el("wall").onclick = () => {
  h.wall = el("wall").classList.toggle("on");
  if (h.wall) h.wallX = h.p.x + 1.1;
};
el("trace").onclick = () => el("trace").classList.toggle("on");
el("crouch").onclick = () => (h.crouch = el("crouch").classList.toggle("on"));
window.onkeydown = (e) => {
  keys.add(e.code);
  if (!e.repeat && e.code === "Space") {
    e.preventDefault();
    h.jump();
  }
};
window.onkeyup = (e) => keys.delete(e.code);
window.onblur = () => keys.clear();
const panel = document.querySelector("article")!;
for (const id of ["settings", "help"])
  el(id).onclick = () => {
    if (!panel.hidden && panel.id === id + "Panel") {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    panel.id = id + "Panel";
    panel.innerHTML =
      '<button aria-label="Close">×</button>' +
      (id === "help"
        ? `<strong>Controls</strong><p>Move with the stick or WASD. Push farther to run. Drag the floor to orbit and pinch to zoom.</p><p>Swipe across the athlete to apply an impulse. Faster swipes hit harder. Toggle the wall and push toward it to test bracing.</p><p>Blue shows velocity. Orange shows torso deflection. Tap 1× for slow motion.</p><a href="?studio">Open validation studio ↗</a>`
        : `<strong>Physics</strong><label>Body mass <output>${h.mass}</output> kg<input type=range min=52 max=115 value=${h.mass}></label><label>Push impulse <output>${force}</output> N·s<input type=range min=50 max=320 value=${force}></label>`);
    panel.querySelector("button")!.onclick = () => (panel.hidden = true);
    panel.querySelectorAll("input").forEach(
      (slider, i) =>
        (slider.oninput = () => {
          slider.parentElement!.querySelector("output")!.value = slider.value;
          if (i) force = +slider.value;
          else h.mass = +slider.value;
        }),
    );
  };
let swipe: PointerEvent | undefined;
canvas.addEventListener(
  "pointerdown",
  (e) => {
    panel.hidden = true;
    if (!e.isPrimary) {
      swipe = undefined;
      controls.enabled = true;
      return;
    }
    if (
      Math.abs(e.clientX - innerWidth / 2) < innerHeight * 0.085 &&
      Math.abs(e.clientY - innerHeight / 2) < innerHeight * 0.26
    ) {
      swipe = e;
      controls.enabled = false;
      canvas.setPointerCapture(e.pointerId);
    }
  },
  true,
);
canvas.onpointerup = (e) => {
  if (swipe) {
    const d = new T.Vector3(
      e.clientX - swipe.clientX,
      0,
      e.clientY - swipe.clientY,
    );
    h.push(
      d
        .applyAxisAngle(up, yaw())
        .multiplyScalar(
          (force * 1.25) / Math.max(80, e.timeStamp - swipe.timeStamp),
        )
        .clampLength(0, 320),
    );
  }
  swipe = undefined;
  controls.enabled = true;
};
canvas.onpointercancel = () => {
  swipe = undefined;
  controls.enabled = true;
};
let last = performance.now(),
  bank = 0;
r.setAnimationLoop((now) => {
  bank += Math.min(0.07, (now - last) / 1000) * (paused ? 0 : rate);
  last = now;
  const move = input
    .clone()
    .add(
      new T.Vector3(
        +keys.has("KeyD") - +keys.has("KeyA"),
        0,
        +keys.has("KeyS") - +keys.has("KeyW"),
      ),
    )
    .clampLength(0, 1)
    .applyAxisAngle(up, yaw());
  while (bank >= 1 / 120) {
    h.step(1 / 120, move);
    bank -= 1 / 120;
  }
  pose(h);
  const base = h.p.clone();
  base.y = 0;
  const focus = base.clone().addScaledVector(up, 0.89 + 0.66 * h.p.y);
  camera.position.add(focus.clone().sub(controls.target));
  controls.target.copy(focus);
  controls.update();
  sun.position.copy(base).add(new T.Vector3(-3, 5, 3));
  sun.target.position.copy(base);
  grid.position.set(Math.round(base.x), 0.001, Math.round(base.z));
  floor.position.copy(base);
  shadow.position.copy(base);
  shadow.position.y = 0.002;
  ring.position.copy(base);
  ring.position.y = 0.004;
  wall.visible = h.wall;
  wall.material.opacity = camera.position.x > h.wallX ? 0.18 : 0.72;
  contact.visible = h.wall && h.contact > 0;
  contact.position.set(h.wallX, 1.32 - h.compression, base.z + (Math.cos(h.yaw) > 0 ? 0.19 : -0.19));
  wall.position.set(h.wallX + 0.07, 0.78, base.z);
  for (const [arrow, vector, y] of [
    [velocity, h.v, 0.08],
    [response, h.lean, 1.36],
  ] as const) {
    arrow.visible =
      el("trace").classList.contains("on") && vector.length() > 0.01;
    arrow.position.copy(h.p).addScaledVector(up, y);
    arrow.setDirection(vector.clone().normalize());
    arrow.setLength(
      0.12 + clamp(vector.length() * (arrow === velocity ? 0.28 : 2)),
      0.1,
      0.06,
    );
  }
  const status = h.state + "   /   " + h.speed.toFixed(2) + " m/s";
  if (el("status").textContent !== status) el("status").textContent = status;
  r.render(scene, camera);
});
