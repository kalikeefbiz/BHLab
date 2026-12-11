// Character subjects: what a project's manifest says about one character, and how BH Lab builds it.
//
// The build reproduces the presentation the owning game gives the character at rest, generically:
//   - one GLB scene, scaled so its bounds stand `heightM` tall, turned by `yawOffset`;
//   - an optional modular head bound to the body's bones by name, and an optional KTX2 skin texture;
//   - an embedded wardrobe (a userData key naming garment meshes and the body regions they cover) dressed
//     in full, with the covered skin hidden so it can't show through;
//   - `hiddenNodes` (hand props the game keeps away until gameplay draws them) hidden;
//   - clips that are a whole file (first animation) or a named animation inside one ("x.glb#Walk"),
//     optionally retargeted from a canonical skeleton profile onto this body's proportions;
//   - an optional mannequin colour that replaces every material (a stand-in nobody mistakes for final art).
// Every file goes through the loader the caller passes in, so the lab sees exactly what was downloaded.
//
// Contract and examples: docs/INTEGRATION.md. Hood Hero's export: scripts/export-hood-hero-manifest.mjs.
import * as THREE from "three";
import type { GLTF, GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { SubjectBase } from "../../providers/manifest";
import { restPoseOf, retargetClip, type SkeletonSpec } from "./retarget";

export type ClipRole = "idle" | "walk" | "run" | "stop" | "turnL" | "turnR";

export interface CharacterSubject extends SubjectBase {
  /** Rigged model (GLB), relative to the manifest's assetBase. */
  model: string;
  /** The clip the project plays for each role: "file.glb" (its first animation) or "file.glb#Name". */
  clips: Partial<Record<ClipRole, string>>;
  /** More files whose animations the lab should list (actions, armed loops). */
  clipLibraries?: string[];
  /** Standing height in metres: the model is scaled to it. */
  heightM: number;
  /** Clips are authored on this skeleton profile (manifest `skeletons`): retarget them onto the body. */
  retarget?: string;
  /** Modular head GLB on the same skeleton. */
  head?: string;
  /** Name given to the bound head mesh (it appears in readouts). Default "head". */
  headMeshName?: string;
  /** KTX2 base-colour texture that replaces the body's. */
  skin?: string;
  /** "#rrggbb": replace every material with this flat colour. */
  mannequin?: string;
  /** Extra yaw (radians) if the model's forward isn't +Z. */
  yawOffset?: number;
  /** Node names to hide (props the project keeps away at rest). */
  hiddenNodes?: string[];
  /** userData key of an embedded wardrobe ({ meshes: {garment: node}, covers: {garment: [region]} }). */
  embeddedWardrobe?: string;
  /** A localStorage key an earlier tool kept this subject's verdicts under, read when BH Lab has none. */
  legacyReviewKey?: string;
}

export function characterSubjectProblems(s: CharacterSubject): string[] {
  const p: string[] = [];
  if (typeof s.model !== "string" || !s.model) p.push("model missing");
  if (!s.clips || typeof s.clips !== "object") p.push("clips must be an object (it may be empty)");
  if (!(s.heightM > 0.2 && s.heightM < 5)) p.push("heightM must be a height in metres");
  if (s.mannequin && !/^#[0-9a-f]{6}$/i.test(s.mannequin)) p.push("mannequin must be #rrggbb");
  return p;
}

/** Dresses a model carrying its own wardrobe: every garment on, the skin it covers hidden. */
export function dressEmbedded(model: THREE.Object3D, key: string): string[] | null {
  const raw = model.userData?.[key];
  if (!raw) return null;
  const w = (typeof raw === "string" ? JSON.parse(raw) : raw) as { covers: Record<string, string[]>; meshes: Record<string, string> };
  const on = Object.keys(w.meshes);
  const covered = new Set(on.flatMap((g) => w.covers[g] ?? []));
  for (const node of Object.values(w.meshes)) { const o = model.getObjectByName(node); if (o) o.visible = true; }
  model.traverse((o) => { if (o.name.startsWith("Body_")) o.visible = !covered.has(o.name.slice(5)); });
  return on;
}

export function firstSkinned(root: THREE.Object3D) {
  let found: THREE.SkinnedMesh | undefined;
  root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && !found) found = m; });
  return found;
}

