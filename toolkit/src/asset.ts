// Builds one subject headlessly: the model under a calibration wrapper, its clips by role, its drawn meshes
// classed, and every vertex assigned to the humanoid role whose joint dominates it.
//
// dressEmbedded, bindToBody and the mesh classifier are copied from BHLab src/labs/character/subject.ts and
// src/labs/character/measure.ts (BH Lab commit 199e047) and adapted for Node; the toolkit imports nothing from
// BH Lab's src/.
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { loadFile, loadShared, type LoadedFile } from "./load.ts";
import { loadSpec, mapRoles, type HumanoidSpec, type RoleMapping } from "./profile.ts";
import type { Subject } from "./subject.ts";

export type MeshClass = "body" | "head" | "garment" | "prop" | "whole";
export interface MeshInfo {
  mesh: THREE.Mesh;
  name: string;
  cls: MeshClass;
  skinned: boolean;
  drawn: boolean;
  meshIndex: number | null;
  primitiveIndex: number | null;
  vertexCount: number;
  triangles: number;
  /** Role whose joint dominates each vertex ("" when none). */
  vertexRole: string[];
  materialIndex: number | null;
}
export interface ClipBinding {
  role: string;
  required: boolean;
  clip: THREE.AnimationClip | null;
  source: string;
  missing?: string;
  unboundTracks: string[];
}
export interface BuiltAsset {
  subject: Subject;
  file: LoadedFile;
  spec: HumanoidSpec;
  mapping: RoleMapping;
  gltf: GLTF;
  /** Calibration wrapper: identity for the source, the sidecar's stack for a calibrated view. */
  root: THREE.Group;
  nodeObj: Map<number, THREE.Object3D>;
  roleObj: (role: string) => THREE.Object3D | null;
  meshes: MeshInfo[];
  clips: ClipBinding[];
  notes: string[];
}

/** Copied from BHLab src/labs/character/subject.ts (dressEmbedded): every garment on, covered skin hidden. */
function dressEmbedded(model: THREE.Object3D, key: string): boolean {
  const raw = model.userData?.[key];
  if (!raw) return false;
  const w = (typeof raw === "string" ? JSON.parse(raw) : raw) as { covers?: Record<string, string[]>; meshes?: Record<string, string> };
  const on = Object.keys(w.meshes ?? {});
  const covered = new Set(on.flatMap((g) => w.covers?.[g] ?? []));
  for (const node of Object.values(w.meshes ?? {})) { const o = model.getObjectByName(node); if (o) o.visible = true; }
  model.traverse((o) => { if (o.name.startsWith("Body_")) o.visible = !covered.has(o.name.slice(5)); });
  return true;
}
/** Copied from BHLab src/labs/character/subject.ts (bindToBody): binds a part to a body's bones by name. */
function bindToBody(body: THREE.SkinnedMesh, part: THREE.SkinnedMesh): boolean {
  const live = new Map(body.skeleton.bones.map((b) => [b.name, b]));
  const bones = part.skeleton.bones.map((b) => live.get(b.name));
  if (!body.parent || bones.some((b) => !b)) return false;
  const bindMatrix = part.bindMatrix.clone();
  body.parent.add(part);
  part.bind(new THREE.Skeleton(bones as THREE.Bone[], part.skeleton.boneInverses), bindMatrix);
  return true;
}
export const shown = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };

/** Adapted from BHLab src/labs/character/measure.ts (classify): wardrobe and glTF extras first, then names. */
function classify(model: THREE.Object3D, mesh: THREE.Object3D, wardrobe: Set<string>, hidden: Set<string>, skinnedCount: number): MeshClass {
  for (let p: THREE.Object3D | null = mesh; p; p = p.parent) {
    if (hidden.has(p.name)) return "prop";
    if (p.userData?.garment || wardrobe.has(p.name)) return "garment";
  }
  if (!(mesh as THREE.SkinnedMesh).isSkinnedMesh) return "prop";
  for (let p: THREE.Object3D | null = mesh; p && p !== model.parent; p = p.parent) {
    if (p.userData?.MhObjectType === "Basemesh" || /^Body_|_Body$|^Body(Game)?\b/.test(p.name)) return "body";
  }
  for (let p: THREE.Object3D | null = mesh; p && p !== model.parent; p = p.parent) if (/head|hair/i.test(p.name)) return "head";
  return skinnedCount === 1 ? "whole" : "body";
}

function wardrobeMeshes(model: THREE.Object3D, key?: string): Set<string> {
  const out = new Set<string>();
  const raw = key ? model.userData?.[key] : undefined;
  if (raw) {
    const w = (typeof raw === "string" ? JSON.parse(raw) : raw) as { meshes?: Record<string, string> };
    for (const n of Object.values(w.meshes ?? {})) out.add(n);
  }
  return out;
}

