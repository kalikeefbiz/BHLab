// bh-asset audit: every check of the battery on a (calibrated) asset. Values are measured on the asset's own
// geometry and clips; limits and their sources come from the battery file.
import * as THREE from "three";
import { captureRest, figureMeshes, sampleClip, vertexWorld, worldOf, type BuiltAsset, type MeshInfo } from "./asset.ts";
import type { Inspection } from "./inspect.ts";
import { Results, type Battery } from "./battery.ts";
import type { HoldResult, Sidecar } from "./calibrate.ts";

const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
const FPS = 60;
const deg = THREE.MathUtils.radToDeg;
const lim = (r: Results, code: string) => r.def(code).limit as Record<string, number>;

function countBy(xs: string[]) {
  const m = new Map<string, number>();
  for (const x of xs) m.set(x || "(no role)", (m.get(x || "(no role)") ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ×${n}`);
}

// ---------------------------------------------------------------- rig

function rigChecks(a: BuiltAsset, r: Results) {
  const m = a.mapping;
  r.add("RIG_REQUIRED_ROLES", { value: m.missingRequired.length, pass: m.missingRequired.length === 0, region: m.missingRequired,
    note: `${m.class} via ${m.familyLabel ?? "no known rig family"}${m.missingRequired.length ? `; missing: ${m.missingRequired.join(", ")}` : ""}` });
  r.add("RIG_HIERARCHY", { value: m.hierarchyViolations.length, pass: m.hierarchyViolations.length === 0, region: m.hierarchyViolations });
  // Rest pose, measured on the calibrated asset at rest.
  const P = (role: string) => { const o = a.roleObj(role); return o ? worldOf(o, new THREE.Vector3()) : null; };
  const L = a.spec.restPose.limits;
  const vals: Record<string, number | null> = {};
  const bad: string[] = [];
  for (const s of ["l", "r"]) {
    const hip = P(`thigh.${s}`), ankle = P(`foot.${s}`), sh = P(`upperArm.${s}`), el = P(`forearm.${s}`);
    if (hip && ankle) { const d = deg(ankle.clone().sub(hip).normalize().angleTo(DOWN)); vals[`leg.${s}`] = d; if (d > L.legFromVerticalDegMax.value!) bad.push(`leg.${s} ${d.toFixed(1)}°`); }
    if (sh && el) { const d = deg(el.clone().sub(sh).normalize().angleTo(DOWN)); vals[`upperArm.${s}`] = d; if (d < L.upperArmAbductionDeg.min! || d > L.upperArmAbductionDeg.max!) bad.push(`upperArm.${s} ${d.toFixed(1)}°`); }
  }
  const pel = P("pelvis"), neck = P("neck");
  if (pel && neck) { const d = deg(neck.clone().sub(pel).normalize().angleTo(UP)); vals.spine = d; if (d > L.spineFromVerticalDegMax.value!) bad.push(`spine ${d.toFixed(1)}°`); }
  const measured = Object.keys(vals).length;
  r.add("RIG_REST_POSE", { value: measured ? Object.entries(vals).map(([k, v]) => `${k} ${v!.toFixed(1)}°`).join(", ") : null,
    pass: measured ? bad.length === 0 : null, region: bad,
    limit: { legFromVerticalDegMax: L.legFromVerticalDegMax.value, upperArmAbductionDeg: [L.upperArmAbductionDeg.min, L.upperArmAbductionDeg.max], spineFromVerticalDegMax: L.spineFromVerticalDegMax.value } });
}

// ---------------------------------------------------------------- skin

function skinChecks(a: BuiltAsset, r: Results) {
  const json = a.file.glb.json;
  let maxInf = 0, unweighted = 0, badSum = 0, total = 0;
  const extraSets: string[] = [];
  for (const mesh of json.meshes ?? []) for (const p of mesh.primitives) if (p.attributes.JOINTS_1 !== undefined) extraSets.push(mesh.name ?? "mesh");
  const unweightedEv: Record<string, number[]> = {}, unweightedRoles: string[] = [];
  const tol = lim(r, "SKIN_WEIGHT_SUM").tolerance;
  for (const m of a.meshes.filter((x) => x.skinned && x.drawn)) {
    const g = m.mesh.geometry, raw = g.userData.rawSkinWeight as Float32Array | undefined, sw = g.attributes.skinWeight;
    for (let i = 0; i < m.vertexCount; i++) {
      total++;
      let n = 0, sum = 0;
      for (let k = 0; k < 4; k++) { const w = raw ? raw[i * 4 + k] : sw.getComponent(i, k); if (w > 0.001) n++; sum += w; }
      if (n > maxInf) maxInf = n;
      if (sum < 0.5) { unweighted++; (unweightedEv[m.name] ??= []).push(i); unweightedRoles.push(m.vertexRole[i]); }
      else if (Math.abs(sum - 1) > tol) badSum++;
    }
  }
  const value = extraSets.length ? `${maxInf} in JOINTS_0, plus a second joint set (JOINTS_1) on ${[...new Set(extraSets)].join(", ")}` : maxInf;
  r.add("SKIN_MAX_INFLUENCES", { value, pass: extraSets.length === 0 && maxInf <= 4, note: extraSets.length ? "influences in JOINTS_1 are not counted by three.js 0.170; the set's presence fails the check" : undefined });
  r.add("SKIN_UNWEIGHTED", { value: unweighted, pass: unweighted === 0, region: countBy(unweightedRoles).slice(0, 8),
    ...(unweighted ? { evidence: capEvidence(unweightedEv), vertexSet: { mesh: Object.keys(unweightedEv).join(", "), count: unweighted } } : {}), note: `${total} skinned vertices read (raw weights, before three.js normalises them)` });
  r.add("SKIN_WEIGHT_SUM", { value: badSum, pass: badSum === 0 });
}

function capEvidence(ev: Record<string, number[]>, cap = 2000) {
  return Object.fromEntries(Object.entries(ev).map(([k, v]) => [k, { count: v.length, vertices: v.slice(0, cap), truncated: v.length > cap }]));
}

// ---------------------------------------------------------------- normals

function normalChecks(a: BuiltAsset, r: Results) {
  const missing: string[] = [];
  const cut = lim(r, "NORMALS_INVERTED").dotBelow;
  let inverted = 0;
  const ev: Record<string, number[]> = {}, roles: string[] = [];
  const pa = new THREE.Vector3(), pb = new THREE.Vector3(), pc = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3(), n = new THREE.Vector3();
  for (const m of figureMeshes(a)) {
    const g = m.mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal;
    if (!nor) { missing.push(m.name); continue; }
    const acc = new Float32Array(m.vertexCount * 3);
    const idx = g.index, triCount = Math.floor((idx ? idx.count : pos.count) / 3);
    for (let t = 0; t < triCount; t++) {
      const ia = idx ? idx.getX(3 * t) : 3 * t, ib = idx ? idx.getX(3 * t + 1) : 3 * t + 1, ic = idx ? idx.getX(3 * t + 2) : 3 * t + 2;
      pa.fromBufferAttribute(pos, ia); pb.fromBufferAttribute(pos, ib); pc.fromBufferAttribute(pos, ic);
      fn.crossVectors(e1.subVectors(pb, pa), e2.subVectors(pc, pa)); // area-weighted
      for (const i of [ia, ib, ic]) { acc[3 * i] += fn.x; acc[3 * i + 1] += fn.y; acc[3 * i + 2] += fn.z; }
    }
    for (let i = 0; i < m.vertexCount; i++) {
      fn.set(acc[3 * i], acc[3 * i + 1], acc[3 * i + 2]);
      const len = fn.length();
      if (len < 1e-12) continue;
      n.fromBufferAttribute(nor, i);
      const nl = n.length();
      if (nl < 1e-6) { inverted++; (ev[m.name] ??= []).push(i); roles.push(m.vertexRole[i]); continue; }
      if (n.dot(fn) / (len * nl) < cut) { inverted++; (ev[m.name] ??= []).push(i); roles.push(m.vertexRole[i]); }
    }
  }
  r.add("NORMALS_MISSING", { value: missing.length, pass: missing.length === 0, region: missing });
  r.add("NORMALS_INVERTED", { value: inverted, pass: inverted === 0, region: countBy(roles).slice(0, 8),
    ...(inverted ? { evidence: capEvidence(ev), vertexSet: { mesh: Object.keys(ev).join(", "), count: inverted } } : {}),
    note: "vertex normal vs the area-weighted normal of its own faces, bind pose; zero-length normals count as inverted" });
}

// ---------------------------------------------------------------- materials

function materialChecks(ins: Inspection, r: Results) {
  const drawn = ins.materials.filter((m) => m.drawn);
  const textured = drawn.filter((m) => m.baseColor);
  const noNormal = textured.filter((m) => !m.normal).map((m) => m.name);
  const noRough = textured.filter((m) => !m.metallicRoughness).map((m) => m.name);
  const flat = drawn.filter((m) => !m.baseColor).map((m) => m.name);
  r.add("MAT_MISSING_NORMAL_MAP", { value: noNormal.length, pass: noNormal.length === 0, region: noNormal, note: `${textured.length} textured materials drawn` });
  r.add("MAT_MISSING_ROUGHNESS_MAP", { value: noRough.length, pass: noRough.length === 0, region: noRough, note: `${textured.length} textured materials drawn` });
  r.add("MAT_UNTEXTURED", { value: flat.length, pass: flat.length === 0, region: flat });
}

// ---------------------------------------------------------------- clips and motion

interface Track { t: number[]; pos: Record<string, THREE.Vector3[]> }
function track(a: BuiltAsset, clip: THREE.AnimationClip, roles: string[]): Track {
  const objs = roles.map((ro) => [ro, a.roleObj(ro)] as const).filter(([, o]) => o);
  const out: Track = { t: [], pos: Object.fromEntries(objs.map(([ro]) => [ro, [] as THREE.Vector3[]])) };
  sampleClip(a, clip, FPS, (t) => { out.t.push(t); for (const [ro, o] of objs) out.pos[ro].push(worldOf(o!, new THREE.Vector3())); });
  return out;
}
const median = (xs: number[]) => { if (!xs.length) return NaN; const s = [...xs].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

function motionChecks(a: BuiltAsset, ins: Inspection, r: Results) {
  const missing = a.clips.filter((c) => c.required && !c.clip);
  r.add("CLIP_MISSING", { value: missing.length, pass: missing.length === 0, region: missing.map((c) => c.missing ?? c.role) });
  const unbound = a.clips.filter((c) => c.clip && c.unboundTracks.length);
  r.add("CLIP_TRACKS_UNBOUND", { value: unbound.reduce((n, c) => n + c.unboundTracks.length, 0), pass: unbound.length === 0,
    region: unbound.map((c) => `${c.role}: ${c.unboundTracks.slice(0, 6).join(", ")}${c.unboundTracks.length > 6 ? " …" : ""}`) });

  const H = ins.standingHeightM;
  const sides = ["l", "r"] as const;
  const hasToes = sides.every((s) => a.roleObj(`toes.${s}`));
  const roles = ["pelvis", "upperArm.l", "upperArm.r", "forearm.l", "forearm.r", ...sides.flatMap((s) => [`foot.${s}`, ...(hasToes ? [`toes.${s}`] : [])])];
  const flare = lim(r, "MOTION_ARM_FLARE");
  const armFlare = (tr: Track) => {
    let worst = 0, at = "";
    for (let f = 0; f < tr.t.length; f++) {
      const lat = tr.pos["upperArm.l"][f].clone().sub(tr.pos["upperArm.r"][f]); lat.y = 0; lat.normalize();
      for (const s of sides) {
        const d = tr.pos[`forearm.${s}`][f].clone().sub(tr.pos[`upperArm.${s}`][f]).normalize();
        const out = s === "l" ? lat : lat.clone().negate();
        // Lateral elevation out of the body's sagittal plane: 0 for an arm swinging straight forward and back.
        const ab = deg(Math.asin(Math.max(-1, Math.min(1, d.dot(out)))));
        if (ab > worst) { worst = ab; at = `upperArm.${s} at ${tr.t[f].toFixed(2)} s`; }
      }
    }
    return { worst, at };
  };
  const armsMeasurable = ["upperArm.l", "upperArm.r", "forearm.l", "forearm.r"].every((ro) => a.roleObj(ro));

  const idle = a.clips.find((c) => c.role === "idle")?.clip ?? null;
  let idleContact: Record<string, { ankle: number; toe: number | null }> | null = null;
  if (idle) {
    const tr = track(a, idle, roles);
    idleContact = Object.fromEntries(sides.map((s) => [s, { ankle: Math.min(...tr.pos[`foot.${s}`].map((p) => p.y)), toe: hasToes ? Math.min(...tr.pos[`toes.${s}`].map((p) => p.y)) : null }]));
    if (armsMeasurable) { const fl = armFlare(tr); r.add("MOTION_ARM_FLARE", { clip: "idle", value: fl.worst, pass: fl.worst <= flare.idle, region: [fl.at], limit: { max: flare.idle } }); }
    else r.add("MOTION_ARM_FLARE", { clip: "idle", value: null, pass: null, note: "arm roles missing" });
  } else r.add("MOTION_ARM_FLARE", { clip: "idle", value: null, pass: null, note: "idle clip missing" });

  const travelMax = a.spec.clips.inPlaceMaxPelvisTravelM.value;
  const band = lim(r, "MOTION_SKATE").contactBandM;
  for (const role of ["walk", "run"]) {
    const cb = a.clips.find((c) => c.role === role);
    const clip = cb?.clip;
    if (!clip) {
      for (const code of ["CLIP_NOT_IN_PLACE", "MOTION_FLOAT", "MOTION_SINK", "MOTION_SKATE", "MOTION_HIP_BOB", "MOTION_ARM_FLARE"]) r.add(code, { clip: role, value: null, pass: null, note: `not measured: ${cb?.missing ?? `${role} clip missing`}` });
      continue;
    }
    const tr = track(a, clip, roles);
    const n = tr.t.length, dur = clip.duration;
    // In place?
    const p0 = tr.pos.pelvis[0], pN = tr.pos.pelvis[n - 1];
    const travel = Math.hypot(pN.x - p0.x, pN.z - p0.z);
    const inPlace = travel <= travelMax;
    r.add("CLIP_NOT_IN_PLACE", { clip: role, value: travel, pass: inPlace, note: inPlace ? undefined : `root motion: pelvis travels ${(travel / dur).toFixed(2)} m/s` });
    // Float and sink against idle contact.
    if (idleContact) {
      let worstLift = -Infinity, worstSink = -Infinity, liftAt = "", sinkAt = "";
      for (const s of sides) {
        const la = Math.min(...tr.pos[`foot.${s}`].map((p) => p.y)) - idleContact[s].ankle;
        const lt = hasToes ? Math.min(...tr.pos[`toes.${s}`].map((p) => p.y)) - idleContact[s].toe! : Infinity;
        const lift = Math.min(la, lt);
        if (lift > worstLift) { worstLift = lift; liftAt = `foot.${s}: ankle ${(la * 100).toFixed(1)} cm${hasToes ? `, toe ${(lt * 100).toFixed(1)} cm` : ""} above idle contact at its lowest`; }
        if (-lift > worstSink) { worstSink = -lift; sinkAt = `foot.${s}`; }
      }
      r.add("MOTION_FLOAT", { clip: role, value: worstLift, pass: worstLift <= lim(r, "MOTION_FLOAT").max, region: [liftAt], note: hasToes ? undefined : "toe roles missing: ankle only" });
      r.add("MOTION_SINK", { clip: role, value: Math.max(0, worstSink), pass: worstSink <= lim(r, "MOTION_SINK").max, region: [sinkAt] });
    } else for (const code of ["MOTION_FLOAT", "MOTION_SINK"]) r.add(code, { clip: role, value: null, pass: null, note: "not measured: idle clip missing (no contact height to compare with)" });
    // Skate: stance-foot slide against ground speed.
    const dt = dur / (n - 1);
    // Stance foot per frame: the foot whose planted point (ankle or toe, whichever is nearer its own lowest
    // height) is lower; it counts as in contact when that point is within the band. A swing foot passing low
    // is never the lower foot, so it is not mistaken for stance.
    const contact: { s: string; v: THREE.Vector3 }[] = [];
    const jointsOf = (s: string) => [`foot.${s}`, ...(hasToes ? [`toes.${s}`] : [])];
    const lows = Object.fromEntries(sides.map((s) => [s, jointsOf(s).map((j) => Math.min(...tr.pos[j].map((p) => p.y)))]));
    for (let f = 1; f < n - 1; f++) {
      let pick: { s: string; j: string; h: number } | null = null;
      for (const s of sides) jointsOf(s).forEach((j, k) => { const h = tr.pos[j][f].y - lows[s][k]; if (!pick || h < pick.h) pick = { s, j, h }; });
      const p = pick as { s: string; j: string; h: number } | null;
      if (!p || p.h > band) continue;
      const a1 = tr.pos[p.j][f - 1], b1 = tr.pos[p.j][f + 1];
      contact.push({ s: p.s, v: new THREE.Vector3((b1.x - a1.x) / (2 * dt), 0, (b1.z - a1.z) / (2 * dt)) });
    }
    let G: number, ref: THREE.Vector3, method: string;
    if (inPlace) {
      // Component-wise median: robust to the few lift-off and touch-down frames inside the band.
      ref = new THREE.Vector3(median(contact.map((c) => c.v.x)), 0, median(contact.map((c) => c.v.z)));
      G = contact.length ? ref.length() : 0; method = "in place: ground speed = median stance-foot sweep; slide = median deviation of stance-foot velocity from that sweep";
    } else {
      ref = new THREE.Vector3(); G = travel / dur; method = "root motion: ground speed = pelvis travel; slide = stance-foot world velocity";
    }
    const slides = sides.map((s) => median(contact.filter((c) => c.s === s).map((c) => c.v.clone().sub(ref).length())));
    if (!contact.length || !(G > 0.05)) {
      r.add("MOTION_SKATE", { clip: role, value: null, pass: false, note: `stance feet do not sweep (ground speed ${G.toFixed(2)} m/s): the clip cannot plant at any travel speed. ${method}` });
    } else {
      const worst = Math.max(...slides.map((x) => (Number.isFinite(x) ? x : 0)));
      const side = slides[0] >= slides[1] ? "l" : "r";
      r.add("MOTION_SKATE", { clip: role, value: worst / G, pass: worst / G <= lim(r, "MOTION_SKATE").max,
        region: [`foot.${side}: slides ${worst.toFixed(2)} m/s against ${G.toFixed(2)} m/s ground speed`],
        note: `${method}. Ground speed is the clip's own; no game speed was declared.` });
    }
    // Hip bob.
    const ys = tr.pos.pelvis.map((p) => p.y), bob = Math.max(...ys) - Math.min(...ys);
    const hb = lim(r, "MOTION_HIP_BOB"), bobMax = (role === "walk" ? hb.walk : hb.run) * (H / hb.perStatureM);
    r.add("MOTION_HIP_BOB", { clip: role, value: bob, pass: bob <= bobMax, limit: { max: Math.round(bobMax * 1000) / 1000, scaledFrom: role === "walk" ? hb.walk : hb.run, statureM: Math.round(H * 1000) / 1000 } });
    if (armsMeasurable) { const fl = armFlare(tr); r.add("MOTION_ARM_FLARE", { clip: role, value: fl.worst, pass: fl.worst <= flare.locomotion, region: [fl.at], limit: { max: flare.locomotion } }); }
    else r.add("MOTION_ARM_FLARE", { clip: role, value: null, pass: null, note: "arm roles missing" });
  }
}

