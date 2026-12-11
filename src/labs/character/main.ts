// BH Lab · Character Lab (docs/CHARACTER_LAB.md).
//
// Loads one character subject from a project's manifest (providers/manifest.ts, subject.ts) with the shared
// loader setup (GLTFLoader + Meshopt + KTX2 with the Basis transcoder), stands it in the studio viewport
// (engine/studio.ts), and runs the standard suite (suite.ts): procedural poses, the character's own clips,
// a clothing sequence and a runtime check, with readouts (measure.ts) and the reviewer's PASS / FAIL / N/A
// per test, exported as the gate report (report.ts).
//
// The suite, rig, measurements and report are Hood Hero's Character Validation Lab, ported unchanged;
// what is new is the project-independent loading and the studio presentation. Studio Mode only: no game
// state, nothing written to any model.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { BASE, el, labShell } from "../../platform/shell";
import { icon } from "../../platform/icons";
import { FrameMonitor, StudioViewport, type ViewPreset } from "../../engine/studio";
import { loadManifest, loadProjects, ManifestError, type LoadedManifest, type ProjectEntry } from "../../providers/manifest";
import { buildCharacter, characterSubjectProblems, type CharacterSubject } from "./subject";
import type { SkeletonSpec } from "./retarget";
import { LabRig } from "./rig";
import {
  buildProbes, edgeStrain, probeReadouts, readMeshes, readProbes, restInverses, samplePose, strainReadouts, weightReport,
  worstProbes, worstStrain, shown, type MeshData, type ProbeResult, type Readout, type StrainStats,
} from "./measure";
import { CLOTHING_SEQUENCE, POSE_LENGTH, POSE_PEAK, poseWeight, SUITE, testById, type LabTest } from "./suite";
import {
  download, gateOf, loadReview, reviewKey, REPORT_FORMAT, REPORT_VERSION, saveReview, type LabReport, type StoredReview, type TestRecord, type Verdict,
} from "./report";
import "./character.css";

const params = new URLSearchParams(location.search);

// ---------------------------------------------------------------- shell
const shell = labShell({
  module: "character", crumb: "Character Lab", railTitle: "Subjects", canvasLabel: "Character under test. Drag to orbit, pinch to zoom, two fingers to pan.",
  tabs: [
    { id: "inspect", label: "Inspect", icon: "layers" },
    { id: "diagnostics", label: "Diagnostics", icon: "list" },
    { id: "validation", label: "Validation", icon: "check" },
    { id: "performance", label: "Performance", icon: "gauge" },
  ],
});
document.title = "Character Lab · BH Lab";
const wide = matchMedia("(min-width: 1280px)");
shell.setInspector(wide.matches);
wide.addEventListener("change", () => shell.setInspector(wide.matches));
const P = shell.panes;

// ---------------------------------------------------------------- viewport
const studio = new StudioViewport(shell.canvas);
const { scene, camera, controls, renderer, stage } = studio;
const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1, 0.42), new THREE.MeshStandardMaterial({ color: 0x3b3833, roughness: 0.85 }));
seat.visible = false;
seat.castShadow = seat.receiveShadow = true;
scene.add(seat);
studio.setGrid(params.get("grid") === "1");
const ktx2 = new KTX2Loader().setTranscoderPath(`${BASE}basis/`).detectSupport(renderer);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx2);

// ---------------------------------------------------------------- loaded state
let project: ProjectEntry;
let provider: LoadedManifest<CharacterSubject>;
let entry: CharacterSubject;
let model: THREE.Object3D;
let rig: LabRig;
let meshes: MeshData[] = [];
let restInv = new Map<THREE.Bone, THREE.Matrix4>();
let height = 1.8;
let weightReadouts: Readout[] = [];
let strayVerts = new Map<MeshData, Set<number>>();
const clips = new Map<string, { clip: THREE.AnimationClip; source: string }>();
let mixer: THREE.AnimationMixer | null = null;
let action: THREE.AnimationAction | null = null;
let ready = false;
let review: StoredReview = { reviewer: "", tests: {} };
const records = new Map<string, TestRecord>();
let lastStrain = new Map<MeshData, Float32Array>();
let runtimeReadouts: Readout[] = [];
let buildWarnings: string[] = [];

async function resolveProvider() {
  const projects = await loadProjects(`${BASE}projects/index.json`);
  const chars = projects.filter((p) => p.discipline === "character");
  if (!chars.length) throw new ManifestError("no character projects are registered (public/projects/index.json)");
  // An ad hoc manifest (?manifest=<url>) is a studio-only way to review a project before it is registered.
  const adhoc = params.get("manifest");
  project = adhoc ? { id: "adhoc", name: "Ad hoc manifest", discipline: "character", manifest: adhoc } : chars.find((p) => p.id === params.get("p")) ?? chars[0];
  provider = await loadManifest<CharacterSubject>(new URL(project.manifest, new URL(BASE, location.href)).href, characterSubjectProblems);
  if (adhoc) project = { ...project, id: provider.manifest.project.id, name: provider.manifest.project.name };
  const subjects = provider.manifest.subjects;
  entry = subjects.find((s) => s.id === params.get("c")) ?? subjects[0];
  review = loadReview(project.id, entry.id, entry.legacyReviewKey);
  buildRail(chars);
}

async function load() {
  shell.state.loading(`Loading ${entry.label}`, `${provider.manifest.project.name} · ${entry.model.split("/").pop()}`);
  let skeleton: SkeletonSpec | null = null;
  if (entry.retarget) {
    const u = provider.data("skeletons", entry.retarget);
    skeleton = u ? await fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
  }
  const built = await buildCharacter(entry, loader, provider.asset, skeleton);
  buildWarnings = built.warnings;
  stage.add(built.root);
  model = built.model;
  model.updateMatrixWorld(true);
  height = entry.heightM;
  rig = new LabRig(model);
  restInv = restInverses(rig);
  meshes = readMeshes(model);
  const w = weightReport(meshes, rig, height);
  weightReadouts = w.readouts; strayVerts = w.stray;
  // Clips: what the project plays for each role ("game:idle"), then every named clip in the files loaded.
  const files = built.files;
  const resolve = (ref: string | undefined) => {
    if (!ref) return null;
    const [path, name] = ref.split("#");
    const g = files.get(provider.asset(path));
    const c = g && (name ? g.animations.find((a) => a.name === name) : g.animations[0]);
    return c ? { clip: built.fit(c), source: name ? `${name} (${path.split("/").pop()})` : `first clip of ${path.split("/").pop()}` } : null;
  };
  for (const [role, ref] of Object.entries(entry.clips)) {
    const r = resolve(ref);
    if (r) clips.set(`game:${role}`, r);
  }
  // The project's idle falls back to the model's first clip when the subject names none.
  if (!clips.has("game:idle")) { const r = resolve(entry.model); if (r) clips.set("game:idle", { ...r, source: `${r.source}, the game's idle fallback` }); }
  const modelUrl = provider.asset(entry.model);
  for (const [u, g] of [...files].sort(([a], [b]) => (a === modelUrl ? -1 : b === modelUrl ? 1 : 0))) {
    for (const c of g.animations) if (!clips.has(c.name) && !c.name.includes("|")) clips.set(c.name, { clip: built.fit(c), source: `${c.name} (${u.split("/").pop()})` });
  }
  for (const x of SUITE) probeCache.set(x.id, buildProbes(x.probes ?? [], meshes, rig, height, model));
  mixer = new THREE.AnimationMixer(model);
  buildBoneList();
  // Studio fit: shadows, contact shadow and ruler sized to this subject's height and footprint.
  const box = new THREE.Box3().setFromObject(model);
  studio.fitSubject(height, Math.max(0.3, Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 0.45));
  renderSubjectCard();
  ready = true;
}

