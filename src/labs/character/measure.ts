// Character Lab: automated readouts. These are indicators for the reviewer, not verdicts: a number in the
// "watch" band says where to look, never that the character passes or fails. Every figure is taken from the
// skinned vertices exactly as three.js draws them (SkinnedMesh.getVertexPosition), on the model the game's
// own loader built.
import * as THREE from "three";
import type { LabRig } from "./rig";
import type { Probe } from "./suite";

export type Flag = "ok" | "watch" | "high" | "info";
export interface Readout { key: string; label: string; value: string; flag: Flag; raw?: number }

export type MeshKind = "body" | "head" | "garment" | "whole" | "prop";

/** One skinned mesh the lab reads: its unique edges, its rest positions and its weight facts. */
export interface MeshData {
  mesh: THREE.SkinnedMesh;
  name: string;
  kind: MeshKind;
  count: number;
  edges: Uint32Array;
  restLen: Float32Array;
  rest: Float32Array;          // world positions at rest (stage at the origin)
  dominant: Int32Array;        // strongest bone index per vertex
  influences: Uint8Array;      // influences above 0.001 per vertex
  weightSum: Float32Array;
}

const isGarment = (o: THREE.Object3D, wardrobe: Set<string>) => {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) {
    if (p.userData?.garment || wardrobe.has(p.name)) return true;
  }
  return false;
};
const isBody = (o: THREE.Object3D) => {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) {
    if (p.userData?.MhObjectType === "Basemesh" || /^Body_|_Body$|^BodyGame/.test(p.name)) return true;
  }
  return false;
};
/** Visible as drawn: every ancestor visible. */
export const shown = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };

export function classify(model: THREE.Object3D, mesh: THREE.Object3D): MeshKind {
  const raw = model.userData?.mc_wardrobe;
  const wardrobe = new Set<string>();
  if (raw) {
    const w = (typeof raw === "string" ? JSON.parse(raw) : raw) as { meshes?: Record<string, string> };
    for (const n of Object.values(w.meshes ?? {})) wardrobe.add(n);
  }
  if (isGarment(mesh, wardrobe)) return "garment";
  if (isBody(mesh)) return "body";
  for (let p: THREE.Object3D | null = mesh; p && p !== model; p = p.parent) if (/head/i.test(p.name)) return "head";
  return "whole";
}

const v = new THREE.Vector3();
function worldPos(mesh: THREE.SkinnedMesh, i: number, out: THREE.Vector3) {
  return mesh.getVertexPosition(i, out).applyMatrix4(mesh.matrixWorld);
}

/** Reads every drawn skinned mesh in the model, at rest. Call with the model in its rest pose. */
export function readMeshes(model: THREE.Object3D): MeshData[] {
  model.updateMatrixWorld(true);
  const out: MeshData[] = [];
  model.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || !shown(mesh)) return;
    const g = mesh.geometry, pos = g.attributes.position, count = pos.count;
    const idx = g.index;
    // Unique edges (vertices welded only where the index shares them).
    const seen = new Set<number>(), pairs: number[] = [];
    const tri = idx ? idx.count : count;
    const at = (k: number) => (idx ? idx.getX(k) : k);
    for (let k = 0; k + 2 < tri; k += 3) {
      const a = at(k), b = at(k + 1), c = at(k + 2);
      for (const [p, q] of [[a, b], [b, c], [c, a]]) {
        const lo = Math.min(p, q), hi = Math.max(p, q), key = lo * count + hi;
        if (lo === hi || seen.has(key)) continue;
        seen.add(key); pairs.push(lo, hi);
      }
    }
    const rest = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) worldPos(mesh, i, v).toArray(rest, i * 3);
    const edges = Uint32Array.from(pairs), restLen = new Float32Array(edges.length / 2);
    for (let e = 0; e < restLen.length; e++) {
      const a = edges[2 * e] * 3, b = edges[2 * e + 1] * 3;
      restLen[e] = Math.hypot(rest[a] - rest[b], rest[a + 1] - rest[b + 1], rest[a + 2] - rest[b + 2]);
    }
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const dominant = new Int32Array(count), influences = new Uint8Array(count), weightSum = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      let best = -1, bw = 0, n = 0, sum = 0;
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(i, k);
        sum += w;
        if (w > 0.001) n++;
        if (w > bw) { bw = w; best = si.getComponent(i, k); }
      }
      dominant[i] = best; influences[i] = n; weightSum[i] = sum;
    }
    out.push({ mesh, name: mesh.name || mesh.parent?.name || "mesh", kind: classify(model, mesh), count, edges, restLen, rest, dominant, influences, weightSum });
  });
  return out;
}

