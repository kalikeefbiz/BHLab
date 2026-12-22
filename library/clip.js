// Library clips: one animation, authored once on Astra's 68 joints, playable on every body in the library.
//
// A clip file (public/library/moves/<id>.json) stores each joint's local rotation per frame and the path of
// the hips. Every body shares the joint names, order and rest rotations, so nothing is retargeted per character.
// ClipLayer lays a clip over the live motion the way hero/pose.js lays the pistol stances:
//
//   motion.tick(dt)  ->  layer.apply(rig, dt)  ->  body fit, pose.apply  ->  draw
//   before the next tick: pose.restore(rig), then layer.restore(rig)
//
// Pure maths with no DOM, so tools/library runs the same code in Node.
import { V, Q, names, clamp, smooth } from '../character/3/rig.js'

export const FORMAT = 'bh-library-clip'
/** Height of the hips over the root joint (character/3/motion.js hips()). */
export const PELVIS = 0.937
const SCALE = 32767

function toBase64(ints) {
  const bytes = new Uint8Array(ints.buffer, ints.byteOffset, ints.byteLength)
  let s = ''
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(s)
}
function fromBase64(text) {
  const s = atob(text), bytes = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i)
  return new Int16Array(bytes.buffer)
}

/** Pack frames of `{ hips: Vector3, q: Quaternion[] (one per joint, in rig order) }` into a clip file. */
export function encode({ id, fps, loop, frames, ...rest }) {
  const moving = names.map((_, j) => j).filter((j) => frames.some((f) => f.q[j].angleTo(Q()) > 1e-3))
  const ints = new Int16Array(frames.length * moving.length * 4)
  moving.forEach((j, k) => {
    let last = null
    frames.forEach((f, i) => {
      const q = f.q[j].clone().normalize()
      if (last && last.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w) // neighbours on the same side, so they blend the short way
      last = q
      ;[q.x, q.y, q.z, q.w].forEach((n, c) => (ints[(i * moving.length + k) * 4 + c] = Math.round(n * SCALE)))
    })
  })
  return {
    format: FORMAT, version: 1, id, skeleton: 'astra-68', fps, frames: frames.length, loop: Boolean(loop), ...rest,
    joints: moving.map((j) => names[j]),
    hips: frames.flatMap((f) => f.hips.toArray().map((n) => +n.toFixed(4))),
    rotations: toBase64(ints),
  }
}

/** What is wrong with a clip file, in words. Empty when it can be played. */
export function clipProblems(c) {
  if (c?.format !== FORMAT || c.version !== 1) return [`not a ${FORMAT} version 1 file`]
  const out = []
  if (c.skeleton !== 'astra-68') out.push(`unknown skeleton ${c.skeleton}`)
  if (!(c.fps > 0) || !(c.frames > 1)) out.push('needs a frame rate and at least two frames')
  for (const j of c.joints) if (!names.includes(j)) out.push(`unknown joint ${j}`)
  if (c.hips.length !== c.frames * 3) out.push('hips do not match the frame count')
  if (fromBase64(c.rotations).length !== c.frames * c.joints.length * 4) out.push('rotations do not match the frame count')
  return out
}

export class Clip {
  constructor(data) {
    const wrong = clipProblems(data)
    if (wrong.length) throw Error(`${data?.id ?? 'clip'}: ${wrong.join('; ')}`)
    Object.assign(this, data)
    this.data = fromBase64(data.rotations)
    this.duration = (data.frames - 1) / data.fps
    this.slot = names.map((n) => data.joints.indexOf(n))
  }
  /** The hips and every joint's local rotation at `t` seconds, written into `out`. */
  sample(t, out = { hips: V(), q: names.map(() => Q()) }) {
    const at = clamp(t, 0, this.duration) * this.fps
    const i = Math.min(Math.floor(at), this.frames - 2), u = at - i, n = this.joints.length
    out.hips.fromArray(this.hips, i * 3).lerp(tmp.fromArray(this.hips, i * 3 + 3), u)
    this.slot.forEach((k, j) => {
      if (k < 0) return out.q[j].identity()
      out.q[j].fromArray(this.data, (i * n + k) * 4).normalize()
        .slerp(next.fromArray(this.data, ((i + 1) * n + k) * 4).normalize(), u)
    })
    return out
  }
}
const tmp = V(), next = Q()

/** Muscle and crease shapes for the pose the rig is in, as the live motion drives them. */
export function correctives(rig, weight = 1) {
  const set = (i, v) => (rig.morph[i] += (v - rig.morph[i]) * weight)
  const angle = (n) => 2 * Math.acos(clamp(Math.abs(rig.b[n].local.w)))
  for (const [side, m] of [['.L', 1], ['.R', 7]]) {
    const elbow = angle('forearm' + side), knee = angle('shin' + side)
    set(m, smooth(0.33, 2.45, elbow) * 0.65)
    set(m + 1, smooth(0.45, 2.4, elbow))
    set(m + 2, smooth(0.35, 2.2, knee))
    set(m + 3, clamp(0.2 + smooth(0.22, 1.88, knee) * 0.7))
    set(m + 4, smooth(0.67, 2.34, angle('upperArm' + side)))
    set(m + 5, smooth(0.56, 1.96, angle('thigh' + side)))
  }
}

export class ClipLayer {
  clip = null
  t = 0
  weight = 0
  leaving = false
  saved = null
  pose = { hips: V(), q: names.map(() => Q()) }
  /** Start a clip. A one-shot fades back to the live motion by itself; a loop runs until stop(). */
  play(clip, { fade = 0.25, hold = false } = {}) {
    Object.assign(this, { clip, t: 0, fade, hold, leaving: false })
  }
  stop() { this.leaving = true }
  get playing() { return Boolean(this.clip) }
  get done() { return Boolean(this.clip) && !this.clip.loop && this.t >= this.clip.duration }

  /** `at` is the ground point under the character and `yaw` its heading; the clip plays from there. */
  apply(rig, dt, at, yaw = 0) {
    const c = this.clip
    if (!c) return
    this.t += dt
    if (c.loop) this.t %= c.duration
    else if (this.t > c.duration - this.fade && !this.hold) this.leaving = true
    const step = this.fade > 0 ? dt / this.fade : 1
    this.weight = clamp(this.weight + (this.leaving ? -step : step))
    if (this.leaving && this.weight === 0) { this.clip = null; return }
    const w = smooth(0, 1, this.weight)
    this.saved = { q: rig.list.map((b) => b.local.clone()), root: rig.root.clone(), morph: rig.morph.slice() }
    const p = c.sample(this.t, this.pose)
    const turn = Q().setFromAxisAngle(V(0, 1), yaw)
    // The root joint sits under the hips, so blend the hips themselves and hang the root from them.
    const up = V(0, PELVIS), hips = up.clone().applyQuaternion(rig.b.root.local).add(rig.root)
    hips.lerp(p.hips.clone().applyQuaternion(turn).add(at), w)
    rig.list.forEach((b, i) => {
      const goal = i === 0 ? turn.clone().multiply(p.q[0]) : p.q[i]
      b.local.slerp(goal, w)
    })
    rig.root.copy(hips).sub(up.applyQuaternion(rig.b.root.local))
    rig.fk()
    correctives(rig, w)
  }
  /** Put the live motion's own pose back before its next tick. */
  restore(rig) {
    if (!this.saved) return
    rig.list.forEach((b, i) => b.local.copy(this.saved.q[i]))
    rig.root.copy(this.saved.root)
    rig.morph.set(this.saved.morph)
    rig.fk()
    this.saved = null
  }
}
