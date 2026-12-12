// Somatic analytic inverse kinematics: two-bone limbs with a pole, and frame-to-frame rotations used to turn
// world-space limb directions into segment orientations relative to the bind pose.

import { Q, V3, clamp } from "../math";

const _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3(), _e = new V3(), _f = new V3();
const _q1 = new Q(), _q2 = new Q();

/** Orthonormal frame quaternion with Y along dir and Z as close as possible to fwd. */
export function frameFrom(dir: V3, fwd: V3, out: Q) {
  const y = _a.copy(dir).normalize();
  const z = _b.copy(fwd).addScaled(y, -fwd.dot(y));
  if (z.lenSq() < 1e-8) z.set(0, 0, 1).addScaled(y, -y.z);
  z.normalize();
  const x = _c.crossVectors(y, z);
  return out.setFromBasis(x, y, z);
}

/**
 * Rotation R with R*bindDir = newDir whose twist keeps bindFwd mapped as near newFwd as possible.
 * This is how a segment's bind orientation (identity) becomes its posed world orientation.
 */
export function segmentRotation(bindDir: V3, bindFwd: V3, newDir: V3, newFwd: V3, out: Q) {
  frameFrom(bindDir, bindFwd, _q1);
  frameFrom(newDir, newFwd, _q2);
  return out.mulQ(_q2, _q1.conj());
}

export interface TwoBoneResult { mid: V3; end: V3; reach: number; }

/**
 * Two-bone IK: root at a, lengths l1, l2, goal g, pole direction (where the middle joint should point).
 * Writes the middle joint position and the reachable end; returns how stretched the chain is (0..1+).
 */
export function twoBone(a: V3, l1: number, l2: number, g: V3, pole: V3, outMid: V3, outEnd: V3) {
  const d = _d.subVectors(g, a);
  let dist = d.len();
  const reach = dist / (l1 + l2);
  dist = clamp(dist, Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.9995);
  const u = d.normalize();
  const cosA = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  const v = _e.copy(pole).addScaled(u, -pole.dot(u));
  if (v.lenSq() < 1e-8) v.set(0, 0, 1).addScaled(u, -u.z);
  v.normalize();
  outMid.copy(a).addScaled(u, l1 * cosA).addScaled(v, l1 * sinA);
  outEnd.copy(a).addScaled(u, dist);
  _f.copy(v);
  return reach;
}
