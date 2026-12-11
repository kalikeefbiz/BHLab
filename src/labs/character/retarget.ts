// Plays a clip authored on a canonical skeleton profile on another compliant character. Ported unchanged
// from Hood Hero (src/strip/skeleton/humanoidRetarget.ts), where the profile is its humanoid v1 standard;
// any project can supply its own profile in its manifest's `skeletons`.
//
// - Rotation tracks transfer as the change from the canonical rest, in the parent's frame:
//   q_target = q_clip · rest_canonical⁻¹ · rest_target. Identical rests give the clip unchanged.
// - Translation tracks are offsets from the canonical rest: p_target = rest_target + (p_clip − rest_canonical).
//   So a clip never forces Body V1's bone lengths onto another body. The pelvis offset is also
//   scaled by the pelvis-height ratio, so bob and crouch fit the body (ground speed scales by the same factor).
// - Scale tracks pass through. Tracks for bones the target lacks are dropped.
import * as THREE from "three";

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number]; // x, y, z, w (glTF order)
/** A skeleton profile: the canonical rest of each bone (the subset of Hood Hero's SkeletonSpec retargeting reads). */
export interface SkeletonSpec {
  id: string;
  bones: { name: string; parent: string | null; restRotation: Quat; restTranslation: Vec3 }[];
}

export interface RestPose { t: Vec3; q: Quat }

/** Rest transforms of a loaded character's bones, by name (call before any clip has played). */
export function restPoseOf(root: THREE.Object3D): Map<string, RestPose> {
  const out = new Map<string, RestPose>();
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) out.set(o.name, { t: o.position.toArray() as Vec3, q: o.quaternion.toArray() as Quat });
  });
  return out;
}

/** The pelvis-height ratio target / canonical: scales a locomotion clip's ground speed too. */
export function bodyScale(target: Map<string, RestPose>, spec: SkeletonSpec): number {
  const c = spec.bones.find((b) => b.name === "pelvis")!.restTranslation, t = target.get("pelvis")?.t;
  return t ? Math.hypot(...t) / Math.hypot(...c) : 1;
}

export function retargetClip(clip: THREE.AnimationClip, target: Map<string, RestPose>, spec: SkeletonSpec): THREE.AnimationClip {
  const canon = new Map(spec.bones.map((b) => [b.name, b]));
  const k = bodyScale(target, spec);
  const q = new THREE.Quaternion(), rc = new THREE.Quaternion(), rt = new THREE.Quaternion();
  const tracks: THREE.KeyframeTrack[] = [];
  for (const tr of clip.tracks) {
    const { nodeName, propertyName } = THREE.PropertyBinding.parseTrackName(tr.name);
    const tb = target.get(nodeName); const cb = canon.get(nodeName);
    if (!tb) continue;                                         // the target has no such bone
    if (!cb || propertyName === "scale") { tracks.push(tr.clone()); continue; }   // auxiliary bone, or scale
    const v = Float32Array.from(tr.values as ArrayLike<number>);
    if (propertyName === "quaternion") {
      rc.fromArray(cb.restRotation).invert(); rt.fromArray(tb.q);
      for (let i = 0; i < v.length; i += 4) q.fromArray(v, i).multiply(rc).multiply(rt).normalize().toArray(v, i);
      tracks.push(new THREE.QuaternionKeyframeTrack(tr.name, tr.times, v));
    } else if (propertyName === "position") {
      const s = nodeName === "pelvis" ? k : 1;
      for (let i = 0; i < v.length; i += 3)
        for (let a = 0; a < 3; a++) v[i + a] = tb.t[a] + (v[i + a] - cb.restTranslation[a]) * s;
      tracks.push(new THREE.VectorKeyframeTrack(tr.name, tr.times, v));
    } else tracks.push(tr.clone());
  }
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}
