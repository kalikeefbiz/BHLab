// bh-asset calibrate: scale, ground, yaw and pivot, computed from the source and written as a declarative
// stack in a sidecar. The source file is never written; a derived copy is built from the stack by wrapping
// every scene root in one transform node, and re-inspected to prove the calibration held.
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { readGlb, sha256, writeGlb, type GltfJson } from "./glb.ts";
import { TOOLKIT_ID, TOOLKIT_VERSION } from "./version.ts";
import { ankleMidpoint, facingYaw, FOOT_ROLES, round, type Inspection } from "./inspect.ts";
import { verticalExtent, type BuiltAsset } from "./asset.ts";

export type Correction =
  | { op: "scale"; value: number; reason: string }
  | { op: "yaw"; degrees: number; reason: string }
  | { op: "pivot"; x: number; z: number; reason: string }
  | { op: "groundOffset"; y: number; reason: string }
  | { op: "materialOverrides"; entries: { material: string; set: Record<string, unknown> }[] }
  | { op: "optimizationProfile"; id: string | null };

export interface Sidecar {
  format: "bh-asset-sidecar";
  version: 1;
  sourceHash: string;
  source: string;
  stack: Correction[];
  provenance: { toolkitVersion: string; tool: string; createdAt: string; subject: string; targetHeightM: number | null; inputs: Record<string, unknown> };
  derived?: { path: string; hash: string };
}

/** Computes the calibration stack from the source at rest. Order: scale, yaw, then pivot and ground in the calibrated frame. */
export function computeCalibration(a: BuiltAsset, ins: Inspection, targetHeightM: number | undefined, createdAt: string): Sidecar {
  const H = ins.standingHeightM;
  const scale = targetHeightM ? targetHeightM / H : 1;
  const yaw = facingYaw(a);
  const yawDeg = yaw === null ? 0 : -yaw;
  // Apply scale and yaw to a temporary wrapper to read pivot and ground in that frame.
  const r = a.root;
  const saved = { s: r.scale.clone(), q: r.quaternion.clone(), p: r.position.clone() };
  r.scale.setScalar(scale);
  r.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(yawDeg));
  r.position.set(0, 0, 0);
  r.updateMatrixWorld(true);
  const piv = ankleMidpoint(a);
  const ext = verticalExtent(a, FOOT_ROLES);
  r.scale.copy(saved.s); r.quaternion.copy(saved.q); r.position.copy(saved.p); r.updateMatrixWorld(true);
  const groundFrom = Number.isFinite(ext.minRoleY) ? ext.minRoleY : ext.minY;
  const stack: Correction[] = [
    { op: "scale", value: scale, reason: targetHeightM ? `standing height ${round(H)} m → target ${targetHeightM} m` : "no target height declared: not scaled" },
    { op: "yaw", degrees: yawDeg, reason: yaw === null ? "facing not measurable (thigh roles missing): not turned" : `faces ${round(yaw, 2)}° from +Z (hip line)` },
    { op: "pivot", x: piv ? -piv.x : 0, z: piv ? -piv.z : 0, reason: piv ? "ankle midpoint to the origin" : "ankle roles missing: pivot left as authored" },
    { op: "groundOffset", y: -groundFrom, reason: Number.isFinite(ext.minRoleY) ? "lowest foot vertex at rest to y = 0" : "no foot-dominated vertices: lowest drawn vertex to y = 0" },
    { op: "materialOverrides", entries: [] },
    { op: "optimizationProfile", id: null },
  ];
  return {
    format: "bh-asset-sidecar", version: 1, sourceHash: a.file.hash, source: a.file.path.replace(/^.*\//, ""), stack,
    provenance: { toolkitVersion: TOOLKIT_VERSION, tool: TOOLKIT_ID, createdAt, subject: a.subject.id, targetHeightM: targetHeightM ?? null,
      inputs: { standingHeightM: H, facingYawDeg: yaw, method: "bh-asset calibrate (automatic, no manual step)" } },
  };
}

/** The single transform the stack describes: T(pivot, ground) · R(yaw) · S(scale). */
export function stackMatrix(stack: Correction[]) {
  const get = <K extends Correction["op"]>(op: K) => stack.find((c) => c.op === op) as Extract<Correction, { op: K }> | undefined;
  const s = get("scale")?.value ?? 1, yaw = get("yaw")?.degrees ?? 0, p = get("pivot"), g = get("groundOffset");
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(yaw));
  return { translation: [p?.x ?? 0, g?.y ?? 0, p?.z ?? 0], rotation: [q.x, q.y, q.z, q.w], scale: [s, s, s] };
}

/** Builds the derived GLB from the source bytes and the stack. Buffers are copied untouched. */
export function buildDerived(sourcePath: string, sidecar: Sidecar): Buffer {
  const buf = readFileSync(sourcePath);
  if (sha256(buf) !== sidecar.sourceHash) throw new Error(`source hash ${sha256(buf)} does not match the sidecar's ${sidecar.sourceHash}`);
  const glb = readGlb(buf);
  const json: GltfJson = structuredClone(glb.json);
  for (const c of sidecar.stack) {
    if (c.op === "materialOverrides" && c.entries.length) throw new Error("materialOverrides are defined in the schema but not applied in M2");
    if (c.op === "optimizationProfile" && c.id) throw new Error("optimization profiles are out of scope until a later milestone");
  }
  const m = stackMatrix(sidecar.stack);
  const sceneIdx = json.scene ?? 0;
  const scene = json.scenes?.[sceneIdx];
  if (!scene) throw new Error("the file has no scene to calibrate");
  json.nodes ??= [];
  const wrapper = json.nodes.length;
  json.nodes.push({ name: "bh_calibration", children: [...(scene.nodes ?? [])], translation: m.translation, rotation: m.rotation, scale: m.scale,
    extras: { bhAsset: { sidecarSourceHash: sidecar.sourceHash, toolkitVersion: sidecar.provenance.toolkitVersion } } });
  // Every scene that shared these roots gets the wrapper (normally one scene).
  for (const sc of json.scenes ?? []) if (sc === scene) sc.nodes = [wrapper];
  json.asset = { ...json.asset, generator: `${json.asset.generator ?? "unknown"} + ${TOOLKIT_ID} calibrate` };
  json.extras = { ...(json.extras ?? {}), bhAsset: { derivedFrom: sidecar.sourceHash, toolkitVersion: sidecar.provenance.toolkitVersion } };
  return writeGlb({ json, bin: glb.bin });
}

export interface HoldResult { heightErrRel: number | null; groundErrM: number; yawErrDeg: number | null; pivotErrM: number | null }
/** Compares the derived copy's inspection with what the stack asked for. */
export function calibrationHeld(derived: Inspection, sidecar: Sidecar): HoldResult {
  const target = sidecar.provenance.targetHeightM;
  return {
    heightErrRel: target ? Math.abs(derived.standingHeightM - target) / target : null,
    groundErrM: Math.abs(derived.lowestFootVertex.restY ?? derived.boundsY.min),
    yawErrDeg: derived.facing.yawDeg === null ? null : Math.abs(derived.facing.yawDeg),
    pivotErrM: derived.pivot ? Math.hypot(derived.pivot.x, derived.pivot.z) : null,
  };
}
