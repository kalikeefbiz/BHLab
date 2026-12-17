// bh-asset inspect: what the asset is, measured. No verdicts here; checks live in audit.ts.
import * as THREE from "three";
import { imageSize, textureImage, type GltfJson } from "./glb.ts";
import { captureRest, figureMeshes, sampleClip, verticalExtent, vertexWorld, worldOf, type BuiltAsset, type MeshClass } from "./asset.ts";

export const FOOT_ROLES = new Set(["foot.l", "foot.r", "toes.l", "toes.r"]);

export interface MaterialFacts {
  index: number; name: string; drawn: boolean;
  baseColor: boolean; normal: boolean; metallicRoughness: boolean; occlusion: boolean; emissive: boolean;
  textures: { channel: string; image: number | null; width: number | null; height: number | null; mimeType: string | null }[];
}
export interface Inspection {
  hash: string;
  roleMapping: BuiltAsset["mapping"];
  standingHeightM: number;
  boundsY: { min: number; max: number };
  lowestFootVertex: { restY: number | null; idleY: number | null; idleNote?: string };
  facing: { yawDeg: number | null; method: string };
  pivot: { x: number; z: number; method: string } | null;
  segments: Record<string, number | null>;
  segmentRatios: Record<string, number | null>;
  meshes: { name: string; class: MeshClass; skinned: boolean; drawn: boolean; vertices: number; triangles: number; material: string | null; morphTargets: number }[];
  triangles: { drawn: number; total: number };
  materials: MaterialFacts[];
  textures: { image: number; width: number | null; height: number | null; mimeType: string | null }[];
  bones: number;
  morphTargets: number;
  clips: { present: { name: string; duration: number }[]; roles: { role: string; source: string; found: boolean; duration: number | null; missing?: string; unboundTracks: string[] }[] };
  notes: string[];
}

const v = new THREE.Vector3(), w = new THREE.Vector3();
const dist = (a: THREE.Object3D | null, b: THREE.Object3D | null) => (a && b ? worldOf(a, v).distanceTo(worldOf(b, w)) : null);

/** Facing from the hips: the character's left (+X when facing +Z) crossed with up gives forward. */
export function facingYaw(a: BuiltAsset): number | null {
  const l = a.roleObj("thigh.l"), r = a.roleObj("thigh.r");
  if (!l || !r) return null;
  const lat = worldOf(l, new THREE.Vector3()).sub(worldOf(r, new THREE.Vector3()));
  const fwd = new THREE.Vector3().crossVectors(lat, new THREE.Vector3(0, 1, 0));
  fwd.y = 0;
  if (fwd.lengthSq() < 1e-10) return null;
  fwd.normalize();
  return THREE.MathUtils.radToDeg(Math.atan2(fwd.x, fwd.z));
}
/** Pivot: midpoint of the ankles on the floor plane. */
export function ankleMidpoint(a: BuiltAsset): { x: number; z: number } | null {
  const l = a.roleObj("foot.l"), r = a.roleObj("foot.r");
  if (!l || !r) return null;
  const p = worldOf(l, new THREE.Vector3()).add(worldOf(r, new THREE.Vector3())).multiplyScalar(0.5);
  return { x: p.x, z: p.z };
}

export function materialFacts(json: GltfJson, glb: BuiltAsset["file"]["glb"], drawnMaterials: Set<number>): MaterialFacts[] {
  return (json.materials ?? []).map((m, index) => {
    const pbr = m.pbrMetallicRoughness ?? {};
    const chans: [string, { index: number } | undefined][] = [
      ["baseColor", pbr.baseColorTexture], ["metallicRoughness", pbr.metallicRoughnessTexture], ["normal", m.normalTexture],
      ["occlusion", m.occlusionTexture], ["emissive", m.emissiveTexture],
    ];
    const textures = chans.filter(([, t]) => t).map(([channel, t]) => {
      const image = textureImage(json, t!.index) ?? null;
      const size = image !== null ? imageSize(glb, image) : null;
      return { channel, image, width: size?.width ?? null, height: size?.height ?? null, mimeType: size?.mimeType ?? json.images?.[image ?? -1]?.mimeType ?? null };
    });
    return { index, name: m.name ?? `material ${index}`, drawn: drawnMaterials.has(index),
      baseColor: !!pbr.baseColorTexture, normal: !!m.normalTexture, metallicRoughness: !!pbr.metallicRoughnessTexture,
      occlusion: !!m.occlusionTexture, emissive: !!m.emissiveTexture, textures };
  });
}