// ---------------------------------------------------------------- test state
let test: LabTest = testById(params.get("t") ?? "") ?? SUITE[0];
let t = 0, playing = true, speed = 1;
const SPEEDS = [1, 0.5, 0.25, 0.1];
let clipName: string | null = null;
let crowd: { root: THREE.Object3D; mixer: THREE.AnimationMixer }[] = [];

function clipFor(tst: LabTest): string | null {
  for (const c of tst.clips ?? []) if (clips.has(c)) return c;
  return null;
}
/**
 * A fresh action for the current clip. The mixer only writes a bone when its sampled value changes, so
 * after anything else has moved the bones (a measurement, a pose) the action is rebuilt from rest.
 */
function restartAction() {
  if (!mixer || !clipName) return;
  mixer.stopAllAction(); mixer.uncacheRoot(model); rig.reset();
  action = mixer.clipAction(clips.get(clipName)!.clip);
  action.setLoop(THREE.LoopRepeat, Infinity).play();
  mixer.setTime(t);
}
function length(): number {
  if (test.kind === "pose") return POSE_LENGTH;
  if (test.kind === "sequence") return POSE_LENGTH * CLOTHING_SEQUENCE.length;
  return clipName ? clips.get(clipName)!.clip.duration : 1;
}
const missingRoles = (tst: LabTest) => (tst.needs ?? []).filter((r) => !rig.has(r));

function selectTest(next: LabTest) {
  test = next;
  t = 0;
  mixer?.stopAllAction();
  if (mixer) mixer.uncacheRoot(model);
  action = null;
  rig.reset();
  stage.position.y = 0;
  clipName = test.kind === "clip" || test.kind === "runtime" ? clipFor(test) : null;
  restartAction();
  setCrowd(false);
  seat.visible = !!test.seat;
  if (test.seat) placeSeat();
  const q = new URLSearchParams(location.search); q.set("t", test.id); history.replaceState(null, "", `?${q}`);
  for (const b of testButtons()) b.setAttribute("aria-pressed", String(b.dataset.test === test.id));
  testButtons().find((b) => b.dataset.test === test.id)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  buildCams(); buildRuntimeControls();
  setCamera(0);
  if (!records.has(test.id)) measure(test);
  renderReadouts(); renderVerdict(); renderStatus();
  if (viewMode === "weights") pickBone(test.cameras[0]?.role);
  applyView();
}

/** Poses the model for the current test at time `time` (pose and sequence tests), grounding the feet. */
function applyPose(tst: LabTest, time: number) {
  if (tst.kind === "pose") rig.pose(tst.pose!, poseWeight(time));
  else if (tst.kind === "sequence") {
    const i = Math.min(CLOTHING_SEQUENCE.length - 1, Math.floor(time / POSE_LENGTH));
    const sub = testById(CLOTHING_SEQUENCE[i])!;
    rig.pose(sub.pose!, poseWeight(time - i * POSE_LENGTH));
    seat.visible = !!sub.seat && poseWeight(time - i * POSE_LENGTH) > 0.6;
    if (seat.visible) placeSeat(sub);
  } else return;
  ground();
}
/** Keep the lowest foot joint at its rest height (procedural poses move the body, not the floor). */
const FEET = ["foot_l", "foot_r", "ball_l", "ball_r"];
function ground() {
  stage.position.y = 0;
  stage.updateMatrixWorld(true);
  let restMin = Infinity, now = Infinity;
  const v = new THREE.Vector3();
  for (const r of FEET) {
    const b = rig.role(r); if (!b) continue;
    restMin = Math.min(restMin, v.setFromMatrixPosition(new THREE.Matrix4().copy(restInv.get(b)!).invert()).y);
    now = Math.min(now, b.getWorldPosition(v).y);
  }
  if (Number.isFinite(restMin) && Number.isFinite(now)) stage.position.y = restMin - now;
  stage.updateMatrixWorld(true);
}
/** A seat at the height the hips come down to in the seated pose. */
function placeSeat(tst: LabTest = test) {
  const keep = t;
  rig.pose(tst.pose!, 1); ground();
  const hip = rig.role("thigh_l"), pelvis = rig.role("pelvis");
  if (hip && pelvis) {
    const h = hip.getWorldPosition(new THREE.Vector3()), p = pelvis.getWorldPosition(new THREE.Vector3());
    const top = Math.max(0.2, h.y - 0.1 * (height / 1.8));
    seat.scale.set(height / 1.8, top, height / 1.8);
    seat.position.set(p.x, top / 2, p.z - 0.04);
  }
  t = keep;
}

// ---------------------------------------------------------------- measuring (unchanged from Hood Hero's Lab)
function sampleNow() { stage.updateMatrixWorld(true); return samplePose(meshes, model); }
const notGarment = (m: MeshData) => m.kind !== "garment" && m.kind !== "prop";
const garment = (m: MeshData) => m.kind === "garment";
const hasGarments = () => meshes.some(garment);

function measure(tst: LabTest): TestRecord {
  const base = { id: tst.id, n: tst.n, name: tst.name, verdict: null, note: "", verdictAt: null } as const;
  let rec: TestRecord;
  const keepT = t;
  if (tst.kind === "pose") {
    const miss = missingRoles(tst);
    if (miss.length) {
      rec = { ...base, source: "procedural pose", status: "not-applicable",
        readouts: [{ key: "na", label: "Not applicable", value: `the rig has no ${miss.join(", ")} (no finger bones)`, flag: "info" }] };
    } else {
      const missed = rig.pose(tst.pose!, 1); ground();
      const s = sampleNow();
      const perVertex = new Map<MeshData, Float32Array>();
      const body = edgeStrain(meshes, s, notGarment, perVertex);
      const cloth = edgeStrain(meshes, s, garment, perVertex);
      lastStrain = perVertex;
      const probes = readProbes(buildProbesFor(tst), s, restInv);
      rec = { ...base, source: "procedural pose (suite.ts)", status: "measured", readouts: [
        ...(missed.length ? [{ key: "unposed", label: "Joints this rig lacks (left at rest)", value: missed.join(", "), flag: "watch" as const }] : []),
        ...probeReadouts(probes), ...strainReadouts("skin", "Skin", body),
        ...(hasGarments() ? strainReadouts("garments", "Garments", cloth) : []),
      ] };
    }
  } else if (tst.kind === "sequence") {
    if (!hasGarments()) {
      rec = { ...base, source: "pose sequence", status: "not-applicable",
        readouts: [{ key: "na", label: "Not applicable", value: "no separate garment meshes on this model (a bare body, or clothes baked into one mesh: judge them by eye in the other tests)", flag: "info" }] };
    } else {
      const bodies: StrainStats[] = [], cloths: StrainStats[] = [], probes: ProbeResult[][] = [];
      const per: Readout[] = [];
      const perVertex = new Map<MeshData, Float32Array>();
      for (const id of CLOTHING_SEQUENCE) {
        const sub = testById(id)!;
        rig.pose(sub.pose!, 1); ground();
        const s = sampleNow();
        const c = edgeStrain(meshes, s, garment, perVertex);
        cloths.push(c); bodies.push(edgeStrain(meshes, s, notGarment));
        probes.push(readProbes(buildProbesFor(tst), s, restInv));
        per.push({ key: `garments.${id}`, label: `Garments in ${sub.name.toLowerCase()}: extremes`, value: `${c.min.toFixed(2)}× … ${c.max.toFixed(2)}× (${c.worstMesh})`,
          raw: Math.max(c.max, 1 / Math.max(c.min, 1e-3)), flag: c.max > 2 || c.min < 0.35 ? "high" : c.max > 1.5 || c.min < 0.5 ? "watch" : "ok" });
      }
      lastStrain = perVertex;
      rec = { ...base, source: `pose sequence: ${CLOTHING_SEQUENCE.join(", ")}`, status: "measured", readouts: [
        ...strainReadouts("garments", "Garments, worst over the sequence", worstStrain(cloths)), ...per,
        ...strainReadouts("skin", "Skin, worst over the sequence", worstStrain(bodies)),
        ...probeReadouts(worstProbes(probes)),
        { key: "pokeThrough", label: "Skin through garments", value: "judge by eye (not automated)", flag: "info" },
      ] };
    }
  } else if (tst.kind === "clip") {
    const name = clipFor(tst);
    if (!name) {
      rec = { ...base, source: "MISSING CLIP", status: "missing-clip",
        readouts: [{ key: "missingClip", label: "MISSING CLIP", value: `none of: ${(tst.clips ?? []).map((c) => c.replace("game:", "the game's ")).join(", ")}`, flag: "high" }] };
    } else rec = { ...base, ...measureClip(tst, name) };
  } else {
    rec = { ...base, source: clipFor(tst) ? `${clips.get(clipFor(tst)!)!.source}, live` : "rest pose, live", status: "measured", readouts: [...staticStats(), ...runtimeReadouts] };
  }
  const prev = review.tests[tst.id];
  if (prev) Object.assign(rec, { verdict: prev.verdict, note: prev.note, verdictAt: prev.at });
  records.set(tst.id, rec);
  // Put the model back where the current test is.
  t = keepT;
  if (action) restartAction(); else { rig.reset(); applyPose(test, t); }
  return rec;
}