// ---------------------------------------------------------------- idle: hands and thighs, floor contact

const HAND = /^(hand|thumb\d\d|index\d\d|middle\d\d|ring\d\d|little\d\d)\.(l|r)$/;
function idleChecks(a: BuiltAsset, ins: Inspection, r: Results) {
  const fl = lim(r, "IDLE_FLOOR_CONTACT").maxAbs;
  const idleY = ins.lowestFootVertex.idleY;
  r.add("IDLE_FLOOR_CONTACT", { value: idleY, pass: idleY === null ? null : Math.abs(idleY) <= fl, note: idleY === null ? `not measured: ${ins.lowestFootVertex.idleNote}` : idleY > 0 ? "floats above the floor" : idleY < 0 ? "sinks below the floor" : undefined });

  const idle = a.clips.find((c) => c.role === "idle")?.clip;
  const depth = lim(r, "IDLE_HANDS_IN_THIGHS").depthM;
  if (!idle) { r.add("IDLE_HANDS_IN_THIGHS", { value: null, pass: null, note: "not measured: idle clip missing" }); return; }
  const figure = figureMeshes(a).filter((m) => m.skinned);
  const sides = ["l", "r"] as const;
  const missingRoles = sides.flatMap((s) => [`thigh.${s}`, `calf.${s}`].filter((ro) => !a.roleObj(ro)));
  if (missingRoles.length) { r.add("IDLE_HANDS_IN_THIGHS", { value: null, pass: null, note: `not measured: missing ${missingRoles.join(", ")}` }); return; }
  // The thigh surface at rest, carried in the thigh joint's own frame (thigh vertices move with it): each
  // thigh-dominated vertex with its outward normal taken from the winding of its faces (stored normals are not
  // trusted). A hand vertex is inside when it lies behind the nearest thigh surface point by more than `depth`.
  const handVerts: Record<string, [MeshInfo, number][]> = { l: [], r: [] };
  const surf: Record<string, { p: THREE.Vector3; n: THREE.Vector3 }[]> = { l: [], r: [] };
  const v = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3();
  const restInv: Record<string, THREE.Matrix4> = {};
  for (const s of sides) restInv[s] = a.roleObj(`thigh.${s}`)!.matrixWorld.clone().invert();
  for (const m of figure) {
    const g = m.mesh.geometry, idx = g.index, triCount = Math.floor((idx ? idx.count : m.vertexCount) / 3);
    const isThigh = (i: number) => { const ro = m.vertexRole[i]; return ro === "thigh.l" || ro === "thighTwist.l" ? "l" : ro === "thigh.r" || ro === "thighTwist.r" ? "r" : null; };
    const restW = new Float32Array(m.vertexCount * 3);
    for (let i = 0; i < m.vertexCount; i++) vertexWorld(m, i, v).toArray(restW, 3 * i);
    const acc = new Float32Array(m.vertexCount * 3);
    const P = (i: number, out: THREE.Vector3) => out.fromArray(restW, 3 * i);
    const pa = new THREE.Vector3(), pb = new THREE.Vector3(), pc = new THREE.Vector3();
    for (let t = 0; t < triCount; t++) {
      const ia = idx ? idx.getX(3 * t) : 3 * t, ib = idx ? idx.getX(3 * t + 1) : 3 * t + 1, ic = idx ? idx.getX(3 * t + 2) : 3 * t + 2;
      if (!isThigh(ia) && !isThigh(ib) && !isThigh(ic)) continue;
      fn.crossVectors(e1.subVectors(P(ib, pb), P(ia, pa)), e2.subVectors(P(ic, pc), pa));
      for (const i of [ia, ib, ic]) { acc[3 * i] += fn.x; acc[3 * i + 1] += fn.y; acc[3 * i + 2] += fn.z; }
    }
    for (let i = 0; i < m.vertexCount; i++) {
      const s = isThigh(i);
      if (s) {
        const n = new THREE.Vector3().fromArray(acc, 3 * i);
        if (n.lengthSq() > 1e-20) surf[s].push({ p: new THREE.Vector3().fromArray(restW, 3 * i).applyMatrix4(restInv[s]), n: n.transformDirection(restInv[s]) });
      }
      const hm = HAND.exec(m.vertexRole[i]);
      if (hm) handVerts[hm[2]].push([m, i]);
    }
  }
  if (!handVerts.l.length && !handVerts.r.length) { r.add("IDLE_HANDS_IN_THIGHS", { value: null, pass: null, note: "not measured: no vertices dominated by hand or finger joints" }); return; }
  if (!surf.l.length || !surf.r.length) { r.add("IDLE_HANDS_IN_THIGHS", { value: null, pass: null, note: "not measured: no vertices dominated by a thigh joint" }); return; }
  // Spatial hash of each thigh surface (2 cm cells) for nearest-point lookups within about 5 cm.
  const CELL = 0.02, REACH = 2;
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const grids: Record<string, Map<string, number[]>> = {};
  for (const s of sides) {
    const gmap = new Map<string, number[]>();
    surf[s].forEach((q, k) => { const kk = key(Math.floor(q.p.x / CELL), Math.floor(q.p.y / CELL), Math.floor(q.p.z / CELL)); (gmap.get(kk) ?? gmap.set(kk, []).get(kk)!).push(k); });
    grids[s] = gmap;
  }
  const nearest = (s: string, p: THREE.Vector3) => {
    const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL), cz = Math.floor(p.z / CELL);
    let best = Infinity, bi = -1;
    for (let dx = -REACH; dx <= REACH; dx++) for (let dy = -REACH; dy <= REACH; dy++) for (let dz = -REACH; dz <= REACH; dz++) {
      for (const k of grids[s].get(key(cx + dx, cy + dy, cz + dz)) ?? []) { const d = surf[s][k].p.distanceToSquared(p); if (d < best) { best = d; bi = k; } }
    }
    return bi;
  };
  let worst = 0, worstAt = "", worstDepth = 0;
  const ev: Record<string, number[]> = {};
  const loc = new THREE.Vector3();
  sampleClip(a, idle, 10, (t) => {
    let frameCount = 0, frameDepth = 0;
    const frameEv: Record<string, number[]> = {};
    for (const s of sides) {
      const toLocal = a.roleObj(`thigh.${s}`)!.matrixWorld.clone().invert();
      for (const [m, i] of handVerts[s]) {
        loc.copy(vertexWorld(m, i, v)).applyMatrix4(toLocal);
        const k = nearest(s, loc);
        if (k < 0) continue;
        const signed = loc.clone().sub(surf[s][k].p).dot(surf[s][k].n);
        if (signed < -depth) { frameCount++; frameDepth = Math.max(frameDepth, -signed); (frameEv[`${m.name} (hand.${s})`] ??= []).push(i); }
      }
    }
    if (frameCount > worst) { worst = frameCount; worstAt = `${t.toFixed(2)} s`; worstDepth = frameDepth; for (const k of Object.keys(ev)) delete ev[k]; Object.assign(ev, frameEv); }
  });
  r.add("IDLE_HANDS_IN_THIGHS", { value: worst, pass: worst === 0,
    region: worst ? Object.entries(ev).map(([k, xs]) => `${k}: ${xs.length} vertices, up to ${(worstDepth * 100).toFixed(1)} cm deep at ${worstAt}`) : [],
    ...(worst ? { evidence: { frame: worstAt, ...capEvidence(ev) }, vertexSet: { mesh: Object.keys(ev).join(", "), count: worst } } : {}) });
}