export function inspect(a: BuiltAsset): Inspection {
  captureRest(a);
  a.root.updateMatrixWorld(true);
  const json = a.file.glb.json;
  const ext = verticalExtent(a, FOOT_ROLES);
  const H = ext.maxY - ext.minY;
  const idle = a.clips.find((c) => c.role === "idle");
  let idleY: number | null = null, idleNote: string | undefined;
  if (idle?.clip) {
    const footVerts = figureMeshes(a).flatMap((m) => m.vertexRole.map((r, i) => (FOOT_ROLES.has(r) ? i : -1)).filter((i) => i >= 0).map((i) => [m, i] as const));
    let lo = Infinity;
    sampleClip(a, idle.clip, 15, () => { for (const [m, i] of footVerts) { const y = vertexWorld(m, i, v).y; if (y < lo) lo = y; } });
    idleY = footVerts.length ? lo : null;
    if (!footVerts.length) idleNote = "no vertices are dominated by a foot joint";
  } else idleNote = idle?.missing ?? "idle clip role not defined";

  const R = (r: string) => a.roleObj(r);
  const segments: Record<string, number | null> = {
    thigh: avg(dist(R("thigh.l"), R("calf.l")), dist(R("thigh.r"), R("calf.r"))),
    calf: avg(dist(R("calf.l"), R("foot.l")), dist(R("calf.r"), R("foot.r"))),
    upperArm: avg(dist(R("upperArm.l"), R("forearm.l")), dist(R("upperArm.r"), R("forearm.r"))),
    forearm: avg(dist(R("forearm.l"), R("hand.l")), dist(R("forearm.r"), R("hand.r"))),
    shoulderWidth: dist(R("upperArm.l"), R("upperArm.r")),
    hipWidth: dist(R("thigh.l"), R("thigh.r")),
  };
  const segmentRatios = Object.fromEntries(Object.entries(segments).map(([k, x]) => [k, x === null || !(H > 0) ? null : x / H]));

  const drawnMats = new Set(a.meshes.filter((m) => m.drawn && m.materialIndex !== null).map((m) => m.materialIndex!));
  const materials = materialFacts(json, a.file.glb, drawnMats);
  const morphTargets = (json.meshes ?? []).reduce((n, m) => n + Math.max(0, ...m.primitives.map((p) => p.targets?.length ?? 0)), 0);
  const yaw = facingYaw(a), piv = ankleMidpoint(a);
  return {
    hash: a.file.hash,
    roleMapping: a.mapping,
    standingHeightM: H,
    boundsY: { min: ext.minY, max: ext.maxY },
    lowestFootVertex: { restY: Number.isFinite(ext.minRoleY) ? ext.minRoleY : null, idleY, ...(idleNote ? { idleNote } : {}) },
    facing: { yawDeg: yaw, method: "hip line (thigh.l − thigh.r) × up; +Z is forward" },
    pivot: piv && { ...piv, method: "midpoint of the ankle joints (foot.l, foot.r) at rest" },
    segments, segmentRatios,
    meshes: a.meshes.map((m) => ({ name: m.name, class: m.cls, skinned: m.skinned, drawn: m.drawn, vertices: m.vertexCount, triangles: m.triangles,
      material: m.materialIndex !== null ? json.materials?.[m.materialIndex]?.name ?? `material ${m.materialIndex}` : null,
      morphTargets: Object.values(m.mesh.geometry.morphAttributes)[0]?.length ?? 0 })),
    triangles: { drawn: a.meshes.filter((m) => m.drawn).reduce((n, m) => n + m.triangles, 0), total: a.meshes.reduce((n, m) => n + m.triangles, 0) },
    materials,
    textures: (json.images ?? []).map((_, i) => { const s = imageSize(a.file.glb, i); return { image: i, width: s?.width ?? null, height: s?.height ?? null, mimeType: s?.mimeType ?? json.images?.[i].mimeType ?? null }; }),
    bones: a.mapping.jointCount,
    morphTargets,
    clips: {
      present: a.gltf.animations.map((c) => ({ name: c.name, duration: round(c.duration, 3) })),
      roles: a.clips.map((c) => ({ role: c.role, source: c.source, found: !!c.clip, duration: c.clip ? round(c.clip.duration, 3) : null, ...(c.missing ? { missing: c.missing } : {}), unboundTracks: c.unboundTracks })),
    },
    notes: a.notes,
  };
}
function avg(a: number | null, b: number | null) { return a === null || b === null ? (a ?? b) : (a + b) / 2; }
export const round = (x: number, d = 4) => Math.round(x * 10 ** d) / 10 ** d;