const probeCache = new Map<string, ReturnType<typeof buildProbes>>();
/** Probe vertices are picked once, at rest, when the character loads. */
const buildProbesFor = (tst: LabTest) => probeCache.get(tst.id) ?? [];
const deg = (r: number) => `${THREE.MathUtils.radToDeg(r).toFixed(1)}°`;
function measureClip(tst: LabTest, name: string): Omit<TestRecord, "id" | "n" | "name" | "verdict" | "note" | "verdictAt"> {
  const { clip, source } = clips.get(name)!;
  const m = new THREE.AnimationMixer(model);
  const a = m.clipAction(clip); a.play();
  stage.position.y = 0;
  const frames = Math.max(8, Math.min(40, Math.round(clip.duration * 15)));
  const bodies: StrainStats[] = [], cloths: StrainStats[] = [], probes: ProbeResult[][] = [];
  const pelvis = rig.role("pelvis"), chest = rig.role("spine3"), fl = rig.role("foot_l"), fr = rig.role("foot_r");
  const pel: THREE.Vector3[] = [], chestQ: THREE.Quaternion[] = [], feetPos: [THREE.Vector3, THREE.Vector3][] = [], support: number[] = [];
  let maxJump = 0, jumpBone = "";
  const prevQ = new Map<THREE.Bone, THREE.Quaternion>();
  const core = rig.coreBones();
  const perVertex = new Map<MeshData, Float32Array>();
  const tq = new THREE.Quaternion();
  const probeSets = buildProbesFor(tst);
  // Fine pass for pops (every 1/30 s) and the motion indicators; deformation on `frames` samples.
  const fine = Math.max(2, Math.round(clip.duration * 30));
  for (let i = 0; i <= fine; i++) {
    m.setTime((i / fine) * clip.duration * 0.9999);
    model.updateMatrixWorld(true);
    for (const b of core) {
      b.getWorldQuaternion(tq);
      const p = prevQ.get(b);
      if (p) { const ang = tq.angleTo(p); if (ang > maxJump) { maxJump = ang; jumpBone = b.name; } p.copy(tq); } else prevQ.set(b, tq.clone());
    }
    if (pelvis) pel.push(pelvis.getWorldPosition(new THREE.Vector3()));
    if (chest) chestQ.push(chest.getWorldQuaternion(new THREE.Quaternion()));
    if (fl && fr) {
      const L = fl.getWorldPosition(new THREE.Vector3()), R = fr.getWorldPosition(new THREE.Vector3());
      feetPos.push([L, R]);
      if (pelvis) support.push(Math.hypot(pel[pel.length - 1].x - (L.x + R.x) / 2, pel[pel.length - 1].z - (L.z + R.z) / 2));
    }
  }
  for (let i = 0; i < frames; i++) {
    m.setTime((i / frames) * clip.duration);
    const s = sampleNow();
    bodies.push(edgeStrain(meshes, s, notGarment));
    if (hasGarments()) cloths.push(edgeStrain(meshes, s, garment));
    probes.push(readProbes(probeSets, s, restInv));
  }
  // The worst frame's per-vertex strain, for the strain view.
  const worstI = bodies.reduce((w, s, i) => (s.max > bodies[w].max ? i : w), 0);
  m.setTime((worstI / frames) * clip.duration); edgeStrain(meshes, sampleNow(), () => true, perVertex); lastStrain = perVertex;
  a.stop(); m.uncacheRoot(model); rig.reset();

  const range = (xs: number[]) => (xs.length ? Math.max(...xs) - Math.min(...xs) : 0);
  const motion: Readout[] = [];
  motion.push({ key: "clip", label: "Clip", value: `${source} · ${clip.duration.toFixed(2)} s`, flag: "info" });
  if (name !== tst.clips?.[0] && !(tst.clips?.[0] ?? "").startsWith("game:")) {
    motion.push({ key: "substitute", label: `No "${tst.clips?.[0]}" clip`, value: `measured on ${name} (${name === "game:run" ? "the game's top gait" : "next in the test's list"})`, flag: "watch" });
  }
  if (name === "Sprint" && clips.has("game:run") && clips.get("game:run")!.clip !== clip) {
    motion.push({ key: "inGame", label: "In the city", value: "the game plays Run as its top gait; Sprint is in the file but unused", flag: "info" });
  }
  motion.push({ key: "pops", label: "Largest joint turn between frames (30 fps)", value: `${deg(maxJump)} (${jumpBone})`, raw: THREE.MathUtils.radToDeg(maxJump),
    // A sprint's legs turn ~20-35° a frame at 30 fps; more than that is a pop or a flip.
    flag: maxJump > THREE.MathUtils.degToRad(60) ? "high" : maxJump > THREE.MathUtils.degToRad(40) ? "watch" : "ok" });
  if (clip.duration < 0.1) motion.push({ key: "singleFrame", label: "Clip length", value: "a single pose: nothing moves", flag: "high" });
  if (tst.id === "idle") {
    const breath = chestQ.length ? Math.max(...chestQ.map((q) => q.angleTo(chestQ[0]))) : 0;
    motion.push({ key: "breathing", label: "Chest movement (breathing proxy)", value: deg(breath), raw: THREE.MathUtils.radToDeg(breath), flag: breath < THREE.MathUtils.degToRad(0.3) ? "watch" : "ok" });
    motion.push({ key: "weightShift", label: "Pelvis side-to-side / front-back travel", value: `${(range(pel.map((p) => p.x)) * 100).toFixed(1)} / ${(range(pel.map((p) => p.z)) * 100).toFixed(1)} cm`, flag: "info" });
    const over = support.length ? Math.max(...support) : 0;
    motion.push({ key: "balance", label: "Pelvis off the centre of the feet (max)", value: `${(over * 100).toFixed(1)} cm`, raw: over, flag: over > 0.25 * height / 1.8 ? "watch" : "info" });
    const slide = feetPos.length ? Math.max(range(feetPos.map((f) => f[0].x)) + range(feetPos.map((f) => f[0].z)), range(feetPos.map((f) => f[1].x)) + range(feetPos.map((f) => f[1].z))) : 0;
    motion.push({ key: "feetPlanted", label: "Foot travel over the idle (x + z)", value: `${(slide * 100).toFixed(1)} cm`, raw: slide, flag: slide > 0.04 ? "watch" : "ok" });
  }
  if (tst.id === "stop") {
    motion.push({ key: "pelvisTravel", label: "Pelvis forward-back excursion", value: `${(range(pel.map((p) => p.z)) * 100).toFixed(1)} cm`, flag: "info" });
    const pitch = chestQ.length ? Math.max(...chestQ.map((q) => q.angleTo(chestQ[chestQ.length - 1]))) : 0;
    motion.push({ key: "torsoComp", label: "Chest turn vs the final stance (compensation)", value: deg(pitch), raw: THREE.MathUtils.radToDeg(pitch), flag: pitch < THREE.MathUtils.degToRad(3) ? "watch" : "ok" });
    const tail = feetPos.slice(Math.floor(feetPos.length * 0.6));
    const slide = tail.length ? Math.max(range(tail.map((f) => f[0].z)), range(tail.map((f) => f[1].z))) : 0;
    motion.push({ key: "plant", label: "Foot travel in the last 40% (settling)", value: `${(slide * 100).toFixed(1)} cm`, raw: slide, flag: slide > 0.05 ? "watch" : "ok" });
  }
  return {
    source, status: "measured",
    readouts: [...motion, ...probeReadouts(worstProbes(probes)), ...strainReadouts("skin", `Skin, worst of ${frames} frames`, worstStrain(bodies)),
      ...(cloths.length ? strainReadouts("garments", `Garments, worst of ${frames} frames`, worstStrain(cloths)) : [])],
  };
}