// ---------------------------------------------------------------- calibration and proportions

function calibrationCheck(hold: HoldResult | null, sidecar: Sidecar | null, r: Results) {
  if (!hold || !sidecar) { r.add("CALIBRATION_HELD", { value: null, pass: null, note: "calibration not run" }); return; }
  const L = lim(r, "CALIBRATION_HELD");
  const fails: string[] = [];
  if (hold.heightErrRel !== null && hold.heightErrRel > L.heightRel) fails.push(`height off by ${(hold.heightErrRel * 100).toFixed(3)}%`);
  if (hold.groundErrM > L.groundM) fails.push(`ground off by ${(hold.groundErrM * 1000).toFixed(2)} mm`);
  if (hold.yawErrDeg !== null && hold.yawErrDeg > L.yawDeg) fails.push(`yaw off by ${hold.yawErrDeg.toFixed(2)}°`);
  if (hold.pivotErrM !== null && hold.pivotErrM > L.pivotM) fails.push(`pivot off by ${(hold.pivotErrM * 1000).toFixed(2)} mm`);
  const unmeasured = [hold.heightErrRel === null && "height (no target declared)", hold.yawErrDeg === null && "yaw", hold.pivotErrM === null && "pivot"].filter(Boolean) as string[];
  r.add("CALIBRATION_HELD", { value: `height ${hold.heightErrRel === null ? "n/a" : `${(hold.heightErrRel * 100).toFixed(4)}%`}, ground ${(hold.groundErrM * 1000).toFixed(3)} mm, yaw ${hold.yawErrDeg?.toFixed(3) ?? "n/a"}°, pivot ${hold.pivotErrM === null ? "n/a" : `${(hold.pivotErrM * 1000).toFixed(3)} mm`}`,
    pass: fails.length === 0, region: fails, note: unmeasured.length ? `not measurable: ${unmeasured.join(", ")}` : undefined });
}

