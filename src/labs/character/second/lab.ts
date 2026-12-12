import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { athlete } from "./body";
import { Human, up, dt, settings, links, type Course } from "./human";
import "@fontsource-variable/inter/index.css";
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
<header><div class="brand"><i></i>BH LAB</div><span>Character / 02</span><aside>${button("help", "Instructions")}${button("settings", "Settings")}</aside></header>
<main><small><b></b> LIVE SIMULATION</small><h1>Motion Lab</h1><div id="status"></div><div id="load" hidden></div></main>
<section><div id="stick"><div></div></div><aside>${button("crouch", "Crouch", true)}${button("jump", "Jump", true)}${button("push", "Push", true)}</aside></section>
<footer>${button("pause", "Pause")}<button id="slow">1×</button><em></em><button id="trace">Rig</button><button id="replay">Replay</button><button id="step" aria-label="Frame step">+1</button><em></em>${button("reset", "Reset")}</footer>
<nav><button id="course">Studio</button><a href="../">Gen 01</a></nav><div id="timeline" hidden><input aria-label="Replay position" type="range" min="0" value="0"><output></output></div><article hidden></article>`;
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
import "./lab.css";
import { Vector3 as V } from "three";
const actor = new T.Group(),
  pose = athlete(actor);
scene.add(actor);
const stages: Course[] = ["Studio", "Barrier", "Steps", "Shuttle", "Ice"];
function block(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: number,
) {
  const mesh = new T.Mesh(
    new T.BoxGeometry(w, h, d),
    new T.MeshStandardMaterial({ color }),
  );
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}
const wall = block(0.235, 1.035, 14, -1.0615, 0.5175, 0, 0x303841);
const edge = block(0.239, 0.038, 14, -1.0615, 1.012, 0, 0xfc551c);
const stairs = Array.from({ length: 5 }, (_, i) => {
  const length = i === 4 ? 60 : 0.49,
    height = 0.135 * (i + 1);
  return [
    block(
      length,
      height,
      30,
      -0.52 - 0.49 * i - length / 2,
      height / 2,
      0,
      0xabb3bb,
    ),
    block(0.028, 0.012, 30, -0.54 - 0.49 * i, height, 0, 0xfe5815),
  ];
});
const deck = block(90, 0.25, 30, 0, -0.126, 0, 0x788796);
const stripes = Array.from({ length: 21 }, () =>
  block(0.045, 0.006, 30, 0, 0, 0, 0xa5b5c5),
);
const rig = new T.Group();
scene.add(rig);
const tether = new T.Line(
  new T.BufferGeometry(),
  new T.LineBasicMaterial({
    color: 0xff4112,
    depthTest: false,
    transparent: true,
  }),
);
tether.frustumCulled = false;
tether.renderOrder = 8;
scene.add(tether);
const points = Array.from({ length: 18 }, (_, i) => {
  const mesh = new T.Mesh(
    new T.SphereGeometry(i < 16 ? 0.021 : 0.039, 12, 10),
    new T.MeshBasicMaterial({
      color: i === 16 ? 0xff4010 : i === 17 ? 0xe91b69 : 0x006fbf,
      depthTest: false,
      transparent: true,
    }),
  );
  mesh.renderOrder = 5;
  rig.add(mesh);
  return mesh;
});
const lines = new T.LineSegments(
  new T.BufferGeometry(),
  new T.LineBasicMaterial({
    color: 0x006fbf,
    depthTest: false,
    transparent: true,
  }),
);
lines.renderOrder = 4;
rig.add(lines);
rig.visible = false;
const loads = [-1, 1].map(() => {
  const mesh = new T.Mesh(
    new T.RingGeometry(0.086, 0.106, 32),
    new T.MeshBasicMaterial({
      color: 0xff5900,
      side: T.DoubleSide,
      depthTest: false,
      transparent: true,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  rig.add(mesh);
  return mesh;
});
const panel = document.querySelector("article")!;
const stick = el("stick"),
  input = new V(),
  keys = new Set<string>();
let live = new Human(),
  paused = false,
  rate = 1,
  history: Human[] = [],
  cursor = -1,
  bank = 0,
  ticks = 0;
function snapshot() {
  const frame =
    history.length >= 240 ? history.shift()! : new Human(live.course);
  for (const key of [
    "measured",
    "elevation",
    "time",
    "air",
    "yaw",
    "turn",
    "breath",
    "shock",
    "fall",
    "compression",
    "hand",
    "fatigue",
  ] as const)
    frame[key] = live[key];
  for (const key of ["p", "v", "com", "capture"] as const)
    frame[key].copy(live[key]);
  frame.joints.forEach((p, i) => p.copy(live.joints[i]));
  frame.feet.forEach((f, j) => {
    const source = live.feet[j];
    f.p.copy(source.p);
    f.load = source.load;
    f.roll = source.roll;
    f.yaw = source.yaw;
  });
  history.push(frame);
}
const timeline = el("timeline"),
  scrub = timeline.querySelector("input")!;
scrub.oninput = () => {
  cursor = +scrub.value;
  paused = true;
  sync();
};
function sync() {
  timeline.hidden = cursor < 0;
  scrub.max = String(Math.max(0, history.length - 1));
  el("pause").innerHTML = svg(paused ? "play" : "pause");
  el("pause").title = paused ? "Play" : "Pause";
  el("pause").setAttribute("aria-label", el("pause").title);
  document.querySelector("small")!.innerHTML =
    "<b></b> " +
    (cursor >= 0 ? "REPLAY" : paused ? "PAUSED" : "LIVE SIMULATION");
  el("replay").classList.toggle("on", cursor >= 0);
}
function reset(course = live.course) {
  input.setScalar(0);
  keys.clear();
  controls.enabled = true;
  live = new Human(course, live.config);
  history = [];
  cursor = -1;
  bank = 0;
  ticks = 0;
  camera.position.set(1.91, 1.76, innerWidth < 600 ? 5.65 : 4.62);
  controls.target.set(0, 0.885, 0);
  controls.update();
  el("course").textContent = course;
  el("crouch").classList.remove("on");
  paused = false;
  panel.hidden = true;
  sync();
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
function resume() {
  cursor = -1;
  paused = false;
  sync();
}
el("push").onclick = () => {
  resume();
  live.push(new V(-live.config.impulse, 0, 0));
};
el("jump").onclick = () => {
  resume();
  live.jump();
};
el("reset").onclick = () => reset();
el("pause").onclick = () => {
  if (paused && cursor >= 0 && cursor >= history.length - 1) cursor = 0;
  paused = !paused;
  sync();
};
el("replay").onclick = () => {
  if (cursor >= 0) resume();
  else if (history.length) {
    cursor = 0;
    paused = false;
    sync();
  }
};
el("slow").onclick = () => {
  rate = rate === 1 ? 0.5 : rate === 0.5 ? 0.25 : 1;
  el("slow").textContent = rate + "×";
};
el("step").onclick = () => {
  paused = true;
  sync();
  if (cursor >= 0) cursor = Math.min(history.length - 1, cursor + 1);
  else advance();
};
el("trace").onclick = () => {
  rig.visible = el("trace").classList.toggle("on");
  el("load").hidden = !rig.visible;
};
el("crouch").onclick = () => {
  resume();
  live.crouch = el("crouch").classList.toggle("on");
};
window.onkeydown = (e) => {
  if (e.target instanceof HTMLInputElement) return;
  keys.add(e.code);
  if (!e.repeat && e.code === "Space") {
    e.preventDefault();
    live.jump();
  }
};
window.onkeyup = (e) => keys.delete(e.code);
window.onblur = () => keys.clear();
const ranges: Record<keyof typeof settings, [string, number, number, number]> =
  {
    mass: ["Mass · kg", 52, 115, 1],
    strength: ["Strength · %", 50, 150, 1],
    impulse: ["Push · N·s", 35, 360, 5],
    reflex: ["Reaction delay · ms", 40, 300, 5],
    friction: ["Traction · %", 10, 120, 1],
    gravity: ["Gravity · m/s²", 3, 15, 0.01],
  };
const names = Object.keys(ranges) as (keyof typeof settings)[];
for (const id of ["settings", "help", "course"])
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
        ? `<strong>Motion Lab II</strong><p>Move with the stick or WASD. Drag empty space to orbit. Pinch or scroll to zoom.</p><p>Pull a body part or flick it to send an impulse. Push always acts toward the left of the studio. Compare it in Studio and Barrier.</p><p>Rig shows joints in blue, mass centre in orange, predicted balance point in pink and estimated load underfoot. Replay shows up to six seconds. +1 advances 25 ms.</p><p>Reset restarts the current test and keeps your physics settings.</p>`
        : id === "course"
          ? `<strong>Test floor</strong>` +
            stages
              .map(
                (stage, i) =>
                  `<button class="stage" data-stage="${stage}">${stage}<span>${["Level ground", "Push toward a low wall", "Climb left, descend right", "Oscillating platform", "Low traction override"][i]}</span></button>`,
              )
              .join("")
          : `<strong>Physics</strong>` +
            names
              .map((k) => {
                const [label, min, max, step] = ranges[k];
                return `<label>${label}<output>${live.config[k]}</output><input type=range min=${min} max=${max} step=${step} value=${live.config[k]}></label>`;
              })
              .join("") +
            '<button class="stage" id="defaults">Restore defaults</button>');
    panel.querySelector("button")!.onclick = () => (panel.hidden = true);
    panel.querySelectorAll<HTMLInputElement>("input").forEach(
      (slider, i) =>
        (slider.oninput = () => {
          slider.parentElement!.querySelector("output")!.value = slider.value;
          live.config[names[i]] = +slider.value;
        }),
    );
    panel
      .querySelectorAll<HTMLButtonElement>("[data-stage]")
      .forEach(
        (btn) => (btn.onclick = () => reset(btn.dataset.stage as Course)),
      );
    if (id === "settings")
      el("defaults").onclick = () => {
        live.config = { ...settings };
        reset();
      };
  };
let drag: PointerEvent | undefined,
  origin = new V(),
  scale = 1;
const touches = new Set<number>();
function release() {
  live.grab = undefined;
  drag = undefined;
  controls.enabled = true;
}
canvas.addEventListener(
  "pointerdown",
  (e) => {
    panel.hidden = true;
    touches.add(e.pointerId);
    if (touches.size > 1) {
      release();
      return;
    }
    if (cursor >= 0) return;
    let best = -1,
      dist = Infinity;
    scale =
      (2 *
        Math.tan((camera.fov * Math.PI) / 360) *
        camera.position.distanceTo(controls.target)) /
      innerHeight;
    live.joints.forEach((p, i) => {
      const ndc = p.clone().project(camera);
      const dx = ((ndc.x + 1) * innerWidth) / 2 - e.clientX,
        dy = ((1 - ndc.y) * innerHeight) / 2 - e.clientY;
      const gap = Math.hypot(dx, dy);
      if (gap < dist && gap < Math.max(20, (i < 4 ? 0.16 : 0.093) / scale)) {
        best = i;
        dist = gap;
      }
    });
    if (best >= 0) {
      resume();
      origin = live.joints[best].clone();
      live.grab = { index: best, target: origin.clone() };
      drag = e;
      controls.enabled = false;
      canvas.setPointerCapture(e.pointerId);
    }
  },
  true,
);
canvas.onpointermove = (e) => {
  if (!drag || !live.grab || drag.pointerId !== e.pointerId) return;
  live.grab.target
    .set(e.clientX - drag.clientX, drag.clientY - e.clientY, 0)
    .multiplyScalar(scale)
    .applyQuaternion(camera.quaternion)
    .clampLength(0, 1.2)
    .add(origin);
};
canvas.onpointerup = (e) => {
  touches.delete(e.pointerId);
  if (drag && live.grab && e.timeStamp - drag.timeStamp < 270) {
    const d = new V(e.clientX - drag.clientX, 0, e.clientY - drag.clientY);
    live.push(
      d
        .applyAxisAngle(up, yaw())
        .multiplyScalar(
          live.config.impulse / Math.max(65, e.timeStamp - drag.timeStamp),
        )
        .clampLength(0, 360),
      live.grab.index,
    );
  }
  release();
};
canvas.onpointercancel = (e) => {
  touches.delete(e.pointerId);
  release();
};
function advance() {
  const move = input
    .clone()
    .add(
      new V(
        +keys.has("KeyD") - +keys.has("KeyA"),
        0,
        +keys.has("KeyS") - +keys.has("KeyW"),
      ),
    )
    .clampLength(0, 1)
    .applyAxisAngle(up, yaw());
  live.step(move);
  if (++ticks % 3 === 0) snapshot();
}
let last = performance.now();
r.setAnimationLoop((now) => {
  bank +=
    Math.max(0, Math.min(0.085, (now - last) / 1000)) * (paused ? 0 : rate);
  last = now;
  while (!paused && bank >= dt) {
    bank -= dt;
    if (cursor < 0) advance();
    else if ((cursor += 1 / 3) >= history.length) {
      cursor = history.length - 1;
      paused = true;
      sync();
    }
  }
  if (cursor >= 0) {
    scrub.value = String(Math.floor(cursor));
    timeline.querySelector("output")!.textContent =
      (cursor / 40).toFixed(2) + " s";
  }
  const h = cursor < 0 ? live : history[Math.floor(cursor)];
  pose(h);
  tether.visible = !!h.grab;
  if (h.grab)
    tether.geometry.setFromPoints([h.joints[h.grab.index], h.grab.target]);
  const base = h.p.clone();
  base.y = h.ground(base.x);
  const focus = base.clone();
  focus.y = h.elevation + 0.89 + 0.58 * h.air;
  const spread = h.fall
    ? Math.min(1, h.fall * 3, Math.max(0, (2.12 - h.fall) * 2.5))
    : 0;
  if (h.fall) focus.y = Math.max(base.y + 0.47, h.joints[0].y - 0.08);
  const fov =
    34 + spread * Math.min(17, Math.max(0, (0.64 - camera.aspect) * 67));
  if (fov !== camera.fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  camera.position.add(focus.clone().sub(controls.target));
  controls.target.copy(focus);
  controls.update();
  sun.position.copy(base).add(new V(-3, 5, 3));
  sun.target.position.copy(base);
  grid.position.set(Math.round(base.x), 0.001, Math.round(base.z));
  floor.position.set(base.x, h.course === "Shuttle" ? -0.26 : 0, base.z);
  shadow.position.copy(floor.position);
  shadow.position.y += 0.002;
  ring.position.copy(base);
  ring.position.y += 0.006;
  ring.visible = h.course !== "Steps";
  grid.visible = h.course !== "Shuttle";
  wall.visible = edge.visible = h.course === "Barrier";
  wall.position.z = edge.position.z = base.z;
  stairs.flat().forEach((m) => {
    m.visible = h.course === "Steps";
    m.position.z = base.z;
  });
  deck.visible = h.course === "Shuttle";
  deck.position.set(base.x, -0.126, base.z);
  stripes.forEach((m, i) => {
    m.visible = deck.visible;
    m.position.set(Math.round(base.x) + h.drift + i - 10, 0, base.z);
  });
  floor.material.color.setHex(h.course === "Ice" ? 0xc5e1ee : 0xe8e7e3);
  if (rig.visible) {
    const load =
      h.fall || h.air
        ? "No stance"
        : h.feet
            .map((f, i) => (i ? "L " : "R ") + Math.round(f.load * 100) + "%")
            .join("  ");
    if (el("load").textContent !== load) el("load").textContent = load;
    lines.geometry.setFromPoints(
      links.flatMap(([a, b]) => [h.joints[a], h.joints[b]]),
    );
    lines.frustumCulled = false;
    h.joints.forEach((p, i) => points[i].position.copy(p));
    points[16].position.copy(h.com);
    points[17].position.copy(h.capture);
    points[17].position.y = base.y + 0.04;

    loads.forEach((mesh, i) => {
      mesh.position.copy(h.feet[i].p);
      mesh.position.y += 0.012;
      mesh.scale.setScalar(0.6 + h.feet[i].load);
      mesh.visible = h.feet[i].load > 0 && !h.fall;
    });
  }
  const status =
    h.state +
    "   /   " +
    (h.measured < 0.075 ? 0 : h.measured).toFixed(2) +
    " m/s";
  if (el("status").textContent !== status) el("status").textContent = status;
  r.render(scene, camera);
});