// ---------------------------------------------------------------- stats
function staticStats(): Readout[] {
  let tris = 0, draws = 0, verts = 0, morphs = 0, skinned = 0;
  const bones = new Set<THREE.Bone>(), textures = new Set<THREE.Texture>();
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !shown(m)) return;
    const g = m.geometry;
    tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
    verts += g.attributes.position.count;
    draws += Math.max(1, Array.isArray(m.material) ? g.groups.length : 1);
    morphs = Math.max(morphs, g.morphAttributes.position?.length ?? 0);
    if ((m as THREE.SkinnedMesh).isSkinnedMesh) { skinned++; for (const b of (m as THREE.SkinnedMesh).skeleton.bones) bones.add(b); }
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) textures.add(v as THREE.Texture);
    }
  });
  let bytes = 0;
  for (const tex of textures) {
    const ct = tex as THREE.CompressedTexture;
    const mips = (ct.isCompressedTexture ? ct.mipmaps : []) as { data?: ArrayBufferView }[] | undefined;
    const fromMips = mips?.reduce((s, m) => s + (m.data?.byteLength ?? 0), 0) ?? 0;
    const img = tex.image as { width?: number; height?: number } | undefined;
    const px = (img?.width ?? 0) * (img?.height ?? 0);
    // GPU-compressed (KTX2 transcodes to ~1 byte a pixel); otherwise RGBA8; plus a third for mip levels.
    bytes += fromMips || px * (ct.isCompressedTexture ? 1 : 4) * 1.33;
  }
  const mb = bytes / 1048576;
  return [
    { key: "triangles", label: "Triangles (character)", value: Math.round(tris).toLocaleString("en-US"), raw: tris, flag: tris > 90000 ? "watch" : "ok" },
    { key: "drawCalls", label: "Draw calls (character)", value: `${draws}`, raw: draws, flag: draws > 25 ? "watch" : "ok" },
    { key: "vertices", label: "Vertices", value: verts.toLocaleString("en-US"), raw: verts, flag: "info" },
    { key: "bones", label: "Bones", value: `${bones.size} (${skinned} skinned meshes)`, raw: bones.size, flag: "info" },
    { key: "morphTargets", label: "Morph targets (most on one mesh)", value: `${morphs}`, raw: morphs, flag: "info" },
    { key: "textureMemory", label: "Texture memory (estimate)", value: `${mb.toFixed(1)} MB in ${textures.size} textures`, raw: mb, flag: mb > 64 ? "high" : mb > 32 ? "watch" : "ok" },
  ];
}

const frames = new FrameMonitor();
let runtimeRun: { until: number; times: number[] } | null = null;
function runtimeStart(seconds = 6) {
  runtimeRun = { until: performance.now() + seconds * 1000, times: [] };
  renderStatus(); buildRuntimeControls();
}
function runtimeFinish() {
  const ts = runtimeRun!.times.slice(5).sort((a, b) => a - b);
  runtimeRun = null;
  buildRuntimeControls();
  if (!ts.length) return;
  const avg = ts.reduce((s, x) => s + x, 0) / ts.length, p95 = ts[Math.floor(ts.length * 0.95)];
  const where = `${crowd.length ? `crowd of ${crowd.length + 1}` : "one character"}, ${navigator.userAgent.includes("iPhone") ? "iPhone" : "this device"}`;
  const fps = 1000 / avg;
  runtimeReadouts = [
    { key: "fps", label: `Frame rate (${where})`, value: `${fps.toFixed(0)} fps avg`, raw: fps, flag: fps < 30 ? "high" : fps < 55 ? "watch" : "ok" },
    { key: "frameP95", label: "95th percentile frame time", value: `${p95.toFixed(1)} ms`, raw: p95, flag: p95 > 33 ? "high" : p95 > 20 ? "watch" : "ok" },
    { key: "frameDevice", label: "Device", value: navigator.userAgent.replace(/^Mozilla\/5\.0 /, "").slice(0, 90), flag: "info" },
    // The studio draws more than a game scene would for one character (a shadow pass, the floor): say so.
    { key: "frameStudio", label: "Measured in", value: "the BH Lab studio (key-light shadow pass, floor, contact shadow)", flag: "info" },
  ];
  measure(SUITE.find((x) => x.id === "runtime")!);
  if (test.id === "runtime") renderReadouts();
  renderStatus(); renderPerformance();
}
function setCrowd(on: boolean) {
  for (const c of crowd) stage.remove(c.root);
  crowd = [];
  if (!on || !clipName) return;
  const clip = clips.get(clipName)!.clip;
  for (let i = 0; i < 7; i++) {
    const root = SkeletonUtils.clone(model);
    const a = (i / 7) * Math.PI * 2;
    root.position.set(Math.sin(a) * 1.6, 0, Math.cos(a) * 1.6 - 1.2);
    root.scale.copy(model.scale);
    const mx = new THREE.AnimationMixer(root);
    mx.clipAction(clip).play(); mx.setTime(i * 0.13);
    stage.add(root);
    crowd.push({ root, mixer: mx });
  }
}

