// Weapon poses for the MC, layered over Astra's live motion (legs, balance and breathing stay
// the controller's). Rebuilt on the 68-joint body from the Hood Hero body-male-v1 references:
//   low  - pistol carried low at the thigh, muzzle down (RunWeaponLow's arm)
//   one  - one-hand street aim: side-on, gun arm straight out, free fist at the gun-side shoulder
//   two  - two-hand aim at eye level, square-on, support hand cupped under the gun hand
// Changing stance raises or lowers through the low carry, so "gun down" to "gun up" is the
// raise itself. The layer is applied after the controller's tick and undone before the next
// tick, so the controller's own smoothing never sees it.
import * as T from 'three'
import {V, Q, Y, rot, clamp, smooth, wrap, palm} from '../character/3/rig.js'
import {fingers} from '../character/3/grip.js'
import {heavy} from '../character/3/profile.js'

const PI = Math.PI, D = PI / 180
const mix = (a, b, t) => a + (b - a) * t

// one-hand aim: values read from the owner's references (Hood-Hero-Lab BODY_MALE_V1.md §13)
export const ONE_HAND = {pelvis: 34, lumbar: 12, spine: 12, chest: 10, lean: 11, back: 7, neck: -30, head: -34, reach: 0.95, drop: 3,
  // feet in the facing frame (x: character's left, z: forward), metres; toe turn in degrees; pelvis drop
  feet: {R: [-0.2, 0.19, 18], L: [0.25, -0.2, 52]}, drop2: 0.06}

// H01 (heavy) adjustments: the chest and belly are deeper and the arms thicker, so the free fist
// sits further forward and the elbows further out to clear the torso, and the warped neck tips the
// head back, so it is pitched down to keep the eyes on the aim line.
export const STOUT = {fist: 0.27, fistDrop: -0.16, fistIn: 0.07, elbowOut: 1.1, look: 0.28, look2: 0.07, guard: 0.12, drop: 0.025, wide: 0.8}
export const TRIM = {fist: 0.15, fistDrop: -0.10, fistIn: 0, elbowOut: 0.4, look: 0, look2: 0, guard: 0, drop: ONE_HAND.drop2, wide: 1}
export const HEAVY = heavy ? STOUT : TRIM

export const GRIP = {along: 0.085, palm: 0.02, up: 0.008, rake: 0.3, radius: 0.017}

