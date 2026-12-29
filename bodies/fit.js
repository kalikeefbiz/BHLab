// Put any A01 animation on any body type. The motion runs once, on Astra's A01 rig; BodyRig copies the
// joint rotations onto the type's own shoulder and hip width, adds its posture and arm clearance, and
// gives the skinning palette. Each character has its own BodyRig, so different bodies share a scene.
//
//   const body = new BodyRig(typeOf('male-lean'))
//   body.follow(motion.rig)          // every frame, after the motion's tick
//   pose.apply(body, ...)            // optional layers (gun stances) solve on this body's real arms
//   body.skin()                      // palette for hero/deform.js
import { Rig, bind, names, parent, rot, V, Q, clamp, smooth } from '../character/3/rig.js'
import { heavy } from '../character/3/profile.js'
import { shift, shaper } from './shape.js'

const D = Math.PI / 180, sides = [[1, '.L'], [-1, '.R']]
const tmp = V(), dq = Q()
// the widest points of the A01 body in clothes, from thigh to ribs: [x, y, z, bones]
const OUTLINE = [
  [0.181, 0.7, 0.002, [['thigh.L', 1]]], [0.185, 0.8, -0.005, [['thigh.L', 1]]], [0.191, 0.9, -0.011, [['thigh.L', 0.81], ['pelvis', 0.19]]],
  [0.174, 1.0, -0.008, [['pelvis', 0.65], ['lumbar', 0.35]]], [0.15, 1.1, -0.008, [['lumbar', 0.81], ['spine', 0.19]]], [0.151, 1.2, -0.008, [['spine', 0.84], ['chest', 0.16]]],
]

export class BodyRig extends Rig {
  constructor(type) {
    super()
    if (heavy) throw Error('BodyRig needs the A01 motion rig: remove the page-wide H01 setting')
    this.type = type
    // In the fitted pose a narrow frame can bring the shoulder centres
    // in under the shaped caps. Keep all rest coordinates intact for
    // existing clothes and skin weights. Only the clavicle's distal end
    // moves. Both upper and lower arm lengths are unchanged.
    // Clearance includes the dropped sleeve and the garment's ease at
    // the waist. Forearm contact is broader than the knuckles.
    this.sleeve = .114 + .032 * ((type.girth?.forearm ?? 1) - 1) +
      .025 * clamp(((type.torso?.at(-1)?.[2] ?? 1) - 1) / .12) +
      (type.stout ? type.base === 'F01' ? .008 : .055 : 0)
    this.inset = clamp(-type.shoulder * 0.38, 0, 0.011)
    this.upright = 0 // 0..1: straightens a stoop, for aiming
    this.rest = Object.fromEntries(names.map(n => [n, bind[n].clone().add(V(shift(type, n)))]))
    for (const b of this.list) {
      const up = parent(b.name)
      b.offset = this.rest[b.name].clone().sub(up ? this.rest[up] : V())
      b.length = b.offset.length()
    }
    const map = shaper(type)
    this.outline = OUTLINE.map(([x, y, z, inf]) => map([x, y, z], inf, 'denim')[0])
    this.fk()
  }
  follow(src) {
    this.root.copy(src.root)
    for (let i = 0; i < this.list.length; i++) this.list[i].local.copy(src.list[i].local)
    this.morph.set(src.morph)
    const arms = this.type.arms, stoop = this.type.stoop * (1 - 0.7 * this.upright)
    if (stoop) {
      const bend = { lumbar: 3, spine: 7, chest: 9, neck: 11, head: -19 }
      for (const n in bend) this.b[n].local.multiply(rot(bend[n] * stoop * D))
      // arms still hang straight down from the rounded back
      for (const [, side] of sides) this.b['upperArm' + side].local.premultiply(rot(-17 * stoop * D))
    }
    if (arms) for (const [s, side] of sides) {
      this.b['upperArm' + side].local.premultiply(rot(0, 0, s * arms * D))
      this.b['forearm' + side].local.premultiply(rot(0, 0, -s * arms * 0.5 * D))
    }
    if (this.inset) for (const [s, side] of sides) {
      const arm = this.b['upperArm' + side]
      const slide = this.inset
      arm.offset.subVectors(this.rest[arm.name], this.rest['clavicle'+side])
      arm.offset.x -= s * slide
      arm.offset.y -= slide * .58
      arm.offset.z += slide * .36
      arm.length = arm.offset.length()
    }
    this.fk()
    for (const [s, side] of sides) this.clear(s, side)
    return this
  }
  // Swing an arm out just enough that the hand and wrist pass beside this body's hips and stomach.
  clear(s, side) {
    const { pelvis, chest } = this.b, arm = this.b['upperArm' + side]
    const back = pelvis.q.clone().invert(), top = arm.p.y
    for (let pass = 0; pass < 3; pass++) {
      let turn = 0
      for (const [bone, thick] of [['hand', 0.045], ['middle1', 0.045], ['middle3', 0.036], ['thumb3', 0.02], ['twist', this.sleeve*.8], ['forearm', this.sleeve]]) {
        const p = tmp.copy(this.b[bone + side].p).sub(pelvis.p).applyQuaternion(back)
        const row = clamp((p.y + 0.937 - 0.7) * 10, 0, OUTLINE.length - 1), i = Math.min(OUTLINE.length - 2, Math.floor(row))
        const wide = this.outline[i] + (this.outline[i + 1] - this.outline[i]) * (row - i)
        // the trunk is about 26 cm deep; the push fades out in front of and behind it, and above the ribs
        const near = (1 - smooth(0.13, 0.25, Math.abs(p.z + 0.01))) * (1 - smooth(0.2, 0.32, p.y))
        const short = (wide + thick) * near - s * p.x * near
        if (short > 0) turn = Math.max(turn, short / Math.max(0.2, top - this.b[bone + side].p.y))
      }
      if (turn < 0.002) break
      // about the chest's own front-to-back axis
      const axis = V(0, 0, 1).applyQuaternion(chest.q).applyQuaternion(arm.par.q.clone().invert())
      arm.local.premultiply(dq.setFromAxisAngle(axis, s * Math.min(turn, 0.5)))
      this.fk()
    }
  }
  skin() {
    let i = 0
    for (const b of this.list) {
      tmp.copy(this.rest[b.name]).applyQuaternion(b.q).sub(b.p).multiplyScalar(-0.5)
      dq.set(tmp.x, tmp.y, tmp.z, 0).multiply(b.q)
      b.q.toArray(this.palette, i); dq.toArray(this.palette, i + 4)
      i += 8
    }
    return this.palette
  }
}
