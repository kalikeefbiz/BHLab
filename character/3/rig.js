import { heavy, shift } from './profile.js'
// Metres, Y up, +Z forward. Rest rotations are identity in character space.
// The renderer, clip baker and contact tests all consume this same FK evaluator.
import { Vector3, Quaternion, Euler, Matrix4 } from 'three'
import landmarks from './rig.json' with { type: 'json' }
export const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z),
  Q = () => new Quaternion()
export const X = V(1),
  Y = V(0, 1),
  Z = V(0, 0, 1),
  TAU = 2 * Math.PI
export const rot = (x = 0, y = 0, z = 0) => Q().setFromEuler(new Euler(x, y, z, 'YXZ'))
export const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(n, b))
export const mix = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, n) => {
  const x = clamp((n - a) / (b - a))
  return x * x * (3 - 2 * x)
}
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
export const damp = (rate, dt) => -Math.expm1(-rate * dt)
export const sides = [-1, 1],
  suffix = (s) => (s < 0 ? '.R' : '.L')
export const digits = ['index', 'middle', 'ring', 'little']
export const names = Object.keys(landmarks)
export const bind = Object.fromEntries(names.map((n) => [n, V(...landmarks[n][1]).add(V(heavy ? shift(n) : 0))]))
export const parent = (n) => landmarks[n][0]
export const along = (p, d, q) => p.clone().add(d.clone().applyQuaternion(q))
const origin = V(),
  identity = Q(),
  dq = Q(),
  tmp = V()
