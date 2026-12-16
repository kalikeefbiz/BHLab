// Synthetic box figure for the ledger's fixtures. Each known defect is reproduced on purpose so its code must
// trip; the defect-free variant shows the same checks can pass. These are procedural test inputs, not a
// reference body: their proportions and motion are the simplest that exercise the checks.
import { deflateSync } from "node:zlib";
import { writeGlb, type GltfJson } from "./glb.ts";

type V3 = [number, number, number];
export type Defect = "none" | "floating-walk" | "skating-run" | "hands-in-thighs" | "missing-pbr-maps" | "inverted-normals" | "missing-normals";

interface Joint { name: string; parent: string | null; head: V3 }
const SIDES = [["l", 1], ["r", -1]] as const;

/** Joints in parent-before-child order, named with the specification's own role ids (so it classes as conforming). */
function skeleton(): Joint[] {
  const j: Joint[] = [
    { name: "root", parent: null, head: [0, 0, 0] },
    { name: "pelvis", parent: "root", head: [0, 0.95, 0] },
    { name: "spine01", parent: "pelvis", head: [0, 1.05, 0] },
    { name: "spine02", parent: "spine01", head: [0, 1.22, 0] },
    { name: "neck", parent: "spine02", head: [0, 1.45, 0] },
    { name: "head", parent: "neck", head: [0, 1.55, 0] },
  ];
  const a = (50 * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a);
  for (const [s, k] of SIDES) {
    j.push(
      { name: `clavicle.${s}`, parent: "spine02", head: [k * 0.03, 1.42, 0] },
      { name: `upperArm.${s}`, parent: `clavicle.${s}`, head: [k * 0.18, 1.42, 0] },
      { name: `forearm.${s}`, parent: `upperArm.${s}`, head: [k * (0.18 + 0.3 * dx), 1.42 + 0.3 * dy, 0] },
      { name: `hand.${s}`, parent: `forearm.${s}`, head: [k * (0.18 + 0.55 * dx), 1.42 + 0.55 * dy, 0] },
    );
    for (const f of ["thumb", "index", "middle", "ring", "little"]) {
      let parent = `hand.${s}`;
      for (const n of ["01", "02", "03"]) {
        const d = 0.6 + 0.03 * +n;
        j.push({ name: `${f}${n}.${s}`, parent, head: [k * (0.18 + d * dx), 1.42 + d * dy, 0] });
        parent = `${f}${n}.${s}`;
      }
    }
    j.push(
      { name: `thigh.${s}`, parent: "pelvis", head: [k * 0.1, 0.92, 0] },
      { name: `calf.${s}`, parent: `thigh.${s}`, head: [k * 0.1, 0.5, 0] },
      { name: `foot.${s}`, parent: `calf.${s}`, head: [k * 0.1, 0.08, 0] },
      { name: `toes.${s}`, parent: `foot.${s}`, head: [k * 0.1, 0.02, 0.14] },
    );
  }
  return j;
}

// ---------------------------------------------------------------- geometry: one oriented box per segment

interface Box { joint: string; from: V3; to: V3; half: [number, number]; flip?: (n: V3) => boolean }
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

function boxes(j: Map<string, Joint>, defect: Defect): Box[] {
  const H = (n: string) => j.get(n)!.head;
  const inner = (s: number) => (n: V3) => defect === "inverted-normals" && n[0] * s < -0.9;   // medial face
  const under = (n: V3) => defect === "inverted-normals" && n[1] < -0.5;                      // underside of the upper arm
  const b: Box[] = [
    { joint: "pelvis", from: [0, 0.86, 0], to: [0, 1.05, 0], half: [0.17, 0.1] },
    { joint: "spine01", from: [0, 1.05, 0], to: [0, 1.22, 0], half: [0.15, 0.09] },
    { joint: "spine02", from: [0, 1.22, 0], to: [0, 1.45, 0], half: [0.17, 0.1] },
    { joint: "neck", from: [0, 1.45, 0], to: [0, 1.56, 0], half: [0.05, 0.05] },
    { joint: "head", from: [0, 1.56, 0], to: [0, 1.8, 0], half: [0.09, 0.1] },
  ];
  for (const [s, k] of SIDES) {
    const hand = H(`hand.${s}`), fore = H(`forearm.${s}`), dir = norm(sub(hand, fore));
    b.push(
      { joint: `upperArm.${s}`, from: H(`upperArm.${s}`), to: fore, half: [0.045, 0.045], flip: under },
      { joint: `forearm.${s}`, from: fore, to: hand, half: [0.04, 0.04] },
      { joint: `hand.${s}`, from: hand, to: add(hand, mul(dir, 0.18)), half: [0.04, 0.025] },
      { joint: `thigh.${s}`, from: H(`thigh.${s}`), to: H(`calf.${s}`), half: [0.07, 0.07], flip: inner(k) },
      { joint: `calf.${s}`, from: H(`calf.${s}`), to: H(`foot.${s}`), half: [0.05, 0.05] },
      { joint: `foot.${s}`, from: [k * 0.1, 0.05, -0.06], to: [k * 0.1, 0.05, 0.14], half: [0.045, 0.05] },
      { joint: `toes.${s}`, from: [k * 0.1, 0.03, 0.14], to: [k * 0.1, 0.03, 0.22], half: [0.045, 0.03] },
    );
  }
  return b;
}