const pct = (x: number) => `${x >= 0 ? "+" : ""}${(x * 100).toFixed(0)}%`;

// ---------------------------------------------------------------- weights (per character, at load)

export interface WeightReport {
  readouts: Readout[];
  /** Per mesh: vertex indices flagged as unweighted or stray (for the views). */
  stray: Map<MeshData, Set<number>>;
}

/**
 * Skin-weight facts: the most influences any vertex has, vertices with no usable weight, weight sums that
 * don't add to one, and stray weights (a bone pulling a vertex it is far from).
 */
export function weightReport(meshes: MeshData[], rig: LabRig, height: number): WeightReport {
  let maxInf = 0, unweighted = 0, badSum = 0, stray = 0, total = 0;
  const hist = [0, 0, 0, 0, 0];
  const strayBones = new Map<string, number>();
  const flagged = new Map<MeshData, Set<number>>();
  const far = 0.3 * (height / 1.8);
  const seg = new THREE.Line3(), cp = new THREE.Vector3();
  for (const md of meshes) {
    const sk = md.mesh.skeleton, g = md.mesh.geometry;
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const set = new Set<number>();
    // Each bone as a segment from its head to its first child bone's head, in world space at rest.
    const segs = sk.bones.map((b) => {
      const head = b.getWorldPosition(new THREE.Vector3());
      const child = b.children.find((c) => (c as THREE.Bone).isBone);
      return [head, child ? child.getWorldPosition(new THREE.Vector3()) : head.clone()] as const;
    });
    for (let i = 0; i < md.count; i++) {
      total++;
      const n = md.influences[i];
      maxInf = Math.max(maxInf, n); hist[Math.min(4, n)]++;
      if (n === 0 || md.weightSum[i] < 0.5) { unweighted++; set.add(i); continue; }
      if (Math.abs(md.weightSum[i] - 1) > 0.01) badSum++;
      v.fromArray(md.rest, i * 3);
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(i, k);
        if (w < 0.05) continue;
        const bi = si.getComponent(i, k), s = segs[bi];
        if (!s) continue;
        seg.set(s[0], s[1]).closestPointToPoint(v, true, cp);
        if (cp.distanceTo(v) > far) {
          stray++; set.add(i);
          const name = sk.bones[bi].name; strayBones.set(name, (strayBones.get(name) ?? 0) + 1);
          break;
        }
      }
    }
    if (set.size) flagged.set(md, set);
  }
  const topStray = [...strayBones].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n, c]) => `${n} ×${c}`).join(", ");
  void rig;
  return {
    stray: flagged,
    readouts: [
      { key: "maxInfluences", label: "Max influences per vertex", value: `${maxInf}`, raw: maxInf, flag: maxInf > 4 ? "high" : "ok" },
      { key: "influenceHistogram", label: "Vertices by influence count (0/1/2/3/4)", value: hist.join(" / "), flag: "info" },
      { key: "unweighted", label: "Unweighted vertices (weight sum < 0.5)", value: `${unweighted} of ${total}`, raw: unweighted, flag: unweighted ? "high" : "ok" },
      { key: "weightSum", label: "Weight sums off 1 by > 1%", value: `${badSum}`, raw: badSum, flag: badSum ? "watch" : "ok" },
      { key: "stray", label: `Stray weights (≥ 0.05 from a bone > ${(far * 100).toFixed(0)} cm away)`, value: `${stray}${topStray ? ` · ${topStray}` : ""}`,
        raw: stray, flag: stray > 20 ? "high" : stray ? "watch" : "ok" },
    ],
  };
}

// ---------------------------------------------------------------- deformation (per pose)

export interface PoseSample {
  /** Posed world positions per mesh, same order as the MeshData list. */
  pos: Float32Array[];
}

