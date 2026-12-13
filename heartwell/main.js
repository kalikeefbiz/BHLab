import { Raycaster, Vector2 } from "three";
import { createHeartwell } from "./machine.js";
import { createStudio } from "./studio.js";
import { catalogue, icon } from "./catalogue.js";
import { operatePanel } from "./panel.js";

const el = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const ids = Object.keys(catalogue);
const touch = matchMedia("(pointer:coarse)").matches;
const canvas = el("viewport");
const reduced = matchMedia("(prefers-reduced-motion:reduce)").matches;
let outdoor = query.get("scene") === "canyon";
let playback;
let part = "all",
  machine,
  studio,
  signal,
  paused = reduced || query.has("paused") || query.has("still");
let last = 0,
  dirty = true,
  request = 0,
  building = false,
  mirrorDue = 0,
  contextLost = false,
  top = false;
let pixelLimit = touch ? 1.85 : 1.65;
let samples = 0,
  elapsed = 0;

function label(b, key, title) {
  b.innerHTML = icon(key);
  b.title = title;
  b.setAttribute("aria-label", title);
}
for (let node of document.querySelectorAll("[data-icon]")) label(node, node.dataset.icon, node.title);
for (let id of ids) {
  const btn = document.createElement("button");
  const name = catalogue[id][0];
  btn.innerHTML = icon(id) + name;
  btn.dataset.part = id;
  btn.onclick = () => select(id);
  el("parts").append(btn);
  el("select").add(new Option(name, id));
}
function fail(error) {
  console.error(error);
  el("loading").hidden = false;
  el("loading").innerHTML =
    '<span>3D view unavailable. Enable WebGL 2 and reload, or <a href="../heartwell/kit/Heartwell-kit.zip">download the full kit</a>.</span>';
}
function wake() {
  dirty = true;
  if (!request && !contextLost && !document.hidden) request = requestAnimationFrame(tick);
}
function fit(keep = false) {
  if (!studio || !machine) return;
  const frame = el("frame").getBoundingClientRect();
  const W = document.body.clientWidth,
    H = document.body.clientHeight;
  if (!W || !H || frame.width < 1 || frame.height < 1) return;
  const dpr = Math.min(devicePixelRatio, pixelLimit, Math.sqrt(2150000 / (W * H)));
  studio.resize(W, H, dpr);
  studio.reset(catalogue[part][1], frame, top, keep);
  wake();
}
function changeView(overhead) {
  top = overhead;
  studio.controls.autoRotate = false;
  el("spin").setAttribute("aria-pressed", false);
  fit();
}
function install(id) {
  const level =
    query.has("q") && ["0", "1", "2"].includes(query.get("q")) ? Number(query.get("q")) : id === "all" ? 1 : 2;
  machine?.dispose();
  machine = createHeartwell({ part: id, quality: level });
  machine.update(0, signal);
  part = id;
  studio.scene.add(machine.root);
  for (let btn of el("parts").children) btn.setAttribute("aria-current", btn.dataset.part === id);
  el("select").value = id;
  el("moduleName").textContent = catalogue[id][0];
  el("activeGLB").href = (location.pathname.includes("/experimental/") ? "../heartwell/kit/" : "./kit/") + (id === "all" ? "Heartwell" : id) + ".glb";
  el("activeGLB").querySelector("b").textContent = catalogue[id][0];
  el("help").textContent = touch
    ? "Drag to orbit · Pinch to zoom"
    : id === "all"
      ? "Drag to orbit · Scroll to zoom · Select a module"
      : "Drag to orbit · Scroll to zoom · Right-drag to pan";
  document.title = catalogue[id][0] + " · Heartwell · BH Lab";
  changeView(false);
  last = 0;
}
function select(id) {
  if (building || !ids.includes(id)) return;
  if (id === part) {
    changeView(false);
    return;
  }
  let url = new URL(location.href);
  if (id === "all") url.searchParams.delete("part");
  else url.searchParams.set("part", id);
  history.replaceState({}, "", url);
  building = true;
  document.body.classList.add("busy");
  el("loading").hidden = false;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      try {
        install(id);
        building = false;
      } catch (error) {
        fail(error);
      }
    }),
  );
}
function pause() {
  label(el("playTrace"), paused ? "play" : "pause", paused ? "Play replay" : "Pause replay");
  label(el("pause"), paused ? "play" : "pause", paused ? "Resume motion" : "Pause motion");
  last = 0;
  wake();
}
function panel(open) {
  el("console").hidden = !open;
  document.body.classList.toggle("configuring", open);
  el("operate").setAttribute("aria-expanded", open);
  fit();
  if (open) el("close").focus({ preventScroll: true });
  else el("operate").focus({ preventScroll: true });
}
function clean(hide) {
  if (!el("console").hidden) panel(false);
  el("interface").hidden = hide;
  el("reveal").hidden = !hide;
  document.body.classList.toggle("clean", hide);
  if (studio) fit(true);
}
function zoom(factor) {
  let { camera, controls } = studio;
  let vector = camera.position.clone().sub(controls.target);
  vector.multiplyScalar(factor).clampLength(controls.minDistance, controls.maxDistance);
  camera.position.copy(controls.target).add(vector);
  controls.update();
  wake();
}
function tick(t) {
  request = 0;
  if (document.hidden || contextLost || !machine) return;
  const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
  let delta = t - last;
  last = t;
  dirty = false;
  if (!paused) playback(dt);
  machine.update(paused ? 0 : dt, signal);
  studio.draw(dt);
  if (!building && !el("loading").hidden) {
    el("loading").hidden = true;
    document.body.classList.remove("busy");
    document.body.dataset.ready = part;
  }
  // Adapt only after a sustained slowdown. Ignore loading, tab resumption and interruptions.
  if (!paused && delta > 0 && delta < 210 && pixelLimit > 1.1) {
    samples++;
    elapsed += delta;
    if (samples >= 55) {
      if (elapsed / samples > 41 && studio.renderer.getPixelRatio() > 1.1) {
        pixelLimit = Math.max(1.1, studio.renderer.getPixelRatio() * 0.8);
        fit(true);
      }
      samples = 0;
      elapsed = 0;
    }
  }
  if (!paused || studio.controls.autoRotate || dirty || mirrorDue > performance.now()) wake();
}
function switchScene(active) {
  outdoor = active;
  studio.environment(active);
  el("scene").setAttribute("aria-pressed", active);
  label(el("scene"), active ? "room" : "sun", active ? "Return to studio" : "View in Almond Valley");
  const url = new URL(location.href);
  if (active) url.searchParams.set("scene", "canyon");
  else url.searchParams.delete("scene");
  document.body.classList.toggle("outside", active);
  history.replaceState({}, "", url);
  if (machine) changeView(false);
}
function controls() {
  el("scene").onclick = () => switchScene(!outdoor);
  switchScene(outdoor);
  const orbit = studio.controls;
  orbit.autoRotateSpeed = 0.86;
  orbit.addEventListener("change", () => {
    mirrorDue = performance.now() + 248;
    wake();
  });
  orbit.addEventListener("start", () => {
    if (orbit.autoRotate) {
      orbit.autoRotate = false;
      el("spin").setAttribute("aria-pressed", false);
    }
  });
  el("select").onchange = (e) => select(e.target.value);
  el("prev").onclick = () => select(ids[(ids.indexOf(part) + ids.length - 1) % ids.length]);
  el("next").onclick = () => select(ids[(ids.indexOf(part) + 1) % ids.length]);
  el("zoomIn").onclick = () => zoom(0.74);
  el("zoomOut").onclick = () => zoom(1.35);
  el("spin").onclick = () => {
    orbit.autoRotate = !orbit.autoRotate;
    el("spin").setAttribute("aria-pressed", orbit.autoRotate);
    wake();
  };
  el("reset").onclick = () => changeView(false);
  el("plan").onclick = () => changeView(true);
  el("pause").onclick = () => {
    paused = !paused;
    pause();
  };
  el("clear").onclick = () => clean(true);
  el("reveal").onclick = () => clean(false);
  el("operate").onclick = () => panel(el("console").hidden);
  el("close").onclick = () => panel(false);
  el("download").onclick = () => el("downloads").showModal();
  el("dismiss").onclick = () => el("downloads").close();
  el("downloads").onclick = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      e.currentTarget.close();
  };
  document.addEventListener("keydown", (e) => {
    if (el("downloads").open) return;
    if (e.key === "Escape") {
      if (el("interface").hidden) clean(false);
      else if (!el("console").hidden) panel(false);
      else select("all");
    }
    if (e.target.matches("button,input,select,a")) return;
    if (e.key === "ArrowRight") el("next").click();
    if (e.key === "ArrowLeft") el("prev").click();
    if (e.key === " ") el("pause").click();
    if (e.key === "+") zoom(0.74);
    if (e.key === "-") zoom(1.35);
  });
  let tap;
  canvas.addEventListener("pointerdown", (e) => {
    tap = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY, performance.now()] : null;
  });
  canvas.addEventListener("pointercancel", () => (tap = null));
  canvas.addEventListener("pointerup", (e) => {
    if (part !== "all" || !tap || el("interface").hidden || !el("console").hidden) return;
    let [x, y, t] = tap;
    tap = null;
    if (Math.hypot(e.clientX - x, e.clientY - y) > 5 || performance.now() - t > 410) return;
    const ray = new Raycaster();
    ray.setFromCamera(
      new Vector2((2 * x) / canvas.clientWidth - 1, 1 - (2 * y) / canvas.clientHeight),
      studio.camera,
    );
    const solid = [];
    machine.root.traverseVisible((o) => {
      if (o.isMesh) solid.push(o);
    });
    let node = ray.intersectObjects(solid, false)[0]?.object;
    if (!node) return;
    while (node.parent && node.parent !== machine.root) node = node.parent;
    select(node.name);
  });
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    contextLost = true;
  });
  canvas.addEventListener("webglcontextrestored", () => location.reload());
  addEventListener("resize", () => fit());
  document.addEventListener("visibilitychange", () => {
    last = 0;
    wake();
  });
  el("playTrace").onclick = () => el("pause").click();
  playback = operatePanel((value) => {
    if (JSON.stringify(signal?.lv) !== JSON.stringify(value.lv)) studio.renderer.shadowMap.needsUpdate = true;
    signal = value;
    wake();
  });
}
try {
  studio = createStudio(canvas);
  controls();
  if (query.has("clean")) clean(true);
  pause();
  install(ids.includes(query.get("part")) ? query.get("part") : "all");
} catch (error) {
  fail(error);
}