// ---------------------------------------------------------------- inspection views
type ViewMode = "shaded" | "wire" | "bones" | "weights" | "influences" | "strain";
const VIEWS: [ViewMode, string][] = [["shaded", "Shaded"], ["wire", "Wireframe"], ["bones", "Bones"], ["weights", "Weights"], ["influences", "Influences"], ["strain", "Strain"]];
let viewMode: ViewMode = "shaded";
let heatBone = "";
const heatMat = new THREE.MeshBasicMaterial({ vertexColors: true });
const original = new Map<THREE.Mesh, { material: THREE.Material | THREE.Material[]; color?: THREE.BufferAttribute | THREE.InterleavedBufferAttribute }>();
let skelHelper: THREE.SkeletonHelper | null = null;
const ramp = (x: number, out: THREE.Color) => {
  // 0 deep blue → cyan → green → yellow → red at 1.
  const stops = [[0.1, 0.12, 0.45], [0.0, 0.65, 0.9], [0.2, 0.8, 0.3], [0.98, 0.86, 0.2], [0.95, 0.2, 0.15]];
  const f = THREE.MathUtils.clamp(x, 0, 1) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(f)), k = f - i;
  return out.setRGB(...(stops[i].map((s, j) => s + (stops[i + 1][j] - s) * k) as [number, number, number]));
};
const LEGEND: Record<ViewMode, string> = {
  shaded: "As shipped: the project's own materials, under neutral studio light.",
  wire: "Wireframe over the shipped materials.",
  bones: "The skeleton drawn over the model.",
  weights: "Weight of the chosen bone on each vertex: blue 0 → red 1.",
  influences: "Bones per vertex: blue 1, green 2, yellow 3, red 4; magenta = unweighted or stray.",
  strain: "Edge stretch at the last measurement (worst frame for clips): blue none → red 50% or more.",
};
function applyView() {
  if (!ready) return;
  for (const [m, o] of original) {
    m.material = o.material;
    if (o.color) m.geometry.setAttribute("color", o.color); else m.geometry.deleteAttribute("color");
  }
  original.clear();
  model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) for (const mat of [m.material].flat()) (mat as THREE.MeshStandardMaterial).wireframe = false; });
  if (skelHelper) { scene.remove(skelHelper); skelHelper.dispose(); skelHelper = null; }
  bonePick.hidden = viewMode !== "weights";
  legend.textContent = LEGEND[viewMode];
  legendRamp.hidden = !["weights", "strain", "influences"].includes(viewMode);
  for (const b of viewBtns.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed", String(b.dataset.view === viewMode));
  if (viewMode === "shaded") return;
  if (viewMode === "wire") {
    model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) for (const mat of [m.material].flat()) (mat as THREE.MeshStandardMaterial).wireframe = true; });
    return;
  }
  if (viewMode === "bones") {
    skelHelper = new THREE.SkeletonHelper(model);
    (skelHelper.material as THREE.LineBasicMaterial).depthTest = false;
    skelHelper.renderOrder = 999;
    scene.add(skelHelper);
    return;
  }
  const c = new THREE.Color();
  for (const md of meshes) {
    const g = md.mesh.geometry;
    original.set(md.mesh, { material: md.mesh.material, color: g.attributes.color });
    const col = new Float32Array(md.count * 3);
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const bi = viewMode === "weights" ? md.mesh.skeleton.bones.findIndex((b) => b.name === heatBone) : -1;
    const stray = strayVerts.get(md), strain = lastStrain.get(md);
    for (let i = 0; i < md.count; i++) {
      if (viewMode === "weights") {
        let w = 0;
        for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === bi) w += sw.getComponent(i, k);
        ramp(w, c);
      } else if (viewMode === "influences") {
        if (stray?.has(i)) c.setRGB(1, 0, 1);
        else ramp([0, 0, 0.45, 0.72, 1][md.influences[i]] ?? 1, c);
      } else ramp(strain ? strain[i] / Math.log(1.5) : 0, c);
      c.toArray(col, i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    md.mesh.material = heatMat;
  }
}
function setView(v: ViewMode) {
  viewMode = v;
  if (v === "weights" && !heatBone) pickBone(test.cameras[0]?.role);
  applyView();
}
function buildBoneList() {
  boneSel.replaceChildren(...[...rig.bones.keys()].map((n) => new Option(n, n)));
}
function pickBone(role: string | undefined) {
  const b = role ? rig.role(role) : null;
  if (b) { heatBone = b.name; boneSel.value = b.name; }
}

// ---------------------------------------------------------------- camera
let follow: { role: string; offset: THREE.Vector3 } | null = null;
let camIndex = 0;
function setCamera(i: number) {
  camIndex = i;
  const preset = test.cameras[i];
  for (const [k, b] of [...camBox.querySelectorAll<HTMLButtonElement>("button")].entries()) b.setAttribute("aria-pressed", String(k === i));
  if (!preset || !rig) { follow = null; renderCamBtn(); return; }
  const k = height / 1.8;
  const dir = new THREE.Vector3(...preset.dir).normalize();
  follow = { role: preset.role, offset: dir.multiplyScalar(preset.dist * k) };
  updateFollow(true);
  renderCamBtn();
}
function updateFollow(jump = false) {
  if (!follow) return;
  const b = rig.role(follow.role) ?? rig.role("pelvis");
  const target = b ? b.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 0.95, 0);
  if (jump) { controls.target.copy(target); camera.position.copy(target).add(follow.offset); }
  else { const d = target.clone().sub(controls.target); controls.target.add(d); camera.position.add(d); }
}
function freeOrbit() {
  follow = null;
  for (const b of camBox.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed", String(b.dataset.free === "1"));
  renderCamBtn();
}
controls.addEventListener("start", freeOrbit); // touching the view hands the camera to the reviewer
/** Whole-figure framing from a studio direction. */
function frame(preset: ViewPreset = "three-quarter") {
  freeOrbit();
  fitInsets();
  studio.view(preset, new THREE.Vector3(0, height * 0.5, 0), studio.fitDistance(height));
}

// ---------------------------------------------------------------- UI: rail (subjects)
function verdictSummary(projectId: string, s: CharacterSubject) {
  const r = loadReview(projectId, s.id, s.legacyReviewKey);
  const v = Object.values(r.tests);
  return { done: v.length, failed: v.filter((x) => x.verdict === "FAIL").length };
}
const subjectCard = el("section", { class: "bh-section", "aria-label": "Subject" });
function buildRail(projects: ProjectEntry[]) {
  const body = shell.railBody;
  const projSel = el("select", { class: "bh-select", "aria-label": "Project" }) as HTMLSelectElement;
  for (const p of projects) projSel.append(new Option(p.name, p.id, false, p.id === project.id));
  if (project.id === "adhoc" || !projects.some((p) => p.id === project.id)) projSel.append(new Option(`${project.name} (ad hoc)`, project.id, true, true));
  projSel.addEventListener("change", () => { const q = new URLSearchParams(); q.set("p", projSel.value); location.search = q.toString(); });
  const src = provider.manifest.source;
  const projSection = el("section", { class: "bh-section" },
    el("label", { class: "bh-field" }, el("span", {}, "Project"), projSel),
    el("p", { class: "bh-prose bh-mono", title: provider.url }, `${provider.manifest.subjects.length} subjects${src?.commit ? ` · ${src.repository ?? ""}@${src.commit.slice(0, 7)}` : ""}`));
  const list = el("nav", { class: "bh-list", "aria-label": "Subjects" });
  for (const g of provider.manifest.groups) {
    const members = provider.manifest.subjects.filter((s) => s.group === g.id);
    if (!members.length) continue;
    list.append(el("h4", {}, g.label));
    for (const s of members) {
      const q = new URLSearchParams(); q.set("p", project.id); q.set("c", s.id); q.set("t", test.id);
      if (params.get("manifest")) q.set("manifest", params.get("manifest")!);
      const sum = verdictSummary(project.id, s);
      const meta = el("span", { class: "meta" }, sum.done ? `${sum.done}/${SUITE.length}${sum.failed ? ` · ${sum.failed} fail` : ""}` : "");
      // A new subject means a fresh page: the old one's GPU memory goes with it (iPhone Safari is tight).
      const a = el("a", { href: `?${q}`, "data-subject": s.id }, el("span", {}, s.label), meta);
      if (s.id === entry.id) a.setAttribute("aria-current", "true");
      list.append(a);
    }
  }
  body.replaceChildren(projSection, subjectCard, list);
}
function renderSubjectCard() {
  const kv = el("dl", { class: "bh-kv" });
  const row = (k: string, v: string) => kv.append(el("dt", {}, k), el("dd", {}, v));
  row("Used in", entry.usedIn);
  row("Rig", `${rig.kind} · ${rig.bones.size} bones`);
  row("Height", `${height.toFixed(3)} m`);
  row("Meshes", `${meshes.length} skinned${hasGarments() ? ` · ${meshes.filter(garment).length} garments` : ""}`);
  row("Clips", `${clips.size}`);
  subjectCard.replaceChildren(el("h3", {}, entry.label), kv);
  if (entry.note) subjectCard.append(el("p", { class: "bh-note" }, entry.note));
  for (const w of buildWarnings) subjectCard.append(el("p", { class: "bh-note" }, w));
}

// ---------------------------------------------------------------- UI: HUD and dock
const hudLine = el("span");
const hudName = el("b");
shell.hudTitle.append(hudName, hudLine);
const tools = el("div", { class: "bh-toolgroup", role: "group", "aria-label": "Viewport" });
const toolBtn = (name: string, label: string, run: () => void, pressed?: () => boolean) => {
  const b = el("button", { type: "button", "aria-label": label, title: label }, icon(name));
  b.addEventListener("click", () => { run(); if (pressed) b.setAttribute("aria-pressed", String(pressed())); });
  if (pressed) b.setAttribute("aria-pressed", String(pressed()));
  tools.append(b);
  return b;
};
toolBtn("frame", "Frame subject (F)", () => frame());
const gridBtn = toolBtn("grid", "Measurement grid (G)", () => studio.setGrid(!studio.grid), () => studio.grid);
const rulerBtn = toolBtn("ruler", "Height ruler (R)", () => studio.setRuler(!studio.rulerOn), () => studio.rulerOn);
const inspBtn = toolBtn("inspector", "Inspector (I)", () => shell.setInspector(shell.workspace.dataset.inspector !== "open"), () => shell.workspace.dataset.inspector === "open");
inspBtn.classList.add("bh-not-wide");
shell.hudTools.append(tools);
const rulerLabel = el("div", { class: "bh-ruler-label", "aria-hidden": "true" });
shell.stage.append(rulerLabel);

const strip = el("div", { class: "bh-strip", id: "tests", role: "group", "aria-label": "Tests" });
const testButtons = () => [...strip.querySelectorAll<HTMLButtonElement>("button")];
const playBtn = el("button", { type: "button", class: "bh-btn icon", id: "playBtn", "aria-label": "Pause (Space)" }, icon("pause"));
const scrub = el("input", { type: "range", id: "scrub", class: "bh-range", min: "0", max: "1000", value: "0", step: "1", "aria-label": "Scrub" }) as HTMLInputElement;
const speedSeg = el("div", { class: "bh-seg", role: "group", "aria-label": "Playback speed" });
for (const s of SPEEDS) {
  const b = el("button", { type: "button", "data-speed": String(s), "aria-pressed": String(s === 1) }, s === 1 ? "1×" : s === 0.5 ? "½×" : s === 0.25 ? "¼×" : "0.1×");
  b.addEventListener("click", () => setSpeed(s));
  speedSeg.append(b);
}
const timeEl = el("span", { class: "bh-time" });
// Small screens: speed and camera are single buttons that cycle, so the dock stays two rows high.
const speedBtn = el("button", { type: "button", class: "bh-btn bh-only-small", id: "speedBtn", "aria-label": "Playback speed" }, "1×");
speedBtn.addEventListener("click", () => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]));
const camBtn = el("button", { type: "button", class: "bh-btn bh-only-small", id: "camBtn", "aria-label": "Camera preset" }, icon("camera"), el("span"));
camBtn.addEventListener("click", () => {
  const n = test.cameras.length;
  const next = follow ? camIndex + 1 : 0;
  if (next >= n) freeOrbit(); else setCamera(next);
  renderCamBtn();
});
function renderCamBtn() { camBtn.querySelector("span")!.textContent = follow ? test.cameras[camIndex]?.label ?? "Free" : "Free orbit"; }
speedSeg.classList.add("bh-not-small");
const transport = el("div", { class: "bh-transport" }, playBtn, scrub, timeEl, speedSeg, speedBtn, camBtn);
const camBox = el("div", { class: "bh-strip bh-cams bh-not-small", id: "cams", role: "group", "aria-label": "Camera" });
const runtimeBox = el("div", { class: "bh-chips bh-runtime", id: "extra", role: "group", "aria-label": "Runtime test" });
shell.dock.append(strip, transport, camBox);
// The picture centres between the HUD title and the dock.
const fitInsets = () => {
  const stageBox = shell.stage.getBoundingClientRect();
  const dockBox = shell.dock.getBoundingClientRect();
  const hudBox = shell.hudTitle.parentElement!.getBoundingClientRect();
  const small = stageBox.width < 900;
  studio.setInsets(small ? Math.max(0, hudBox.bottom - stageBox.top) : 0, Math.max(0, stageBox.bottom - dockBox.top));
};
new ResizeObserver(fitInsets).observe(shell.dock);
new ResizeObserver(fitInsets).observe(shell.stage);

