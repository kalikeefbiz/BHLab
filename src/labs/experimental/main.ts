// BH Lab — Experimental Lab.
// Shares the studio shell, StudioViewport, FrameMonitor and graphite-and-brass design system.
// Loads modular engineering prototypes strictly from manifest data (no game code imports).
import * as THREE from "three";
import { BASE, el, labShell } from "../../platform/shell";
import { icon } from "../../platform/icons";
import { FrameMonitor, StudioViewport, type ViewPreset } from "../../engine/studio";
import { loadManifest, loadProjects, type LoadedManifest, type SubjectManifest } from "../../providers/manifest";
import { experimentalSubjectProblems, type ExperimentalSubject } from "./subject";
import { HeartwellRig, type HeartwellControlsState, type HeartwellTelemetry } from "./heartwellRig";

const shell = labShell({
  module: "experimental",
  crumb: "Heartwell V3 Prototype",
  railTitle: "Prototypes",
  canvasLabel: "Experimental Lab 3D viewport",
  tabs: [
    { id: "systems", label: "Systems", icon: "inspect" },
    { id: "diagnostics", label: "Diagnostics", icon: "validate" },
    { id: "perf", label: "Performance", icon: "perf" },
  ],
});

shell.hudTools.prepend(el("a", { class: "bh-btn", href: BASE + "experimental/" }, "← Heartwell"));
const studio = new StudioViewport(shell.canvas);
// Expand camera clipping & orbit envelope for architectural / ravine-scale prototypes
studio.camera.near = 0.1;
studio.camera.far = 260;
studio.camera.updateProjectionMatrix();
studio.controls.maxDistance = 85;
studio.controls.minDistance = 2.0;

const monitor = new FrameMonitor();

const state: HeartwellControlsState = {
  waterLevel: 0.76,
  steamLoad: 0.78,
  extractionRate: 0.80,
  purifyFlow: 0.82,
  playing: true,
};

let currentManifest: LoadedManifest<ExperimentalSubject> | null = null;
let currentSubject: ExperimentalSubject | null = null;
let rig: HeartwellRig | null = null;
let latestTelemetry: HeartwellTelemetry | null = null;

// ---- HUD viewport tools (top right, matching Character Lab)
const btnGrid = el("button", { type: "button", class: "bh-btn icon", title: "Measurement grid (G)", "aria-label": "Grid", "aria-pressed": "false" }, icon("grid"));
const btnRuler = el("button", { type: "button", class: "bh-btn icon", title: "Height ruler (R)", "aria-label": "Ruler", "aria-pressed": "false" }, icon("ruler"));
const btnFrame = el("button", { type: "button", class: "bh-btn icon", title: "Reframe (F)", "aria-label": "Reframe" }, icon("frame"));
const btnInspector = el("button", { type: "button", class: "bh-btn bh-only-compact", "aria-label": "Inspector" }, icon("inspect"), "Inspector");
const toolGroup = el("div", { class: "bh-toolgroup" }, btnGrid, btnRuler, btnFrame);
shell.hudTools.append(toolGroup, btnInspector);

btnGrid.addEventListener("click", () => {
  studio.setGrid(!studio.grid);
  btnGrid.setAttribute("aria-pressed", String(studio.grid));
});
btnRuler.addEventListener("click", () => {
  studio.setRuler(!studio.rulerOn);
  btnRuler.setAttribute("aria-pressed", String(studio.rulerOn));
});
btnFrame.addEventListener("click", () => frameView("three-quarter"));
btnInspector.addEventListener("click", () => shell.setInspector(shell.workspace.dataset.inspector !== "open"));

// ---- Tool dock (bottom centre: camera presets + playback)
const presets: { id: ViewPreset | "ravine"; label: string }[] = [
  { id: "three-quarter", label: "3/4" },
  { id: "front", label: "Front" },
  { id: "side", label: "Side" },
  { id: "back", label: "Back" },
  { id: "ravine", label: "Ravine" },
];
const camSeg = el("div", { class: "bh-seg", role: "group", "aria-label": "Camera preset" });
for (const p of presets) {
  const b = el("button", { type: "button", "data-cam": p.id, "aria-pressed": String(p.id === "three-quarter") }, p.label);
  b.addEventListener("click", () => {
    for (const o of camSeg.querySelectorAll("button")) o.setAttribute("aria-pressed", String(o === b));
    frameView(p.id);
  });
  camSeg.append(b);
}
const btnPlay = el("button", { type: "button", class: "bh-btn primary", "aria-pressed": "true" }, icon("pause"), "Running");
btnPlay.addEventListener("click", () => {
  state.playing = !state.playing;
  btnPlay.setAttribute("aria-pressed", String(state.playing));
  btnPlay.replaceChildren(icon(state.playing ? "pause" : "play"), state.playing ? "Running" : "Paused");
});
shell.dock.append(el("div", { class: "bh-strip" }, camSeg, btnPlay));