function boxMesh(bx: Box[], jointIndex: Map<string, number>) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], jo: number[] = [], we: number[] = [], idx: number[] = [];
  for (const b of bx) {
    const d = norm(sub(b.to, b.from));
    const ref: V3 = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = norm(cross(ref, d)), v = cross(d, u);
    const [hu, hv] = b.half;
    const corner = (end: V3, su: number, sv: number) => add(add(end, mul(u, su * hu)), mul(v, sv * hv));
    // Six faces, each with its outward normal and four corners counter-clockwise seen from outside.
    const faces: [V3, V3[]][] = [
      [u, [corner(b.from, 1, -1), corner(b.from, 1, 1), corner(b.to, 1, 1), corner(b.to, 1, -1)]],
      [mul(u, -1), [corner(b.from, -1, 1), corner(b.from, -1, -1), corner(b.to, -1, -1), corner(b.to, -1, 1)]],
      [v, [corner(b.from, 1, 1), corner(b.from, -1, 1), corner(b.to, -1, 1), corner(b.to, 1, 1)]],
      [mul(v, -1), [corner(b.from, -1, -1), corner(b.from, 1, -1), corner(b.to, 1, -1), corner(b.to, -1, -1)]],
      [d, [corner(b.to, 1, -1), corner(b.to, 1, 1), corner(b.to, -1, 1), corner(b.to, -1, -1)]],
      [mul(d, -1), [corner(b.from, -1, -1), corner(b.from, -1, 1), corner(b.from, 1, 1), corner(b.from, 1, -1)]],
    ];
    for (const [n, cs] of faces) {
      // Make the winding agree with the outward normal.
      const wn = cross(sub(cs[1], cs[0]), sub(cs[2], cs[0]));
      const ordered = wn[0] * n[0] + wn[1] * n[1] + wn[2] * n[2] >= 0 ? cs : [cs[0], cs[3], cs[2], cs[1]];
      const base = pos.length / 3;
      const shown = b.flip?.(n) ? mul(n, -1) : n;
      ordered.forEach((c, k) => { pos.push(...c); nor.push(...shown); uv.push(k === 1 || k === 2 ? 1 : 0, k >= 2 ? 1 : 0); jo.push(jointIndex.get(b.joint)!, 0, 0, 0); we.push(1, 0, 0, 0); });
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  return { pos, nor, uv, jo, we, idx };
}

// ---------------------------------------------------------------- motion

type Q = [number, number, number, number];
const qAxis = (ax: V3, rad: number): Q => { const s = Math.sin(rad / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(rad / 2)]; };
const qMul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const DEG = Math.PI / 180;
interface Pose { rot: Record<string, Q>; pelvisY: number }

/** Arms down to `abductionDeg` from vertical (rest is 50°), swinging `swingDeg` forward/back. */
function arms(pose: Pose, abductionDeg: number, swing: number) {
  for (const [s, k] of SIDES) {
    const down = qAxis([0, 0, 1], -k * (50 - abductionDeg) * DEG);
    const sw = qAxis([1, 0, 0], (k > 0 ? -swing : swing) * DEG);
    pose.rot[`upperArm.${s}`] = qMul(sw, down);
  }
}
/** Two-bone leg IK in the sagittal plane: ankle target (y, z) relative to the floor, hip height from the pelvis. */
function leg(pose: Pose, s: string, ankleY: number, ankleZ: number, hipY: number) {
  const a = 0.42, b = 0.42;
  let dy = ankleY - hipY, dz = ankleZ;
  let L = Math.hypot(dy, dz);
  if (L > a + b - 1e-4) { dy *= (a + b - 1e-4) / L; dz *= (a + b - 1e-4) / L; L = a + b - 1e-4; }
  const alpha = Math.acos((a * a + L * L - b * b) / (2 * a * L));
  const phi = Math.atan2(dz, -dy) + alpha;
  const kneeY = -a * Math.cos(phi), kneeZ = a * Math.sin(phi);
  const psi = Math.atan2(dz - kneeZ, -(dy - kneeY));
  pose.rot[`thigh.${s}`] = qAxis([1, 0, 0], -phi);
  pose.rot[`calf.${s}`] = qAxis([1, 0, 0], -(psi - phi));
  pose.rot[`foot.${s}`] = qAxis([1, 0, 0], psi);
}

function idlePose(t: number, defect: Defect): Pose {
  const p: Pose = { rot: {}, pelvisY: 0.95 - 0.03 + 0.005 * Math.sin(2 * Math.PI * t / 2) };
  arms(p, defect === "hands-in-thighs" ? -2 : 10, 0);
  for (const [s, k] of SIDES) leg(p, s, 0.08, 0, p.pelvisY - 0.03 + 0 * k);
  return p;
}
/** In-place gait: stance feet sweep back at `sweep[s]` m/s, swing feet return forward lifted. */
function gaitPose(t: number, period: number, stance: number, stride: Record<string, number>, lift: number, pelvisY: number, bob: number, swing: number, raise = 0): Pose {
  const p: Pose = { rot: {}, pelvisY: pelvisY + bob * Math.cos(4 * Math.PI * t / period) };
  arms(p, 10, swing * Math.sin(2 * Math.PI * t / period));
  for (const [s] of SIDES) {
    const ph = ((t / period + (s === "r" ? 0.5 : 0)) % 1);
    const half = stride[s];
    let y = 0.08, z: number;
    if (ph < stance) z = half - (2 * half * ph) / stance;
    else { const q = (ph - stance) / (1 - stance); z = -half + 2 * half * q; y += lift * Math.sin(Math.PI * q); }
    leg(p, s, y, z, p.pelvisY - 0.03);
  }
  p.pelvisY += raise; // a stock clip authored with the hips too high: the whole figure floats
  return p;
}

// ---------------------------------------------------------------- PNG and the file

function png(w: number, h: number, rgba: [number, number, number, number]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, "latin1"), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(rgba, y * (w * 4 + 1) + 1 + x * 4);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

export function syntheticFigure(defect: Defect): Buffer {
  const joints = skeleton();
  const jmap = new Map(joints.map((j) => [j.name, j]));
  const jIndex = new Map(joints.map((j, i) => [j.name, i]));
  const mesh = boxMesh(boxes(jmap, defect), jIndex);
  const chunks: Buffer[] = [];
  let offset = 0;
  const json: GltfJson = { asset: { version: "2.0", generator: "bh-asset-toolkit synthetic fixture (test input only)" }, scene: 0, scenes: [{ nodes: [0] }],
    nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [], materials: [], skins: [], animations: [] };
  const view = (data: Buffer, target?: number) => {
    while (offset % 4) { chunks.push(Buffer.alloc(1)); offset++; }
    json.bufferViews!.push({ buffer: 0, byteOffset: offset, byteLength: data.length, ...(target ? { target } : {}) } as never);
    chunks.push(data); offset += data.length;
    return json.bufferViews!.length - 1;
  };
  const acc = (arr: number[], type: string, ctype: number, minmax = false, target?: number) => {
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type]!;
    const buf = ctype === 5126 ? Buffer.from(new Float32Array(arr).buffer) : ctype === 5125 ? Buffer.from(new Uint32Array(arr).buffer) : Buffer.from(new Uint16Array(arr).buffer);
    const a: Record<string, unknown> = { bufferView: view(buf, target), componentType: ctype, count: arr.length / comps, type };
    if (minmax) {
      a.min = Array.from({ length: comps }, (_, c) => Math.min(...arr.filter((_, i) => i % comps === c)));
      a.max = Array.from({ length: comps }, (_, c) => Math.max(...arr.filter((_, i) => i % comps === c)));
    }
    json.accessors!.push(a as never);
    return json.accessors!.length - 1;
  };
  // Nodes: 0 = armature, then joints, then the mesh node.
  json.nodes!.push({ name: "Armature", children: [1] });
  joints.forEach((j) => {
    const parent = j.parent ? jmap.get(j.parent)!.head : [0, 0, 0];
    json.nodes!.push({ name: j.name, translation: sub(j.head, parent as V3), children: [] });
  });
  joints.forEach((j, i) => { if (j.parent) json.nodes![1 + jIndex.get(j.parent)!].children!.push(1 + i); });
  const meshNode = json.nodes!.length;
  json.nodes!.push({ name: "Body", mesh: 0, skin: 0 });
  json.scenes![0].nodes!.push(meshNode);
  for (const n of json.nodes!) if (n.children && !n.children.length) delete n.children;

  const ibm: number[] = [];
  for (const j of joints) ibm.push(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -j.head[0], -j.head[1], -j.head[2], 1);
  json.skins!.push({ joints: joints.map((_, i) => 1 + i), skeleton: 1, inverseBindMatrices: acc(ibm, "MAT4", 5126) });

  const attributes: Record<string, number> = {
    POSITION: acc(mesh.pos, "VEC3", 5126, true, 34962),
    TEXCOORD_0: acc(mesh.uv, "VEC2", 5126, false, 34962),
    JOINTS_0: acc(mesh.jo, "VEC4", 5123, false, 34962),
    WEIGHTS_0: acc(mesh.we, "VEC4", 5126, false, 34962),
  };
  if (defect !== "missing-normals") attributes.NORMAL = acc(mesh.nor, "VEC3", 5126, false, 34962);
  json.meshes!.push({ name: "Body", primitives: [{ attributes, indices: acc(mesh.idx, "SCALAR", 5125, false, 34963), material: 0 }] });

  // Material: base colour, normal and roughness/metallic maps (tiny embedded PNGs); the PBR defect drops the last two.
  const img = (rgba: [number, number, number, number]) => { json.images!.push({ bufferView: view(png(4, 4, rgba)), mimeType: "image/png" }); json.textures!.push({ source: json.images!.length - 1 }); return json.textures!.length - 1; };
  json.images = []; json.textures = [];
  const base = img([150, 120, 100, 255]);
  const mat: Record<string, unknown> = { name: "Skin", pbrMetallicRoughness: { baseColorTexture: { index: base }, metallicFactor: 0, roughnessFactor: 1 } };
  if (defect !== "missing-pbr-maps") {
    mat.normalTexture = { index: img([128, 128, 255, 255]) };
    (mat.pbrMetallicRoughness as Record<string, unknown>).metallicRoughnessTexture = { index: img([0, 200, 0, 255]) };
  }
  json.materials!.push(mat as never);

  // Clips: Idle (4 s), Walk (1 s), Run (0.6 s), sampled at 30 fps.
  const clip = (name: string, duration: number, poseAt: (t: number) => Pose) => {
    const n = Math.round(duration * 30) + 1;
    const times = Array.from({ length: n }, (_, i) => (duration * i) / (n - 1));
    const poses = times.map(poseAt);
    const channels: GltfJson["animations"] extends (infer A)[] | undefined ? A extends { channels: infer C } ? C : never : never = [];
    const samplers: unknown[] = [];
    const input = acc(times, "SCALAR", 5126, true);
    const rotJoints = [...new Set(poses.flatMap((p) => Object.keys(p.rot)))];
    for (const jn of rotJoints) {
      const out = poses.flatMap((p) => p.rot[jn] ?? [0, 0, 0, 1]);
      samplers.push({ input, output: acc(out, "VEC4", 5126), interpolation: "LINEAR" });
      channels.push({ sampler: samplers.length - 1, target: { node: 1 + jIndex.get(jn)!, path: "rotation" } } as never);
    }
    const pel = poses.flatMap((p) => [0, p.pelvisY, 0]);
    samplers.push({ input, output: acc(pel, "VEC3", 5126), interpolation: "LINEAR" });
    channels.push({ sampler: samplers.length - 1, target: { node: 1 + jIndex.get("pelvis")!, path: "translation" } } as never);
    json.animations!.push({ name, channels, samplers });
  };
  clip("Idle", 4, (t) => idlePose(t, defect));
  clip("Walk", 1, (t) => gaitPose(t, 1, 0.6, { l: 0.3, r: 0.3 }, 0.08, 0.92, 0.01, 18, defect === "floating-walk" ? 0.06 : 0));
  const runStride = defect === "skating-run" ? { l: 0.25, r: 0.1 } : { l: 0.2, r: 0.2 };
  clip("Run", 0.6, (t) => gaitPose(t, 0.6, 0.34, runStride, 0.15, 0.9, 0.025, 30));

  const bin = Buffer.concat(chunks);
  json.buffers!.push({ byteLength: bin.length });
  return writeGlb({ json, bin });
}

export const DEFECTS: { defect: Defect; file: string; mustTrip: string[] }[] = [
  { defect: "floating-walk", file: "fixtures/defects/floating-walk.glb", mustTrip: ["MOTION_FLOAT"] },
  { defect: "skating-run", file: "fixtures/defects/skating-run.glb", mustTrip: ["MOTION_SKATE"] },
  { defect: "hands-in-thighs", file: "fixtures/defects/hands-in-thighs.glb", mustTrip: ["IDLE_HANDS_IN_THIGHS"] },
  { defect: "missing-pbr-maps", file: "fixtures/defects/missing-pbr-maps.glb", mustTrip: ["MAT_MISSING_NORMAL_MAP", "MAT_MISSING_ROUGHNESS_MAP"] },
  { defect: "inverted-normals", file: "fixtures/defects/inverted-normals.glb", mustTrip: ["NORMALS_INVERTED"] },
  { defect: "missing-normals", file: "fixtures/defects/missing-normals.glb", mustTrip: ["NORMALS_MISSING"] },
];
export const CLEAN_FIXTURE = "fixtures/synthetic/box-figure.glb";