function buildTests() {
  strip.replaceChildren(...SUITE.map((x) => {
    const b = el("button", { type: "button", "data-test": x.id, "aria-label": `${x.n}. ${x.name}`, "aria-pressed": String(x.id === test.id) },
      el("span", { class: "n" }, String(x.n).padStart(2, "0")), x.short);
    b.addEventListener("click", () => selectTest(x));
    const v = review.tests[x.id]?.verdict;
    if (v) b.append(el("span", { class: `bh-dot ${v === "N/A" ? "NA" : v}` }));
    return b;
  }));
}
function buildCams() {
  const btns = test.cameras.map((c, i) => {
    const b = el("button", { type: "button" }, c.label);
    b.addEventListener("click", () => setCamera(i));
    return b;
  });
  const free = el("button", { type: "button", "data-free": "1" }, "Free orbit");
  free.addEventListener("click", freeOrbit);
  camBox.replaceChildren(...btns, free);
}
function buildRuntimeControls() {
  runtimeBox.replaceChildren();
  const run = el("button", { type: "button", class: "bh-btn primary" }, runtimeRun ? "Measuring…" : "Measure 6 s") as HTMLButtonElement;
  run.disabled = !!runtimeRun || !ready;
  run.addEventListener("click", () => { if (test.id !== "runtime") selectTest(testById("runtime")!); runtimeStart(6); });
  const cr = el("button", { type: "button", class: "bh-btn", "aria-pressed": String(crowd.length > 0) }, "Crowd ×8") as HTMLButtonElement;
  cr.disabled = test.id !== "runtime";
  cr.title = test.id === "runtime" ? "Seven more copies, playing the same clip" : "Select test 11 (Runtime) first";
  cr.addEventListener("click", () => { setCrowd(crowd.length === 0); cr.setAttribute("aria-pressed", String(crowd.length > 0)); });
  runtimeBox.append(run, cr);
}
function renderStatus() {
  if (!ready) return;
  const rec = records.get(test.id);
  hudName.textContent = entry.label;
  hudLine.replaceChildren(`${String(test.n).padStart(2, "0")} · ${test.name} · `);
  if (rec?.status === "missing-clip") hudLine.append(el("span", { class: "bh-tag high" }, "Missing clip"));
  else if (rec?.status === "not-applicable") hudLine.append("not applicable on this rig");
  else hudLine.append(rec?.source ?? "");
  if (runtimeRun) hudLine.append(" · measuring frame rate…");
  hudLine.id = "status";
}
function setPlaying(on: boolean) {
  playing = on;
  playBtn.replaceChildren(icon(on ? "pause" : "play"));
  playBtn.setAttribute("aria-label", on ? "Pause (Space)" : "Play (Space)");
}
function setSpeed(s: number) {
  speed = s;
  speedBtn.textContent = s === 1 ? "1×" : s === 0.5 ? "½×" : s === 0.25 ? "¼×" : "0.1×";
  for (const b of speedSeg.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed", String(+b.dataset.speed! === s));
}
playBtn.addEventListener("click", () => setPlaying(!playing));
scrub.addEventListener("input", () => { setPlaying(false); t = (+scrub.value / 1000) * length(); });

// ---------------------------------------------------------------- UI: inspector panes
// Inspect.
const viewBtns = el("div", { class: "bh-chips", id: "views", role: "group", "aria-label": "View mode" });
for (const [id, label] of VIEWS) {
  const b = el("button", { type: "button", class: "bh-btn", "data-view": id, "aria-pressed": String(id === viewMode) }, label);
  b.addEventListener("click", () => setView(id));
  viewBtns.append(b);
}
const boneSel = el("select", { class: "bh-select", id: "bone", "aria-label": "Bone for the weight heatmap" }) as HTMLSelectElement;
boneSel.addEventListener("change", () => { heatBone = boneSel.value; applyView(); });
const bonePick = el("label", { class: "bh-field bonepick" }, el("span", {}, "Bone"), boneSel);
bonePick.hidden = true;
const legend = el("p", { class: "bh-prose", id: "legend" });
const legendRamp = el("div", { class: "bh-legend" }, el("span", { class: "bh-mono" }, "0"), el("div", { class: "bh-ramp" }), el("span", { class: "bh-mono" }, "1"));
const presetSeg = el("div", { class: "bh-seg", role: "group", "aria-label": "Studio views" });
for (const [p, label] of [["front", "Front"], ["three-quarter", "¾"], ["side", "Side"], ["back", "Back"]] as [ViewPreset, string][]) {
  const b = el("button", { type: "button" }, label);
  b.addEventListener("click", () => frame(p));
  presetSeg.append(b);
}
const shortcuts = el("dl", { class: "bh-kv bh-shortcuts" });
for (const [k, v] of [["Space", "Play / pause"], ["← →", "Previous / next test"], ["F", "Frame subject"], ["1–4", "Front, ¾, side, back"], ["V", "Next view mode"], ["G / R", "Grid / ruler"], ["I", "Inspector"], ["[ ]", "Slower / faster"]]) shortcuts.append(el("dt", {}, el("kbd", {}, k)), el("dd", {}, v));
P.inspect.append(
  el("section", { class: "bh-section" }, el("h3", {}, "View"), viewBtns, bonePick, legend, legendRamp),
  el("section", { class: "bh-section" }, el("h3", {}, "Camera"), el("p", { class: "bh-prose" }, "Test presets follow the joint under test. Touch or drag the view to take the camera."), presetSeg),
  el("section", { class: "bh-section bh-only-fine" }, el("h3", {}, "Keyboard"), shortcuts),
);
// Diagnostics.
const checks = el("p", { class: "bh-prose", id: "checks" });
const readoutBox = el("div", { class: "bh-readouts", id: "readouts" });
const weightBox = el("div", { class: "bh-readouts" });
const measureBtn = el("button", { type: "button", class: "bh-btn wide", id: "measureBtn" }, "Measure again");
measureBtn.addEventListener("click", () => { records.delete(test.id); measure(test); renderReadouts(); renderStatus(); applyView(); });
const diagTitle = el("h3");
P.diagnostics.append(
  el("section", { class: "bh-section" }, diagTitle, checks,
    el("p", { class: "bh-prose bh-muted" }, "Indicators, not verdicts: green, amber and red say where to look. The verdict is the reviewer's."),
    readoutBox, measureBtn),
  el("section", { class: "bh-section" }, el("h3", {}, "Skin weights · whole character"), weightBox),
);
// Validation.
const verdictBox = el("div", { class: "bh-verdicts", role: "group", "aria-label": "Verdict" });
for (const v of ["PASS", "FAIL", "N/A"] as Verdict[]) {
  const b = el("button", { type: "button", class: "bh-btn", "data-verdict": v, "aria-pressed": "false" }, v);
  b.addEventListener("click", () => setVerdict(v));
  verdictBox.append(b);
}
const noteEl = el("textarea", { class: "bh-textarea", id: "note", rows: "2", placeholder: "What you saw, and where", "aria-label": "Note" }) as HTMLTextAreaElement;
const reviewerEl = el("input", { class: "bh-input", id: "reviewer", placeholder: "Reviewer", "aria-label": "Reviewer", autocomplete: "name" }) as HTMLInputElement;
const gateBar = el("div", { class: "bh-gate", "aria-hidden": "true" });
const gateText = el("p", { class: "bh-prose", id: "gate" });
const exportBtn = el("button", { type: "button", class: "bh-btn primary", id: "exportBtn" }, icon("download"), "Export report");
const copyBtn = el("button", { type: "button", class: "bh-btn", id: "copyBtn" }, icon("copy"), "Copy");
const valTitle = el("h3");
P.validation.append(
  el("section", { class: "bh-section" }, valTitle, verdictBox, el("label", { class: "bh-field" }, el("span", {}, "Note"), noteEl),
    el("label", { class: "bh-field" }, el("span", {}, "Reviewer"), reviewerEl)),
  el("section", { class: "bh-section" }, el("h3", {}, "Production gate"), gateBar, gateText, el("div", { class: "bh-row" }, exportBtn, copyBtn),
    el("p", { class: "bh-prose bh-muted" }, "The exported report is the gate record: commit it with the subject's change. The Lab measures; it never approves.")),
);
// Performance.
const liveFigures = el("div", { class: "bh-figures", id: "stats" });
const charReadouts = el("div", { class: "bh-readouts" });
const runReadouts = el("div", { class: "bh-readouts" });
P.performance.append(
  el("section", { class: "bh-section" }, el("h3", {}, "Live"), liveFigures),
  el("section", { class: "bh-section" }, el("h3", {}, "Runtime test · 11"), el("p", { class: "bh-prose" }, "Frame rate is only meaningful on the target device: run this on the iPhone, alone and in a crowd of eight."), runtimeBox, runReadouts),
  el("section", { class: "bh-section" }, el("h3", {}, "Character cost"), charReadouts),
);

const readoutRow = (r: Readout) => el("div", { class: `bh-readout ${r.flag}` }, el("span", {}, r.label), el("span", { class: "v" }, r.value));
function renderReadouts() {
  const rec = records.get(test.id);
  diagTitle.textContent = `${String(test.n).padStart(2, "0")} · ${test.name}`;
  checks.textContent = test.checks;
  readoutBox.replaceChildren(...(rec?.readouts ?? []).map(readoutRow));
  weightBox.replaceChildren(...weightReadouts.map(readoutRow));
}
function renderPerformance() {
  if (!ready) return;
  charReadouts.replaceChildren(...staticStats().map(readoutRow));
  runReadouts.replaceChildren(...runtimeReadouts.map(readoutRow));
}
function renderVerdict() {
  const v = review.tests[test.id];
  valTitle.textContent = `${String(test.n).padStart(2, "0")} · ${test.name}`;
  for (const b of verdictBox.querySelectorAll<HTMLButtonElement>("[data-verdict]")) b.setAttribute("aria-pressed", String(v?.verdict === b.dataset.verdict));
  noteEl.value = v?.note ?? "";
  reviewerEl.value = review.reviewer;
  gateBar.replaceChildren(...SUITE.map((x) => { const vv = review.tests[x.id]?.verdict; return el("i", { class: vv ? (vv === "N/A" ? "NA" : vv) : "", title: `${x.n}. ${x.name}: ${vv ?? "not reviewed"}` }); }));
  const done = SUITE.filter((x) => review.tests[x.id]).length, failed = SUITE.filter((x) => review.tests[x.id]?.verdict === "FAIL").length;
  gateText.textContent = `${done} of ${SUITE.length} tests reviewed${failed ? `, ${failed} failed` : ""}. ${done === SUITE.length && !failed
    ? "Ready for the owner's review." : "A character enters production only after the owner reviews its report."}`;
}
function setVerdict(v: Verdict) {
  review.tests[test.id] = { verdict: v, note: noteEl.value.trim(), at: new Date().toISOString() };
  saveReview(project.id, entry.id, review);
  const rec = records.get(test.id);
  if (rec) Object.assign(rec, { verdict: v, note: review.tests[test.id].note, verdictAt: review.tests[test.id].at });
  buildTests(); renderVerdict();
  const meta = shell.railBody.querySelector(`[data-subject="${CSS.escape(entry.id)}"] .meta`);
  if (meta) { const s = verdictSummary(project.id, entry); meta.textContent = `${s.done}/${SUITE.length}${s.failed ? ` · ${s.failed} fail` : ""}`; }
}
noteEl.addEventListener("change", () => {
  const v = review.tests[test.id];
  if (v) { v.note = noteEl.value.trim(); saveReview(project.id, entry.id, review); const rec = records.get(test.id); if (rec) rec.note = v.note; }
});
reviewerEl.addEventListener("change", () => { review.reviewer = reviewerEl.value.trim(); saveReview(project.id, entry.id, review); });

async function buildReport(): Promise<LabReport> {
  for (const x of SUITE) if (!records.has(x.id)) measure(x);
  const build = await fetch(`${BASE}build-info.json`).then((r) => (r.ok ? r.json() : null)).then((j) => j?.commit ?? "dev").catch(() => "dev");
  const gl = renderer.getContext();
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  const tests = SUITE.map((x) => records.get(x.id)!);
  return {
    format: REPORT_FORMAT, version: REPORT_VERSION, generatedAt: new Date().toISOString(), build,
    lab: "character",
    project: { id: project.id, name: provider.manifest.project.name, manifest: provider.url, sourceCommit: provider.manifest.source?.commit },
    device: { userAgent: navigator.userAgent, pixelRatio: devicePixelRatio, screen: `${screen.width}x${screen.height}`,
      gpu: dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : "unknown" },
    character: { id: entry.id, label: entry.label, group: entry.group, usedIn: entry.usedIn, model: entry.model, rig: rig.kind,
      bones: rig.bones.size, heightM: height, clips: [...clips.keys()], note: entry.note },
    reviewer: review.reviewer, gate: gateOf(tests), weights: weightReadouts, runtime: staticStats().concat(runtimeReadouts), tests,
  };
}
exportBtn.addEventListener("click", async () => {
  const r = await buildReport();
  download(`bh-lab-character-${project.id}-${entry.id}-${r.generatedAt.slice(0, 10)}.json`, JSON.stringify(r, null, 2));
});
copyBtn.addEventListener("click", async () => {
  const r = await buildReport();
  try { await navigator.clipboard.writeText(JSON.stringify(r, null, 2)); gateText.textContent = "Report copied."; }
  catch { gateText.textContent = "Copy isn't allowed here: use Export."; }
});

// ---------------------------------------------------------------- keyboard (desktop)
addEventListener("keydown", (e) => {
  if (!ready || e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = (e.target as HTMLElement).tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  const i = SUITE.indexOf(test);
  const k = e.key.toLowerCase();
  if (k === " ") { e.preventDefault(); setPlaying(!playing); }
  else if (k === "arrowright") selectTest(SUITE[(i + 1) % SUITE.length]);
  else if (k === "arrowleft") selectTest(SUITE[(i - 1 + SUITE.length) % SUITE.length]);
  else if (k === "f") frame();
  else if (k === "1") frame("front"); else if (k === "2") frame("three-quarter"); else if (k === "3") frame("side"); else if (k === "4") frame("back");
  else if (k === "v") setView(VIEWS[(VIEWS.findIndex(([v]) => v === viewMode) + 1) % VIEWS.length][0]);
  else if (k === "g") gridBtn.click(); else if (k === "r") rulerBtn.click(); else if (k === "i") inspBtn.click();
  else if (k === "[") setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(speed) + 1)]);
  else if (k === "]") setSpeed(SPEEDS[Math.max(0, SPEEDS.indexOf(speed) - 1)]);
  else return;
});

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
let statT = 0;
renderer.setAnimationLoop(() => {
  const frameMs = frames.tick();
  if (runtimeRun) { runtimeRun.times.push(frameMs); if (performance.now() > runtimeRun.until) runtimeFinish(); }
  const dt = Math.min(0.05, clock.getDelta());
  if (ready) {
    const L = length();
    if (playing) t = (t + dt * speed) % L;
    if (action && mixer) mixer.setTime(t);
    else applyPose(test, t);
    for (const c of crowd) c.mixer.update(dt * speed);
    if (document.activeElement !== scrub) scrub.value = String(Math.round((t / L) * 1000));
    timeEl.textContent = `${t.toFixed(2)} / ${L.toFixed(2)} s`;
    updateFollow();
  }
  studio.render();
  if (studio.rulerOn && ready) {
    const s = studio.toScreen(studio.rulerTop);
    rulerLabel.hidden = !s.visible;
    rulerLabel.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
    rulerLabel.textContent = `${height.toFixed(3)} m`;
  } else rulerLabel.hidden = true;
  if ((statT += dt) > 0.5 && ready && !P.performance.hidden) {
    statT = 0;
    const fig = (label: string, value: string, flag = "") => el("div", { class: `bh-figure ${flag}` }, el("b", {}, value), el("span", {}, label));
    const fps = frames.fps;
    liveFigures.replaceChildren(
      fig("fps", fps.toFixed(0), fps < 30 ? "high" : fps < 55 ? "watch" : ""),
      fig("frame ms", frames.avg.toFixed(1)),
      fig("p95 ms", frames.p95.toFixed(1)),
      fig("draws", String(renderer.info.render.calls)),
      fig("triangles", renderer.info.render.triangles.toLocaleString("en-US")),
      fig("pixel ratio", `${renderer.getPixelRatio()}×`),
    );
  }
});