export class Rig {
  constructor() {
    this.list = []
    this.b = {}
    for (const name of names) {
      const par = this.b[parent(name)]
      const offset = bind[name].clone().sub(par ? bind[par.name] : origin)
      const bone = { name, par, offset, q: Q(), p: V(), local: Q(), length: offset.length() }
      this.list.push(bone)
      this.b[name] = bone
    }
    this.root = V()
    this.morph = new Float32Array(13)
    this.palette = new Float32Array(names.length * 8)
    this.fk()
  }
  update(b) {
    const par = b.par
    b.p.copy(par ? par.p : this.root).add(tmp.copy(b.offset).applyQuaternion(par ? par.q : identity))
    b.q.multiplyQuaternions(par ? par.q : identity, b.local)
    return b
  }
  fk() {
    for (const b of this.list) this.update(b)
  }
  local(name, q) {
    const b = this.b[name]
    b.local.copy(q)
    return this.update(b)
  }
  world(name, q) {
    const b = this.b[name]
    b.local
      .copy(b.par ? b.par.q : identity)
      .invert()
      .multiply(q)
    return this.update(b)
  }
  // Dual quaternion palette with model-space inverse bind applied.
  skin() {
    const a = this.palette
    let i = 0
    for (const b of this.list) {
      const q = b.q
      tmp.copy(bind[b.name]).applyQuaternion(q).sub(b.p).multiplyScalar(-0.5)
      dq.set(tmp.x, tmp.y, tmp.z, 0).multiply(q)
      q.toArray(a, i)
      dq.toArray(a, i + 4)
      i += 8
    }
    return a
  }
  // Exact two-link solution. Reference rotation fixes twist when crossing
  // the pole. Hinge angle is bounded by limiting the endpoint radius.
  solve(a, b, end, goal, pole, reference, maxBend = 2.57, stepLimit = 0) {
    const A = this.b[a],
      B = this.b[b],
      C = this.b[end]
    this.update(A)
    const L = B.length,
      M = C.length + (end.startsWith('twist') ? this.b['hand' + end.slice(-2)].length : 0)
    const dir = goal.clone().sub(A.p),
      raw = dir.length()
    if (raw < 1e-7) dir.copy(Y).negate()
    else dir.divideScalar(raw)
    let d = clamp(raw, Math.sqrt(L * L + M * M + 2 * L * M * Math.cos(maxBend)), L + M - 0.00005)
    // The derivative of acos diverges at full extension. Limit hinge
    // travel in angle space, then recover a reachable endpoint radius.
    // Hard stance contacts opt out so a planted foot keeps its target.
    if (stepLimit) {
      const second = C.offset.clone().applyQuaternion(B.local)
      const before = Math.acos(clamp(B.offset.dot(second) / (L * C.length), -1, 1))
      const desired = Math.acos(clamp((d * d - L * L - M * M) / (2 * L * M), -1, 1))
      const bend = clamp(desired, Math.max(0, before - stepLimit), Math.min(maxBend, before + stepLimit))
      if (bend !== desired) d = Math.sqrt(Math.max(0.0001, L * L + M * M + 2 * L * M * Math.cos(bend)))
    }
    const x = (L * L - M * M + d * d) / (2 * d)
    const perp = pole.clone().addScaledVector(dir, -pole.dot(dir))
    if (perp.lengthSq() < 1e-9) perp.crossVectors(dir, Math.abs(dir.x) < 0.8 ? X : Y)
    if (stepLimit) {
      // Transport the previous bend plane through the current target.
      // A pole crossing otherwise flips the elbow in one simulation tick.
      const previous = B.offset
        .clone()
        .cross(C.offset.clone().applyQuaternion(B.local))
        .applyQuaternion(A.q)
        .cross(dir)
        .negate()
      if (previous.lengthSq() > 0.0002) {
        previous.normalize()
        perp.normalize()
        const arc = Math.atan2(dir.dot(previous.clone().cross(perp)), clamp(previous.dot(perp), -1, 1))
        const limit = stepLimit * 1.12
        if (Math.abs(arc) > limit) perp.copy(previous).applyAxisAngle(dir, Math.sign(arc) * limit)
      }
    }
    const first = dir
      .clone()
      .multiplyScalar(x)
      .addScaledVector(perp.normalize(), Math.sqrt(Math.max(0, L * L - x * x)))
    const second = dir.multiplyScalar(d).sub(first).normalize()
    const rest = B.offset.clone().normalize().applyQuaternion(reference)
    this.world(a, Q().setFromUnitVectors(rest, first.normalize()).multiply(reference))
    this.world(
      b,
      Q().setFromUnitVectors(C.offset.clone().normalize().applyQuaternion(A.q), second).multiply(A.q),
    )
    this.update(C)
    return Math.acos(clamp((d * d - L * L - M * M) / (2 * L * M), -1, 1))
  }
  copy(src) {
    this.root.copy(src.root)
    for (let i = 0; i < this.list.length; i++) this.list[i].local.copy(src.list[i].local)
    this.morph.set(src.morph)
    this.fk()
  }
  // Local quaternion layer. Weight may be static or supplied by a bone mask.
  layer(src, weight, mask = () => 1, additive = false) {
    for (let i = 0; i < this.list.length; i++) {
      const b = this.list[i],
        w = clamp(mask(b.name) * weight)
      if (!w) continue
      const r = src.list[i].local
      if (additive) b.local.multiply(dq.identity().slerp(r, w))
      else b.local.slerp(r, w)
    }
    this.fk()
  }
  pack(a, i = 0) {
    this.root.toArray(a, i)
    i += 3
    for (const b of this.list) {
      b.local.toArray(a, i)
      i += 4
    }
    a.set(this.morph, i)
    return i + 13
  }
  unpack(a, i = 0) {
    this.root.fromArray(a, i)
    i += 3
    for (const b of this.list) {
      b.local.fromArray(a, i).normalize()
      i += 4
    }
    this.morph.set(a.subarray(i, i + 13))
    this.fk()
    return i + 13
  }
}
export const poseSize = 3 + 4 * names.length + 13
// Rotate a bind-space hand so fingers follow 'along' and the dorsal normal
// follows 'out'. The third axis goes to the thumb side on both hands.
export function palm(s, along, out) {
  const y = along.clone().normalize().negate()
  const z = V().crossVectors(out, y).normalize().multiplyScalar(s)
  const x = V().crossVectors(y, z)
  return Q()
    .setFromRotationMatrix(new Matrix4().makeBasis(x, y, z))
    .multiply(rot(0, 0, (-s * Math.PI) / 6))
}