function sanitizeNodeName(n: string) { return THREE.PropertyBinding.sanitizeNodeName(n); }

export async function buildAsset(subject: Subject, opts: { modelPath?: string; spec?: HumanoidSpec } = {}): Promise<BuiltAsset> {
  const spec = opts.spec ?? loadSpec();
  const file = await loadFile(opts.modelPath ?? subject.model);
  const gltf = file.gltf;
  const notes: string[] = [];
  const mapping = mapRoles(file.glb.json, spec);
  const scene = gltf.scene;

  const nodeObj = new Map<number, THREE.Object3D>();
  scene.traverse((o) => {
    const a = gltf.parser.associations.get(o as THREE.Mesh);
    if (a && typeof a.nodes === "number" && !nodeObj.has(a.nodes)) nodeObj.set(a.nodes, o);
  });
  const roleObj = (role: string) => (mapping.roles[role] !== undefined ? nodeObj.get(mapping.roles[role]) ?? null : null);

  if (subject.wardrobeKey) {
    if (!dressEmbedded(scene, subject.wardrobeKey)) notes.push(`wardrobe key "${subject.wardrobeKey}" not found in the scene extras; meshes drawn as exported`);
  }
  const hidden = new Set(subject.hiddenNodes ?? []);
  for (const n of hidden) {
    const o = scene.getObjectByName(n) ?? scene.getObjectByName(sanitizeNodeName(n));
    if (o) o.visible = false; else notes.push(`hidden node "${n}" not found`);
  }
  if (subject.head) {
    const head = await loadFile(subject.head.file);
    let body: THREE.SkinnedMesh | undefined, part: THREE.SkinnedMesh | undefined;
    scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh && !body) body = o as THREE.SkinnedMesh; });
    head.gltf.scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh && !part) part = o as THREE.SkinnedMesh; });
    if (body && part && bindToBody(body, part)) { part.name = subject.head.meshName ?? "head"; part.userData.bhHead = true; }
    else notes.push(`head ${subject.head.file.replace(/^.*\//, "")} did not bind to the body's skeleton by bone name`);
  }

  const root = new THREE.Group();
  root.name = "bh_calibration";
  root.add(scene);
  root.updateMatrixWorld(true);

  // Bone → role: the nearest mapped ancestor-or-self.
  const nodeRole = new Map<THREE.Object3D, string>();
  for (const [role, idx] of Object.entries(mapping.roles)) {
    if (role === "root") continue;
    const o = nodeObj.get(idx); if (o) nodeRole.set(o, role);
  }
  const spineNodes = new Set(mapping.spineChain);
  scene.traverse((o) => { if (!nodeRole.has(o) && spineNodes.has(o.name)) nodeRole.set(o, "spine"); });
  // three.js sanitises names; map the chain by association too.
  for (const [idx, o] of nodeObj) if (!nodeRole.has(o) && mapping.spineChain.includes(file.glb.json.nodes?.[idx]?.name ?? "\u0000")) nodeRole.set(o, "spine");
  const roleOfBone = (b: THREE.Object3D | undefined): string => {
    for (let p: THREE.Object3D | null | undefined = b; p; p = p.parent) { const r = nodeRole.get(p); if (r) return r; }
    return "";
  };

  const wardrobe = wardrobeMeshes(scene, subject.wardrobeKey);
  let skinnedCount = 0;
  scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh && shown(o)) skinnedCount++; });
  const meshes: MeshInfo[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const skinned = !!(mesh as THREE.SkinnedMesh).isSkinnedMesh;
    const a = gltf.parser.associations.get(mesh);
    const g = mesh.geometry;
    const count = g.attributes.position.count;
    const vertexRole: string[] = new Array(count).fill("");
    if (skinned) {
      const sk = (mesh as THREE.SkinnedMesh).skeleton, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
      const boneRole = sk.bones.map((b) => roleOfBone(b));
      for (let i = 0; i < count; i++) {
        let best = -1, bw = 0;
        for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
        vertexRole[i] = best >= 0 ? boneRole[best] ?? "" : "";
      }
    }
    const matAssoc = gltf.parser.associations.get(mesh.material as THREE.Material);
    meshes.push({
      mesh, name: mesh.name || mesh.parent?.name || "mesh",
      cls: mesh.userData.bhHead ? "head" : classify(scene, mesh, wardrobe, hidden, skinnedCount),
      skinned, drawn: shown(mesh),
      meshIndex: a?.meshes ?? null, primitiveIndex: (a as { primitives?: number } | undefined)?.primitives ?? null,
      vertexCount: count, triangles: Math.floor((g.index ? g.index.count : count) / 3),
      vertexRole, materialIndex: matAssoc?.materials ?? null,
    });
  });

  // Clips by role: a declared source, else the specification's accepted names in the model file.
  const clips: ClipBinding[] = [];
  const targetNames = new Set<string>();
  scene.traverse((o) => targetNames.add(o.name));
  for (const [role, def] of Object.entries(spec.clips.roles)) {
    const declared = subject.clips?.[role];
    let clip: THREE.AnimationClip | null = null, source: string, missing: string | undefined;
    if (declared) {
      const lib = declared.file === subject.model ? file : await loadShared(declared.file).catch(() => null);
      const fname = declared.file.replace(/^.*\//, "");
      source = `${fname}${declared.name ? `#${declared.name}` : " (first animation)"}`;
      if (!lib) missing = `${role}: file ${fname} could not be read`;
      else {
        clip = declared.name ? lib.gltf.animations.find((c) => c.name === declared.name) ?? null : lib.gltf.animations[0] ?? null;
        if (!clip) missing = `${role}: ${declared.name ? `no animation named "${declared.name}"` : "no animation"} in ${fname}`;
      }
    } else {
      source = `model#${def.acceptedNames.join("|")}`;
      clip = gltf.animations.find((c) => def.acceptedNames.includes(c.name)) ?? null;
      if (!clip) missing = `${role}: no animation named ${def.acceptedNames.map((n) => `"${n}"`).join(" or ")} in the model`;
    }
    const unboundTracks = clip ? [...new Set(clip.tracks.map((t) => THREE.PropertyBinding.parseTrackName(t.name).nodeName))].filter((n) => !targetNames.has(n)) : [];
    clips.push({ role, required: def.required, clip, source, missing, unboundTracks });
  }
  return { subject, file, spec, mapping, gltf, root, nodeObj, roleObj, meshes, clips, notes };
}