// ---------------------------------------------------------------- start
resolveProvider()
  .then(load)
  .then(() => {
    shell.state.hide();
    buildTests();
    selectTest(test);
    // Opened fresh, the subject is framed whole; opened on a test (?t=), that test's preset camera leads.
    if (params.has("t")) setCamera(0); else frame();
    renderPerformance();
    buildRuntimeControls();
  })
  .catch((e) => {
    console.error(e);
    const what = e instanceof ManifestError ? "The subject manifest couldn't be used" : `Couldn't load ${entry?.label ?? "the subject"}`;
    shell.state.error(what, String(e?.message ?? e), { label: "Try again", run: () => location.reload() });
  });

/** Automation hooks for the baseline run and the e2e tests (scripts/character-baseline.mjs). Same API as Hood Hero's Lab. */
(window as unknown as { __lab: unknown }).__lab = {
  ready: () => ready,
  characters: () => provider?.manifest.subjects.map((c) => ({ id: c.id, label: c.label, group: c.group })) ?? [],
  info: () => ({ id: entry.id, project: project.id, rig: rig?.kind, bones: rig?.bones.size, clips: [...clips.keys()], meshes: meshes.map((m) => `${m.name}:${m.kind}`),
    nativeHeight: model ? entry.heightM / model.scale.y : null, warnings: buildWarnings }),
  select: (id: string) => { const x = testById(id); if (x) selectTest(x); return test.id; },
  measure: (id: string) => { records.delete(id); return measure(testById(id)!); },
  setTime: (sec: number) => { setPlaying(false); t = sec; },
  peak: () => POSE_PEAK,
  view: (v: ViewMode) => setView(v),
  camera: (i: number) => setCamera(i),
  runtime: (seconds: number) => new Promise<Readout[]>((res) => { runtimeStart(seconds); const iv = setInterval(() => { if (!runtimeRun) { clearInterval(iv); res(runtimeReadouts); } }, 100); }),
  report: () => buildReport(),
  camIndex: () => camIndex,
  reviewKey: () => reviewKey(project.id, entry.id),
  /** The loaded objects, for investigating a readout from the console. */
  internals: () => ({ THREE, model, meshes, clips, rig, stage, camera, controls, studio }),
  /**
   * Measurement self-check: at rest every edge must measure 1.000× and every probe 0%, or the readouts
   * are wrong for this model. Returns the rest extremes.
   */
  selfCheck: () => {
    rig.reset(); stage.position.y = 0;
    const s = sampleNow(), st = edgeStrain(meshes, s, () => true);
    const probes = SUITE.flatMap((x) => readProbes(buildProbesFor(x), s, restInv)).filter((p) => !p.missing);
    const out = { min: st.min, max: st.max, probeWorst: Math.max(0, ...probes.map((p) => Math.abs(p.volume))) };
    if (action) restartAction(); else applyPose(test, t);
    return out;
  },
};