function frameView(preset: ViewPreset | "ravine") {
  if (!currentSubject) return;
  const h = currentSubject.heightM;
  const target = preset === "ravine" ? new THREE.Vector3(0, -0.8, 1.5) : new THREE.Vector3(0, Math.min(5.2, h * 0.28), 0);
  const dist = preset === "ravine" ? 21 : Math.max(24, currentSubject.footprintM * 1.35);
  if (preset === "ravine") {
    studio.controls.target.copy(target);
    studio.camera.position.set(10.5, 6.2, 16.5);
    studio.controls.update();
  } else {
    studio.view(preset, target, dist);
  }
}

// ---- Inspector: Systems Tab (live sliders + subsystem isolation chips)
const systemsPane = shell.panes.systems;
const subChipsHost = el("div", { class: "bh-chips" });
const subjectNoteEl = el("p", { class: "bh-prose" });

function makeSlider(label: string, key: "waterLevel" | "steamLoad" | "extractionRate" | "purifyFlow", hint: string) {
  const valEl = el("span", { class: "bh-mono" }, `${Math.round(state[key] * 100)}%`);
  const input = el("input", {
    type: "range",
    class: "bh-range",
    min: "0",
    max: "100",
    step: "1",
    value: String(Math.round(state[key] * 100)),
    "aria-label": label,
  }) as HTMLInputElement;
  input.addEventListener("input", () => {
    const v = Number(input.value) / 100;
    state[key] = v;
    valEl.textContent = `${input.value}%`;
  });
  return el("div", { class: "bh-field" },
    el("label", {}, el("span", {}, label), valEl),
    input,
    el("span", { class: "bh-note" }, hint),
  );
}

const presetDryBtn = el("button", { type: "button", class: "bh-btn" }, "Dry ravine (0%)");
const presetNormalBtn = el("button", { type: "button", class: "bh-btn" }, "Normal (76%)");
const presetSurgeBtn = el("button", { type: "button", class: "bh-btn" }, "Full surge (100%)");
function applyPreset(w: number, st: number, ex: number, pu: number) {
  state.waterLevel = w; state.steamLoad = st; state.extractionRate = ex; state.purifyFlow = pu;
  const ranges = systemsPane.querySelectorAll<HTMLInputElement>("input[type=range]");
  const vals = [w, st, ex, pu];
  ranges.forEach((r, idx) => {
    r.value = String(Math.round(vals[idx] * 100));
    const lbl = r.previousElementSibling?.querySelector(".bh-mono");
    if (lbl) lbl.textContent = `${r.value}%`;
  });
  if (rig) {
    latestTelemetry = rig.update(0.016, state);
    renderDiagnostics(latestTelemetry);
  }
}
presetDryBtn.addEventListener("click", () => applyPreset(0, 0.85, 0.25, 0.25));
presetNormalBtn.addEventListener("click", () => applyPreset(0.76, 0.78, 0.80, 0.82));
presetSurgeBtn.addEventListener("click", () => applyPreset(1.0, 1.0, 1.0, 1.0));

systemsPane.append(
  el("div", { class: "bh-section" }, el("div", { class: "bh-caps" }, "Prototype notes"), subjectNoteEl),
  el("div", { class: "bh-section" },
    el("div", { class: "bh-caps" }, "Live engineering controls"),
    makeSlider("Ravine water level", "waterLevel", "Fills or drains the carved ravine; drops below -2.75 m dry out the turbine blades."),
    makeSlider("Steam boiler load", "steamLoad", "Drives firebox embers, stack steam plumes and twin turbine RPM via rear steam headers."),
    makeSlider("Aerth extraction rate", "extractionRate", "Drives pressurized Aerth H2O glass column lift and rotary drill crown."),
    makeSlider("Purification flow", "purifyFlow", "Drives stage 1–3 filtration sight-glasses from mineral Aerth to crystal spring water."),
    el("div", { class: "bh-chips" }, presetDryBtn, presetNormalBtn, presetSurgeBtn),
  ),
  el("div", { class: "bh-section" }, el("div", { class: "bh-caps" }, "Subsystem isolation"), subChipsHost),
);