// ---------------------------------------------------------------- sampling helpers

const tmp = new THREE.Vector3();
/** World position of a vertex as three.js draws it (skinning included). */
export function vertexWorld(m: MeshInfo, i: number, out = new THREE.Vector3()) {
  m.mesh.getVertexPosition(i, out);
  return out.applyMatrix4(m.mesh.matrixWorld);
}
export function worldOf(o: THREE.Object3D, out = new THREE.Vector3()) { return o.getWorldPosition(out); }

/** Drawn, non-prop meshes (what stands on the floor). */
export const figureMeshes = (a: BuiltAsset) => a.meshes.filter((m) => m.drawn && m.cls !== "prop");

/** Lowest and highest drawn vertex (y) over the figure, and the lowest vertex of the given roles. */
export function verticalExtent(a: BuiltAsset, roles?: Set<string>, stride = 1) {
  let minY = Infinity, maxY = -Infinity, minRoleY = Infinity;
  for (const m of figureMeshes(a)) {
    for (let i = 0; i < m.vertexCount; i += stride) {
      vertexWorld(m, i, tmp);
      if (tmp.y < minY) minY = tmp.y;
      if (tmp.y > maxY) maxY = tmp.y;
      if (roles && roles.has(m.vertexRole[i]) && tmp.y < minRoleY) minRoleY = tmp.y;
    }
  }
  return { minY, maxY, minRoleY };
}

/** Plays a clip on the asset and calls fn at n evenly spaced times across it. Leaves the asset at rest. */
export function sampleClip(a: BuiltAsset, clip: THREE.AnimationClip, fps: number, fn: (t: number, frame: number) => void) {
  const mixer = new THREE.AnimationMixer(a.gltf.scene);
  const warn = console.warn; console.warn = () => {};
  const action = mixer.clipAction(clip);
  console.warn = warn;
  // Play once and hold the last frame, so t = duration samples the final key rather than wrapping to t = 0.
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const n = Math.max(30, Math.round(clip.duration * fps));
  for (let f = 0; f <= n; f++) {
    const t = (clip.duration * f) / n;
    mixer.setTime(t);
    a.root.updateMatrixWorld(true);
    fn(t, f);
  }
  action.stop();
  mixer.uncacheRoot(a.gltf.scene);
  resetPose(a);
}

const restCache = new WeakMap<BuiltAsset, { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 }[]>();
export function captureRest(a: BuiltAsset) {
  const list: { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 }[] = [];
  a.gltf.scene.traverse((o) => list.push({ o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() }));
  restCache.set(a, list);
}
export function resetPose(a: BuiltAsset) {
  for (const r of restCache.get(a) ?? []) { r.o.position.copy(r.p); r.o.quaternion.copy(r.q); r.o.scale.copy(r.s); }
  a.root.updateMatrixWorld(true);
}