/** Binds a part (a head) on the same skeleton to a body's live bones, by bone name. */
export function bindToBody(body: THREE.SkinnedMesh, part: THREE.SkinnedMesh) {
  const live = new Map(body.skeleton.bones.map((b) => [b.name, b]));
  const bones = part.skeleton.bones.map((b) => live.get(b.name));
  if (!body.parent || bones.some((b) => !b)) return false;
  const bindMatrix = part.bindMatrix.clone();
  body.parent.add(part);
  // Meshopt's position decode lives in the part's inverse binds: keep them with the live bones.
  part.bind(new THREE.Skeleton(bones as THREE.Bone[], part.skeleton.boneInverses), bindMatrix);
  part.frustumCulled = false;
  part.castShadow = true;
  return true;
}

export interface BuiltCharacter {
  /** Root group placed in the scene. */
  root: THREE.Group;
  /** The scaled, dressed model under root (what the lab measures). */
  model: THREE.Object3D;
  /** Every file loaded, by absolute URL, in load order. */
  files: Map<string, GLTF>;
  /** The retarget function for clips (identity without a skeleton profile). */
  fit(c: THREE.AnimationClip): THREE.AnimationClip;
  /** Notes on how the build differs from the subject's description (a head that didn't bind, …). */
  warnings: string[];
}

export async function buildCharacter(
  s: CharacterSubject,
  loader: GLTFLoader,
  asset: (p: string) => string,
  skeleton: SkeletonSpec | null,
): Promise<BuiltCharacter> {
  const files = new Map<string, GLTF>();
  const pending = new Map<string, Promise<GLTF>>();
  const warnings: string[] = [];
  const file = (path: string) => {
    const u = asset(path);
    if (!pending.has(u)) pending.set(u, loader.loadAsync(u).then((g) => { files.set(u, g); return g; }));
    return pending.get(u)!;
  };
  const ktx2 = (loader as GLTFLoader & { ktx2Loader?: { loadAsync(u: string): Promise<THREE.Texture> } }).ktx2Loader;
  const clipFiles = [...Object.values(s.clips), ...(s.clipLibraries ?? [])].filter(Boolean).map((r) => r!.split("#")[0]);
  const [g, headFile, skinTex] = await Promise.all([
    file(s.model),
    s.head ? file(s.head) : null,
    s.skin && ktx2 ? ktx2.loadAsync(asset(s.skin)).catch(() => { warnings.push("skin texture failed to load"); return null; }) : null,
    ...clipFiles.map(file),
  ]);
  const model = g.scene;
  if (s.embeddedWardrobe) dressEmbedded(model, s.embeddedWardrobe);
  const body = firstSkinned(model);
  if (body && headFile) {
    const head = firstSkinned(headFile.scene);
    if (head && bindToBody(body, head)) head.name = s.headMeshName ?? "head"; else warnings.push("head did not bind to the body's skeleton");
  }
  if (body && skinTex) {
    skinTex.flipY = false; // glTF texture convention
    skinTex.colorSpace = THREE.SRGBColorSpace;
    const mat = body.material as THREE.MeshStandardMaterial;
    mat.map = skinTex;
    mat.needsUpdate = true;
  }
  model.updateMatrixWorld(true);
  const rest = s.retarget && skeleton ? restPoseOf(model) : null;
  if (s.retarget && !skeleton) warnings.push(`skeleton profile "${s.retarget}" unavailable: clips play unretargeted`);
  const grey = s.mannequin ? new THREE.MeshStandardMaterial({ color: new THREE.Color(s.mannequin), roughness: 0.65, metalness: 0.05 }) : null;
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = true;
    m.frustumCulled = false; // skinned bounds don't follow the animation
    if (grey) m.material = grey;
  });
  const box = new THREE.Box3().setFromObject(model);
  model.scale.multiplyScalar(s.heightM / Math.max(0.01, box.max.y - box.min.y));
  model.rotation.y = s.yawOffset ?? 0;
  for (const n of s.hiddenNodes ?? []) { const o = model.getObjectByName(n); if (o) o.visible = false; }
  // root > tilt > model, as a game avatar nests it (the tilt carries a lean; here it stays level).
  const root = new THREE.Group(), tilt = new THREE.Group();
  root.name = "subject";
  tilt.add(model); root.add(tilt);
  return {
    root, model, files, warnings,
    fit: (c) => (rest && skeleton ? retargetClip(c, rest, skeleton) : c),
  };
}