function proportionCheck(ins: Inspection, r: Results) {
  const L = r.def("PROPORTION_SEGMENTS").limit as { tolerance: number; fractions: Record<string, number> };
  const out: string[] = [];
  let worst = 0, measured = 0;
  for (const [k, f] of Object.entries(L.fractions)) {
    const x = ins.segmentRatios[k];
    if (x === null || x === undefined) continue;
    measured++;
    const dev = x / f - 1;
    if (Math.abs(dev) > Math.abs(worst)) worst = dev;
    if (Math.abs(dev) > L.tolerance) out.push(`${k} ${(x * 100).toFixed(1)}% of stature (reference ${(f * 100).toFixed(1)}%, ${dev > 0 ? "+" : ""}${(dev * 100).toFixed(0)}%)`);
  }
  r.add("PROPORTION_SEGMENTS", { value: measured ? worst : null, pass: measured ? out.length === 0 : null, region: out, note: "value: worst relative deviation from the reference fraction" });
}

export function audit(a: BuiltAsset, ins: Inspection, battery: Battery, calib: { hold: HoldResult | null; sidecar: Sidecar | null }): Results {
  captureRest(a);
  const r = new Results(battery);
  rigChecks(a, r);
  skinChecks(a, r);
  normalChecks(a, r);
  materialChecks(ins, r);
  motionChecks(a, ins, r);
  idleChecks(a, ins, r);
  calibrationCheck(calib.hold, calib.sidecar, r);
  proportionCheck(ins, r);
  return r;
}