export function samplePose(meshes: MeshData[], model: THREE.Object3D): PoseSample {
  model.updateMatrixWorld(true);
  return {
    pos: meshes.map((md) => {
      const a = new Float32Array(md.count * 3);
      for (let i = 0; i < md.count; i++) worldPos(md.mesh, i, v).toArray(a, i * 3);
      return a;
    }),
  };
}

export interface StrainStats { min: number; max: number; p01: number; p99: number; over: number; under: number; edges: number; worstMesh: string;
  /** The bone that most drives the worst edge, and that edge's rest length in mm. */
  worstBone: string; worstRestMm: number;
  /** Worst |log(ratio)| per mesh name. */
  perMesh: Record<string, number> }
/** Edge length posed / rest over the given meshes; also fills a per-vertex strain array (|log ratio|) if asked. */
export function edgeStrain(meshes: MeshData[], s: PoseSample, filter: (md: MeshData) => boolean, perVertex?: Map<MeshData, Float32Array>): StrainStats {
  let min = Infinity, max = 0, over = 0, under = 0, n = 0, worst = 0, worstMesh = "", worstBone = "", worstRestMm = 0;
  const perMesh: Record<string, number> = {};
  const ratios: number[] = [];
  meshes.forEach((md, mi) => {
    if (!filter(md)) return;
    const p = s.pos[mi], pv = perVertex ? new Float32Array(md.count) : null;
    for (let e = 0; e < md.restLen.length; e++) {
      const L0 = md.restLen[e];
      if (L0 < 0.0005) continue;
      const a = md.edges[2 * e] * 3, b = md.edges[2 * e + 1] * 3;
      const r = Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]) / L0;
      n++;
      if (r < min) min = r;
      if (r > max) max = r;
      if (r > 1.5) over++;
      if (r < 0.5) under++;
      if ((n & 7) === 0) ratios.push(r);   // every 8th edge for the percentiles
      const strain = Math.abs(Math.log(Math.max(1e-4, r)));
      if (strain > worst) {
        worst = strain; worstMesh = md.name; worstRestMm = L0 * 1000;
        worstBone = md.mesh.skeleton.bones[md.dominant[md.edges[2 * e]]]?.name ?? "";
      }
      if (strain > (perMesh[md.name] ?? 0)) perMesh[md.name] = strain;
      if (pv) { const ia = md.edges[2 * e], ib = md.edges[2 * e + 1]; if (strain > pv[ia]) pv[ia] = strain; if (strain > pv[ib]) pv[ib] = strain; }
    }
    if (pv && perVertex) perVertex.set(md, pv);
  });
  ratios.sort((x, y) => x - y);
  const q = (f: number) => (ratios.length ? ratios[Math.min(ratios.length - 1, Math.floor(f * ratios.length))] : 1);
  return { min: n ? min : 1, max: n ? max : 1, p01: q(0.01), p99: q(0.99), over, under, edges: n, worstMesh, perMesh, worstBone, worstRestMm };
}

export function strainReadouts(prefix: string, label: string, st: StrainStats): Readout[] {
  if (!st.edges) return [{ key: `${prefix}.edges`, label: `${label}: edges`, value: "none", flag: "info" }];
  const flag: Flag = st.max > 2 || st.min < 0.35 ? "high" : st.max > 1.5 || st.min < 0.5 ? "watch" : "ok";
  return [
    { key: `${prefix}.stretch`, label: `${label}: edge length vs rest, extremes`, value: `${st.min.toFixed(2)}× … ${st.max.toFixed(2)}× (worst: ${st.worstMesh} at ${st.worstBone}, a ${st.worstRestMm.toFixed(1)} mm edge)`, raw: Math.max(st.max, 1 / Math.max(st.min, 1e-3)), flag },
    { key: `${prefix}.band`, label: `${label}: 1st–99th percentile`, value: `${st.p01.toFixed(2)}× … ${st.p99.toFixed(2)}×`, flag: "info" },
    { key: `${prefix}.meshes`, label: `${label}: worst meshes (stretch or squash factor)`,
      value: Object.entries(st.perMesh).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([m, x]) => `${m} ${Math.exp(x).toFixed(1)}×`).join(", "), flag: "info" },
    { key: `${prefix}.count`, label: `${label}: edges stretched > 1.5× / squashed < 0.5×`, value: `${st.over} / ${st.under} of ${st.edges}`, raw: st.over + st.under,
      flag: st.over + st.under > 50 ? "watch" : "ok" },
  ];
}