// ---- Inspector: Diagnostics Tab
const diagList = el("div", { class: "bh-readouts" });
shell.panes.diagnostics.append(
  el("div", { class: "bh-section" }, el("div", { class: "bh-caps" }, "Hydraulic & mechanical telemetry"), diagList),
);

function renderDiagnostics(t: HeartwellTelemetry) {
  const row = (label: string, value: string, flag: "ok" | "watch" | "high" | "info") =>
    el("div", { class: `bh-readout ${flag}` }, el("span", {}, label), el("b", {}, value));
  diagList.replaceChildren(
    row("Ravine water elevation", `${t.waterElevM.toFixed(2)} m`, t.waterElevM > -1.2 ? "ok" : t.waterElevM > -2.5 ? "watch" : "high"),
    row("Turbine blade submersion", t.submersionM > 0.08 ? `${t.submersionM.toFixed(2)} m` : "Dry", t.submersionM > 0.08 ? "ok" : "watch"),
    row("Blade tip velocity", `${t.bladeTipSpeedMs.toFixed(2)} m/s`, t.bladeTipSpeedMs > 0.2 ? "info" : "watch"),
    row("Water-blade splash", t.splashActive ? `Active (${t.activeSplashDrops} drops)` : "Suppressed (dry / idle)", t.splashActive ? "ok" : "info"),
    row("Aerth raw intake", `${Math.round(t.aerthIntakeLs)} L/s`, "info"),
    row("Purified spring output", `${Math.round(t.springOutputLs)} L/s`, t.springOutputLs > 100 ? "ok" : "watch"),
    row("Loaded modules", `${t.partsLoaded} GLBs`, "info"),
    row("Scene triangles", t.triangles.toLocaleString(), t.triangles < 30000 ? "ok" : "watch"),
  );
}

// ---- Inspector: Performance Tab
const perfFigures = el("div", { class: "bh-figures" });
const perfReadouts = el("div", { class: "bh-readouts" });
shell.panes.perf.append(
  el("div", { class: "bh-section" }, el("div", { class: "bh-caps" }, "Frame timing"), perfFigures),
  el("div", { class: "bh-section" }, el("div", { class: "bh-caps" }, "Renderer cost"), perfReadouts),
);

function renderPerf() {
  const info = studio.renderer.info;
  perfFigures.replaceChildren(
    el("div", { class: "bh-figure" }, el("span", {}, "FPS"), el("b", {}, `${Math.round(monitor.fps)}`)),
    el("div", { class: "bh-figure" }, el("span", {}, "Frame avg"), el("b", {}, `${monitor.avg.toFixed(1)} ms`)),
    el("div", { class: "bh-figure" }, el("span", {}, "p95"), el("b", {}, `${monitor.p95.toFixed(1)} ms`)),
  );
  perfReadouts.replaceChildren(
    el("div", { class: "bh-readout info" }, el("span", {}, "Draw calls"), el("b", {}, String(info.render.calls))),
    el("div", { class: "bh-readout info" }, el("span", {}, "Triangles"), el("b", {}, info.render.triangles.toLocaleString())),
    el("div", { class: "bh-readout info" }, el("span", {}, "Shared PBR textures"), el("b", {}, String(latestTelemetry?.textureCount ?? 0))),
  );
}