export class Pose {
  // fit: STOUT or TRIM for this character; by default the page's own body (profile.js)
  constructor(fit = HEAVY) {
    this.fit = fit
    this.kind = 'off'        // stance asked for
    this.from = 'off'        // stance being left
    this.u = 1               // 0..1 progress of the change
    this.saved = null
    this.gun = gun()
    this.gun.visible = false
  }
  set(kind) {
    if (kind === this.kind) return
    this.from = this.u < 0.5 ? this.from : this.kind
    this.kind = kind
    this.u = 0
  }
  // weight of a stance at the current moment: raises go through the low carry
  weights(dt) {
    const time = this.kind === 'off' || this.from === 'off' ? 0.35 : 0.55
    this.u = Math.min(1, this.u + dt / time)
    const e = smooth(0, 1, this.u)
    const w = {low: 0, one: 0, two: 0}
    const add = (k, v) => { if (k !== 'off') w[k] += v }
    if (this.from === 'off' || this.kind === 'off' || this.from === 'low' || this.kind === 'low') {
      add(this.from, 1 - e); add(this.kind, e)
    } else {
      // aim to aim: down to the carry and back up
      const dip = Math.sin(PI * e)
      add(this.from, (1 - e) * (1 - dip)); add(this.kind, e * (1 - dip)); w.low += dip
    }
    return w
  }
  apply(rig, dt, t, still = true) {
    const w = this.weights(dt)
    const armed = w.low + w.one + w.two
    this.gun.visible = armed > 0.02 || this.kind !== 'off'
    if (armed < 1e-4) { this.saved = null; return }
    this.saved = rig.list.map(b => b.local.clone())
    this.savedRoot = rig.root.clone()
    const root = rig.b.root
    const f = V(0, 0, 1).applyQuaternion(root.q); f.y = 0; f.normalize()
    const yaw = Math.atan2(f.x, f.z), face = rot(0, yaw, 0)
    const s = -1 // gun hand: right
    // torso: one-hand turns side-on; two-hand leans into the gun
    const k = w.one, k2 = w.two
    const add = (name, q) => { const b = rig.b[name]; b.local.multiply(q) }
    // standing: the one-hand stance plants the feet wide, gun-side foot ahead, knees soft
    const plant = still ? k : 0
    const feet = {}
    if (still) for (const sd of ['L', 'R']) feet[sd] = rig.b['foot.' + sd].p.clone()
    if (plant > 0) {
      rig.root.y -= this.fit.drop * plant
      add('pelvis', rot(0, ONE_HAND.pelvis * D * plant, 0))
    }
    if (still && k2 > 0) rig.root.y -= 0.025 * k2
    const turn = ONE_HAND.pelvis * D * (k - plant)   // moving: the hips follow the legs, the chest takes the turn
    add('lumbar', rot(-0.02 * k2, ONE_HAND.lumbar * D * k + turn * 0.5, 0))
    add('spine', rot(0, turn * 0.5, 0))
    add('spine', rot(0.04 * k2, ONE_HAND.spine * D * k, 0))
    add('chest', rot((-ONE_HAND.back * D) * k + 0.05 * k2, ONE_HAND.chest * D * k, -ONE_HAND.lean * D * k))
    add('neck', rot(0.05 * k2, ONE_HAND.neck * D * k, 0.10 * k))
    add('head', rot((0.08 + this.fit.look2) * k2 + (0.03 + this.fit.look) * k, ONE_HAND.head * D * k, 0.08 * k))
    rig.fk()
    if (still) {
      const ground = rig.root.clone(); ground.y = 0
      for (const sd of ['L', 'R']) {
        const [x, z, toe] = ONE_HAND.feet[sd]
        const spot = ground.clone().add(V(x * this.fit.wide, 0, z * this.fit.wide).applyQuaternion(face)); spot.y = feet[sd].y
        const goal = feet[sd].clone().lerp(spot, plant)
        const heading = face.clone().multiply(rot(0, (sd === 'L' ? 1 : -1) * toe * D * plant, 0))
        const knee = V(0, 0, 1).applyQuaternion(heading).addScaledVector(V(sd === 'L' ? 1 : -1, 0, 0).applyQuaternion(heading), 0.25)
        rig.solve('thigh.' + sd, 'shin.' + sd, 'foot.' + sd, goal, knee, heading, 2.5, 0)
        rig.world('foot.' + sd, rig.b['foot.' + sd].q.clone().slerp(heading, plant))
      }
      rig.fk()
    }
    // the aim line, a little down
    const aim = f.clone().applyAxisAngle(V(f.z, 0, -f.x), ONE_HAND.drop * D).normalize()
    const right = V(-f.z, 0, f.x)            // character's right (-X at rest)
    const sh = rig.b['upperArm.R'].p.clone()
    const L = rig.b['forearm.R'].length + rig.b['twist.R'].length + rig.b['hand.R'].length
    const eye = rig.b.head.p.clone().add(V(0, 0.07, 0))
    // gun hand targets for each stance: wrist position, fingers direction, back of hand
    const low = {
      p: sh.clone().addScaledVector(Y, -0.53).addScaledVector(right, 0.06).addScaledVector(f, 0.09),
      along: Y.clone().negate().addScaledVector(f, 0.55).normalize(),
      out: right.clone(),
    }
    const one = {
      p: sh.clone().addScaledVector(aim, ONE_HAND.reach * L),
      along: aim.clone().addScaledVector(Y, -0.42).normalize(),
      out: right.clone().addScaledVector(Y, 0.55).normalize(),
    }
    const two = {
      p: eye.clone().addScaledVector(f, 0.47).addScaledVector(Y, -0.13).addScaledVector(right, 0.03),
      along: f.clone().addScaledVector(Y, -0.42).normalize(),
      out: right.clone().addScaledVector(Y, 0.55).normalize(),
    }
    const blend = (key) => {
      const v = V()
      for (const [n, g] of [['low', low], ['one', one], ['two', two]]) v.addScaledVector(g[key], w[n] / armed)
      return v
    }
    let wrist = blend('p')
    // the gun's frame: muzzle along the aim (down and forward when carried low), slide up
    // (forward when low). The hand follows the gun: back of the hand on the gun's right side,
    // knuckle line along the raked grip, so the fingers close round it.
    const muzzle = f.clone().multiplyScalar(0.45).addScaledVector(Y, -0.9).normalize().multiplyScalar(w.low)
      .addScaledVector(aim, w.one).addScaledVector(f, w.two).normalize()
    const up = f.clone().multiplyScalar(w.low).addScaledVector(Y, w.one + w.two)
    up.addScaledVector(muzzle, -up.dot(muzzle)).normalize()
    const side = V().crossVectors(up, muzzle.clone().negate())       // gun's right = shooter's right
    const g = up.clone().multiplyScalar(-Math.cos(GRIP.rake)).addScaledVector(muzzle, -Math.sin(GRIP.rake))
    const out = side.clone(), along = V().crossVectors(side, g).normalize()
    const raised = clamp((w.one + w.two) / armed)
    this.arm(rig, s, rig.b['hand.R'].p.clone().lerp(wrist, Math.min(1, armed)), palm(s, along, out),
      V(-0.35 * f.x + right.x, -1 + 0.4 * raised, -0.35 * f.z + right.z), face.clone().multiply(rot(-PI / 2 * raised)).multiply(rot(0, 0, -s * PI / 6)), armed)
    fingers(rig, s, {curl: 0.95, grip: armed, radius: GRIP.radius, time: t, opposition: armed})
    // index finger lies along the frame
    for (let i = 1; i <= 3; i++) rig.local('index' + i + '.R', rot(0, 0, -s * [0, 0.22, 0.18, 0.1][i] * armed))
    const hand = rig.b['hand.R']
    this.gun.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(side, up, muzzle.clone().negate()))
    this.gun.position.copy(hand.p).addScaledVector(along, GRIP.along).addScaledVector(side, -GRIP.palm).addScaledVector(up, GRIP.up)
    // free arm
    const L2 = rig.b['upperArm.L']
    if (w.one > 0) {
      const target = rig.b['upperArm.R'].p.clone().addScaledVector(V(0, 0, 1).applyQuaternion(rig.b.chest.q), this.fit.fist)
        .addScaledVector(Y, this.fit.fistDrop).addScaledVector(V(1, 0, 0).applyQuaternion(rig.b.chest.q), this.fit.fistIn)
      const elbowDown = V(0, -1, 0).addScaledVector(V(1, 0, 0).applyQuaternion(rig.b.chest.q), this.fit.elbowOut)
      const across = target.clone().sub(L2.p).normalize()
      this.arm(rig, 1, target, palm(1, across.clone().addScaledVector(Y, 0.9).normalize(), V(0, 0, 1).applyQuaternion(rig.b.chest.q)),
        elbowDown, face.clone().multiply(rot(0, 0, -PI / 6)), w.one)
      fingers(rig, 1, {curl: mix(0.2, 1, w.one), grip: 0, radius: 0.017, time: t, opposition: w.one})
    }
    if (w.two > 0) {
      const gh = rig.b['hand.R']
      const target = gh.p.clone().addScaledVector(side, -0.045).addScaledVector(up, -0.032).addScaledVector(muzzle, -0.005)
      this.arm(rig, 1, target, palm(1, along.clone().addScaledVector(side, 0.35).addScaledVector(up, -0.2).normalize(), side.clone().negate().addScaledVector(up, -0.75).normalize()),
        V(-right.x * (1 + 4 * this.fit.guard), -1, -right.z * (1 + 4 * this.fit.guard)), face.clone().multiply(rot(-PI / 2)).multiply(rot(0, 0, -PI / 6)), w.two)
      fingers(rig, 1, {curl: 1, grip: w.two, radius: 0.026, time: t, opposition: w.two})
    }
    rig.fk()
  }
  // place one arm: wrist goal, hand orientation, elbow pole, twist reference, weight
  arm(rig, s, goal, orientation, pole, reference, weight) {
    const side = s < 0 ? '.R' : '.L'
    const keep = ['upperArm', 'forearm', 'twist', 'hand'].map(n => rig.b[n + side].local.clone())
    const from = rig.b['hand' + side].p.clone()
    rig.solve('upperArm' + side, 'forearm' + side, 'twist' + side, from.lerp(goal, 1), pole, reference, 2.53, 0)
    const fore = rig.b['forearm' + side].q
    const axis = V(0.5 * s, -Math.sqrt(0.75), 0)
    const rel = fore.clone().invert().multiply(orientation)
    const spin = clamp(wrap(2 * Math.atan2(rel.x * axis.x + rel.y * axis.y, rel.w)), -2.63, 2.63)
    rig.local('twist' + side, new T.Quaternion().setFromAxisAngle(axis, 0.72 * spin))
    const hand = rig.world('hand' + side, orientation)
    const dev = hand.local.angleTo(Q())
    if (dev > 1.54) { hand.local.rotateTowards(Q(), dev - 1.54); rig.update(hand) }
    if (weight < 1) {
      ;['upperArm', 'forearm', 'twist', 'hand'].forEach((n, i) => rig.b[n + side].local.slerp(keep[i], 1 - weight))
    }
    rig.fk()
  }
  // put the controller's pose back before its next tick
  restore(rig) {
    if (!this.saved) return
    rig.list.forEach((b, i) => b.local.copy(this.saved[i]))
    rig.root.copy(this.savedRoot)
    rig.fk()
    this.saved = null
  }
}

// a plain matte pistol, origin at the centre of the grip, muzzle along -Z of the grip frame
function gun() {
  const m = new T.MeshStandardMaterial({color: 0x1b1c1f, roughness: 0.55, metalness: 0.3})
  const g = new T.Group()
  const slide = new T.Mesh(new T.BoxGeometry(0.03, 0.034, 0.19), m)
  slide.position.set(0, 0.062, -0.045)
  const grip = new T.Mesh(new T.BoxGeometry(0.028, 0.11, 0.045), m)
  grip.rotation.x = -GRIP.rake
  const guard = new T.Mesh(new T.BoxGeometry(0.008, 0.008, 0.05), m)
  guard.position.set(0, 0.012, -0.05)
  g.add(slide, grip, guard)
  return g
}