// ---------------------------------------------------------------- joint volume probes

interface ProbeSet {
  probe: Probe;
  /** Vertex picks: mesh index, vertex index. */
  picks: { mi: number; vi: number; d0: number }[];
  anchors: { a: THREE.Vector3; aBone: THREE.Bone; j: THREE.Vector3; jBone: THREE.Bone; b: THREE.Vector3; bBone: THREE.Bone };
  missing?: string;
}

/** Distance from p to the polyline a→j→b. */
function polyDist(p: THREE.Vector3, a: THREE.Vector3, j: THREE.Vector3, b: THREE.Vector3) {
  const l = new THREE.Line3(), c = new THREE.Vector3();
  l.set(a, j).closestPointToPoint(p, true, c); const d1 = c.distanceTo(p);
  l.set(j, b).closestPointToPoint(p, true, c); return Math.min(d1, c.distanceTo(p));
}

/** Picks each probe's vertices at rest. */
export function buildProbes(probes: Probe[], meshes: MeshData[], rig: LabRig, height: number, model: THREE.Object3D): ProbeSet[] {
  model.updateMatrixWorld(true);
  const k = height / 1.8;
  return probes.map((probe) => {
    const jBone = rig.role(probe.j), bBone = rig.role(probe.b);
    const aBone = "role" in probe.a ? rig.role(probe.a.role) : rig.role(probe.a.carrier);
    const empty = { a: new THREE.Vector3(), aBone: jBone!, j: new THREE.Vector3(), jBone: jBone!, b: new THREE.Vector3(), bBone: bBone! };
    if (!jBone || !bBone || !aBone) return { probe, picks: [], anchors: empty, missing: [probe.j, probe.b, "role" in probe.a ? probe.a.role : probe.a.carrier].filter((r) => !rig.role(r)).join(", ") };
    const j = jBone.getWorldPosition(new THREE.Vector3()), b = bBone.getWorldPosition(new THREE.Vector3());
    const a = "role" in probe.a ? aBone.getWorldPosition(new THREE.Vector3()) : j.clone().add(new THREE.Vector3(0, probe.a.up * k, 0));
    const allowed = new Set<THREE.Bone>();
    for (const r of probe.bones) { const bb = rig.role(r); if (bb) allowed.add(bb); }
    for (const bb of [...allowed]) for (const c of bb.children) if ((c as THREE.Bone).isBone && /helper|twist|\.?00\d$/.test(c.name)) allowed.add(c as THREE.Bone);
    const R = probe.radius * k;
    const picks: ProbeSet["picks"] = [];
    const p = new THREE.Vector3();
    meshes.forEach((md, mi) => {
      if (md.kind === "prop") return;   // the visible surface: skin, and garments where they cover it
      const bones = md.mesh.skeleton.bones;
      for (let i = 0; i < md.count; i++) {
        p.fromArray(md.rest, i * 3);
        if (p.distanceTo(j) > R) continue;
        const db = bones[md.dominant[i]];
        if (!db || !allowed.has(db)) continue;
        const d0 = polyDist(p, a, j, b);
        if (d0 > 0.004) picks.push({ mi, vi: i, d0 });
      }
    });
    return { probe, picks, anchors: { a, aBone, j, jBone, b, bBone } };
  });
}

/** A rest point carried by a bone as it moves now (the same transform skinning applies). */
function carried(bone: THREE.Bone, restWorld: THREE.Vector3, restBoneInv: THREE.Matrix4) {
  return restWorld.clone().applyMatrix4(restBoneInv).applyMatrix4(bone.matrixWorld);
}

export interface ProbeResult { name: string; volume: number; thin: number; n: number; missing?: string }