// ---- Subject loading
async function selectSubject(subject: ExperimentalSubject) {
  if (!currentManifest) return;
  currentSubject = subject;
  for (const a of shell.railBody.querySelectorAll<HTMLButtonElement>("[data-subject]")) {
    a.setAttribute("aria-current", String(a.dataset.subject === subject.id));
  }
  shell.setRail(false);
  shell.state.loading(`Loading ${subject.label}`, "Fetching modular GLBs and shared tiling PBR maps…", 0);

  if (rig) {
    studio.stage.remove(rig.root);
    rig.dispose();
    rig = null;
  }

  const next = new HeartwellRig(subject);
  try {
    await next.load(currentManifest.asset(""), (p) => shell.state.progress(p));
    rig = next;
    studio.stage.add(rig.root);
    studio.fitSubject(subject.heightM, subject.footprintM * 0.5);
    // Adjust key light shadow frustum for large architectural prototype
    studio.key.position.set(-16, 28, 20);
    const sc = studio.key.shadow.camera;
    sc.left = -20; sc.right = 20; sc.top = 24; sc.bottom = -14; sc.near = 2; sc.far = 85;
    sc.updateProjectionMatrix();

    shell.hudTitle.replaceChildren(el("b", {}, subject.label), el("span", {}, subject.usedIn));
    subjectNoteEl.textContent = subject.note || subject.usedIn;

    // Build subsystem visibility chips
    subChipsHost.replaceChildren();
    for (const [name] of rig.subsystems) {
      const chip = el("button", { type: "button", class: "bh-btn", "aria-pressed": "true" }, name);
      chip.addEventListener("click", () => {
        const on = chip.getAttribute("aria-pressed") !== "true";
        chip.setAttribute("aria-pressed", String(on));
        rig?.setSubsystemVisible(name, on);
      });
      subChipsHost.append(chip);
    }

    frameView("three-quarter");
    latestTelemetry = rig.update(0.016, state);
    renderDiagnostics(latestTelemetry);
    shell.state.hide();
  } catch (err) {
    shell.state.error("Could not load prototype", err instanceof Error ? err.message : String(err), {
      label: "Retry",
      run: () => void selectSubject(subject),
    });
  }
}

function renderRail(m: SubjectManifest<ExperimentalSubject>) {
  shell.railBody.replaceChildren();
  const byGroup = new Map<string, ExperimentalSubject[]>();
  for (const g of m.groups) byGroup.set(g.id, []);
  for (const s of m.subjects) byGroup.get(s.group)?.push(s);
  for (const g of m.groups) {
    const items = byGroup.get(g.id) ?? [];
    if (!items.length) continue;
    const ul = el("div", { class: "bh-list" });
    for (const s of items) {
      const btn = el("button", { type: "button", "data-subject": s.id },
        el("b", {}, s.label),
        el("span", {}, s.usedIn),
      );
      btn.addEventListener("click", () => void selectSubject(s));
      ul.append(btn);
    }
    shell.railBody.append(el("div", { class: "bh-section" }, el("div", { class: "bh-caps" }, g.label), ul));
  }
}

// ---- Boot from project index or ?manifest=<url>
async function boot() {
  shell.state.loading("Loading Experimental Lab", "Reading project manifest…");
  try {
    const params = new URLSearchParams(location.search);
    const customManifest = params.get("manifest");
    let manifestUrl = customManifest;
    if (!manifestUrl) {
      const projects = await loadProjects(`${BASE}projects/index.json`);
      const proj = projects.find((p) => p.discipline === "experimental");
      if (!proj) {
        shell.state.empty("No experimental prototypes registered", "Register a project with discipline \"experimental\" in public/projects/index.json.");
        return;
      }
      manifestUrl = `${BASE}${proj.manifest}`;
    }
    const loaded = await loadManifest<ExperimentalSubject>(manifestUrl, experimentalSubjectProblems);
    currentManifest = loaded;
    renderRail(loaded.manifest);
    const want = params.get("subject");
    const first = loaded.manifest.subjects.find((s) => s.id === want) ?? loaded.manifest.subjects[0];
    await selectSubject(first);
  } catch (err) {
    shell.state.error("Manifest error", err instanceof Error ? err.message : String(err));
  }
}

// ---- Keyboard shortcuts (matching Character Lab)
window.addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  if (e.key === "g" || e.key === "G") btnGrid.click();
  else if (e.key === "r" || e.key === "R") btnRuler.click();
  else if (e.key === "f" || e.key === "F") frameView("three-quarter");
  else if (e.key === "i" || e.key === "I") btnInspector.click();
  else if (e.key === " ") { e.preventDefault(); btnPlay.click(); }
});

// ---- Render loop
let uiTimer = 0;
function loop() {
  requestAnimationFrame(loop);
  const dtMs = monitor.tick();
  const dt = Math.min(0.05, dtMs / 1000);
  if (rig) latestTelemetry = rig.update(dt, state);
  studio.render();
  uiTimer += dt;
  if (uiTimer >= 0.25) {
    uiTimer = 0;
    if (latestTelemetry) renderDiagnostics(latestTelemetry);
    renderPerf();
  }
}

// Expose read-only inspection handle for automated E2E verification
(window as unknown as Record<string, unknown>).__lab = {
  get subject() { return currentSubject?.id ?? null; },
  get telemetry() { return latestTelemetry; },
  state,
  applyPreset,
  frameView,
};

void boot();
requestAnimationFrame(loop);