/** Cross-section kept at each probe: mean squared distance to the joint's axis, posed vs rest (volume proxy). */
export function readProbes(sets: ProbeSet[], s: PoseSample, restInv: Map<THREE.Bone, THREE.Matrix4>): ProbeResult[] {
  const p = new THREE.Vector3();
  return sets.map((ps) => {
    if (ps.missing) return { name: ps.probe.name, volume: NaN, thin: NaN, n: 0, missing: ps.missing };
    if (!ps.picks.length) return { name: ps.probe.name, volume: NaN, thin: NaN, n: 0, missing: "no vertices near the joint" };
    const { a, aBone, j, jBone, b, bBone } = ps.anchors;
    const A = carried(aBone, a, restInv.get(aBone)!), J = carried(jBone, j, restInv.get(jBone)!), B = carried(jBone, b, restInv.get(jBone)!);
    void bBone;
    let s0 = 0, s1 = 0;
    const ratios: number[] = [];
    for (const pk of ps.picks) {
      p.fromArray(s.pos[pk.mi], pk.vi * 3);
      const d = polyDist(p, A, J, B);
      s0 += pk.d0 * pk.d0; s1 += d * d; ratios.push(d / pk.d0);
    }
    ratios.sort((x, y) => x - y);
    return { name: ps.probe.name, volume: s1 / s0 - 1, thin: ratios[Math.floor(ratios.length * 0.05)], n: ps.picks.length };
  });
}

export function probeReadouts(results: ProbeResult[]): Readout[] {
  return results.map((r) => {
    if (r.missing) return { key: `volume.${r.name}`, label: `Volume at ${r.name}`, value: `not measured (${r.missing})`, flag: "info" as Flag };
    // Bands set so the approved base bodies read "watch" at their deepest bends (docs/CHARACTER_LAB.md).
    const flag: Flag = r.volume < -0.45 || r.thin < 0.2 ? "high" : r.volume < -0.2 || r.thin < 0.45 ? "watch" : "ok";
    return { key: `volume.${r.name}`, label: `Volume at ${r.name} vs rest (thinnest 5% keep)`, value: `${pct(r.volume)} (${(r.thin * 100).toFixed(0)}% of radius, ${r.n} verts)`, raw: r.volume, flag };
  });
}

/** Each bone's inverse world matrix at rest (call at rest). */
export function restInverses(rig: LabRig): Map<THREE.Bone, THREE.Matrix4> {
  const m = new Map<THREE.Bone, THREE.Matrix4>();
  for (const b of rig.bones.values()) m.set(b, b.matrixWorld.clone().invert());
  return m;
}

/** Worst of several readings of the same probe (lowest volume, thinnest). */
export function worstProbes(all: ProbeResult[][]): ProbeResult[] {
  if (!all.length) return [];
  return all[0].map((first, i) => {
    const ok = all.map((r) => r[i]).filter((r) => !r.missing);
    if (!ok.length) return first;
    const w = ok.reduce((x, r) => (r.volume < x.volume ? r : x));
    return { ...w, thin: Math.min(...ok.map((r) => r.thin)) };
  });
}

/** Merge strain stats over several samples (extremes and counts at their worst). */
export function worstStrain(all: StrainStats[]): StrainStats {
  return all.reduce((w, s) => ({
    min: Math.min(w.min, s.min), max: Math.max(w.max, s.max), p01: Math.min(w.p01, s.p01), p99: Math.max(w.p99, s.p99),
    over: Math.max(w.over, s.over), under: Math.max(w.under, s.under), edges: Math.max(w.edges, s.edges),
    ...(Math.max(s.max, 1 / s.min) > Math.max(w.max, 1 / w.min) ? { worstMesh: s.worstMesh, worstBone: s.worstBone, worstRestMm: s.worstRestMm }
      : { worstMesh: w.worstMesh, worstBone: w.worstBone, worstRestMm: w.worstRestMm }),
    perMesh: Object.fromEntries([...new Set([...Object.keys(w.perMesh), ...Object.keys(s.perMesh)])]
      .map((k) => [k, Math.max(w.perMesh[k] ?? 0, s.perMesh[k] ?? 0)])),
  }), { min: Infinity, max: 0, p01: Infinity, p99: 0, over: 0, under: 0, edges: 0, worstMesh: "", worstBone: "", worstRestMm: 0, perMesh: {} as Record<string, number> });
}
