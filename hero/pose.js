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

// Retain the old fist values for clients that read the exported profiles.
// The actual off-hand targets below use the fitted rib and palm dimensions.
// The heavier figure needs extra head pitch and a wider elbow plane.
export const STOUT = {fist: 0.27, fistDrop: -0.16, fistIn: 0.07, elbowOut: 1.1, look: 0.28, look2: 0.07, guard: 0.12, drop: 0.025, wide: 0.8}
export const TRIM = {fist: 0.15, fistDrop: -0.10, fistIn: 0, elbowOut: 0.4, look: 0, look2: 0, guard: 0, drop: ONE_HAND.drop2, wide: 1}
export const HEAVY = heavy ? STOUT : TRIM

export const GRIP = {along: 0.085, palm: 0.02, up: 0.008, rake: 0.3, radius: 0.017}

// Calibrated on the sculpted hand surfaces. Columns are hand scale,
// wrist XYZ in millimetres in the prop frame, hand direction (inward,
// down), palm slope, and the independent index through little finger
// flexions plus thumb opposition. A support palm cups the underside of
// the other hand. Its thumb stays outside the opposing knuckles.
const support = [
  [.855, 73.79,-64,1.66,.478,.378,1.913,.329,.360,.542,.638,0],
  [.900, 73.63,-64,.16,.468,.376,1.940,.320,.332,.530,.625,0],
  [1,78.36,-68.65,-5.72,.565,.382,2.300,.304,.409,.476,.632,0],
  [1.08,75.61,-71.84,-6.85,.460,.296,1.752,.239,.253,.467,.550,.028],
]
function handFit(type) {
  const size = (type?.girth?.hand ?? 1) * (type?.base === 'F01' ? 0.9 : 1)
  let i = 1
  while (i < support.length - 1 && support[i][0] < size) i++
  const a = support[i-1], b = support[i]
  const t = clamp((size - a[0]) / (b[0] - a[0]))
  return a.map((value,k) => mix(value,b[k],t))
}

// Reserve the longer of the two shoulder-to-wrist reaches. Pull both
// targets back together, so the support hand cannot slip when the chest
// twists away from the prop on a running stride.
function reachLimit(rig, side, target, f) {
  const delta = target.clone().sub(rig.b['upperArm' + side].p)
  const arm = rig.b['forearm' + side].length + rig.b['twist' + side].length + rig.b['hand' + side].length - 0.007
  const d = delta.dot(f)
  return Math.max(0, d - Math.sqrt(Math.max(0, arm * arm - delta.lengthSq() + d * d)))
}

export class Pose {
  // fit: STOUT or TRIM for this character; by default the page's own body (profile.js)
  constructor(fit = HEAVY) {
    this.fit = fit
    this.kind = 'off'        // stance asked for
    this.source = {low:0,one:0,two:0}
    this.duration = .35
    this.dip = 0
    this.u = 1               // 0..1 progress of the change
    this.saved = null
    this.rest = false        // true: a relaxed stand when there is no gun out (relax), instead of arms held off a wide body
    this.calm = 0            // 0..1 how far into it
    this.gun = gun()
    this.gun.visible = false
  }
  set(kind) {
    if (kind === this.kind) return
    // Restart from the actual mixture, including interrupted raises.
    // A change of support passes through low carry only while switching
    // between two different raised stances.
    this.source = this.weights(0)
    const { low, one, two } = this.source
    const opposite = kind === 'one' ? two : kind === 'two' ? one : 0
    this.dip = opposite > .001 ? .46 * Math.sqrt(opposite) : 0
    this.duration = this.dip ? .38 / (1 - this.dip)
      : kind === 'off' || low + one + two < .995 ? .35 : .48
    this.kind = kind
    this.u = 0
  }
  weights(dt) {
    this.u = Math.min(1, this.u + dt / this.duration)
    const orig = this.source
    const first = this.u < this.dip
    const start = this.dip && !first ? {low:1,one:0,two:0} : orig
    const goal = first ? 'low' : this.kind
    const e = first ? smooth(0,this.dip,this.u) : smooth(this.dip,1,this.u)
    return {
      low: mix(start.low, +(goal === 'low'), e),
      one: mix(start.one, +(goal === 'one'), e),
      two: mix(start.two, +(goal === 'two'), e),
    }
  }
  // Blend each phalanx from the underlying authored or walking pose.
  handLayer(rig, side, weight) {
    if (weight >= 1) return
    for (let i = 0; i < rig.list.length; i++) {
      const b = rig.list[i]
      if (b.name.endsWith(side) && /^(thumb|index|middle|ring|little)/.test(b.name))
        b.local.slerp(this.saved[i], 1 - weight)
    }
  }
  apply(rig, dt, t, still = true) {
    const w = this.weights(dt)
    const armed = w.low + w.one + w.two
    this.gun.visible = armed > 0.02 || this.kind !== 'off'
    this.calm = clamp(this.calm + (this.rest && still && armed < .02 ? dt : -2 * dt) / .7)
    this.saved = null
    if (this.calm > 0) this.relax(rig, t, smooth(0, 1, this.calm))
    if (armed < 1e-4) return
    this.saved ||= rig.list.map(b => b.local.clone())   // a gun comes up out of the relaxed stand as that fades
    if (!this.calm) this.savedRoot = rig.root.clone()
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
    // The free shoulder comes forward with a cross-body reach.
    add('clavicle.L', rot(0, -.128 * k, .016 * k))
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
    const type = rig.type || this.build
    if (this.lastType !== type || !this.cup) {
      this.lastType = type
      this.cup = handFit(type)
    }
    const [, dx, dy, dz, across, dip, tilt, index, middle, ring, little, thumb] = this.cup
    if (k2 > 0) {
      const other = two.p.clone().addScaledVector(right, -dx * .001).addScaledVector(Y, dy * .001).addScaledVector(f, dz * .001)
      two.p.addScaledVector(f, -Math.max(reachLimit(rig, '.R', two.p, f), reachLimit(rig, '.L', other, f)))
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
    // Aim the *elbow* around the ribs. An offset to the fist alone
    // leaves the forearm cutting a chord through the sweatshirt.
    if (w.one > 0) {
      const chest = rig.b.chest
      const full = this.fit.guard > 0
      const female = type?.base === 'F01'
      const depth = type?.torso?.at(-1)?.[2] ?? 1
      const front = full ? (female ? .388 : .345) : (female ? .30 : .229) + .226 * (depth - 1)
      const x = full ? (female ? .048 : -.049) : -.092
      const y = full ? (female ? .012 : -.046) : -.022
      const target = V(x,y,front).applyQuaternion(chest.q).add(chest.p)
      const pole = V(full ? (female ? 1.05 : .53) : .34, -1, full ? 1.65 : female ? 1.42 : 1.05).applyQuaternion(chest.q)
      const line = V(-1,.57,.01).applyQuaternion(chest.q)
      this.arm(rig, 1, target, palm(1,line,V(0,0,1).applyQuaternion(chest.q)),
        pole, chest.q.clone().multiply(rot(0,0,-PI/6)), w.one)
      fingers(rig, 1, {curl:mix(.24,.91,w.one),grip:0,radius:.017,time:t,opposition:w.one})
    }
    if (w.two > 0) {
      const target = hand.p.clone().addScaledVector(side,-dx*.001).addScaledVector(up,dy*.001).addScaledVector(muzzle,dz*.001)
      const line = muzzle.clone().addScaledVector(side,across).addScaledVector(up,-dip)
      const outward = side.clone().negate().addScaledVector(up,-tilt)
      this.arm(rig, 1, target, palm(1,line,outward),
        V(-right.x*(1+4*this.fit.guard),-1,-right.z*(1+4*this.fit.guard)), face.clone().multiply(rot(-PI/2)).multiply(rot(0,0,-PI/6)),w.two)
      const individual = [index,middle,ring,little,thumb].map((v,i)=>mix(i===4?.08:.24,v,w.two))
      fingers(rig,1,{curl:0,grip:0,radius:.026,time:t,individual})
    }
    this.handLayer(rig, '.R', armed)
    if (k+k2 > 0) this.handLayer(rig, '.L', k+k2)
    // Carry the elbow around the outside of the ribs on the way
    // between rest and the support contacts. Zero at both endpoints.
    const raisedLeft = k + k2
    if (raisedLeft > 0 && raisedLeft < 1) {
      const arc = smooth(0, .215, raisedLeft) * (1 - smooth(.52, .96, raisedLeft))
      const arm = rig.b['upperArm.L']
      const shoulder = arm.par.q
      const lift = shoulder.clone().invert().multiply(rig.b.chest.q)
      const extra = this.fit.guard > 0 ? .13 : 0
      const bend = rot(-(.36 + extra) * arc, 0, (.37 + extra) * arc)
      arm.local.premultiply(lift.clone().multiply(bend).multiply(lift.invert()))
    }
    rig.fk()
  }
  // Standing easy: weight on one leg and slowly over to the other, shoulders down, elbows a little bent, the
  // forearms resting in front of the hips with the backs of the hands turned forward. Feet stay where they are.
  relax(rig, t, w) {
    this.saved = rig.list.map(b => b.local.clone())
    this.savedRoot = rig.root.clone()
    const f = V(0, 0, 1).applyQuaternion(rig.b.root.q); f.y = 0; f.normalize()
    const left = V(f.z, 0, -f.x), face = rot(0, Math.atan2(f.x, f.z), 0)
    const feet = {}
    for (const sd of ['.L', '.R']) feet[sd] = { p: rig.b['foot' + sd].p.clone(), q: rig.b['foot' + sd].q.clone() }
    const over = Math.sin(t * .42), lean = (.55 + .45 * Math.tanh(2.2 * over)) * w      // rests on one side, then drifts across
    const add = (name, q) => rig.b[name].local.multiply(q)
    rig.root.addScaledVector(left, .034 * lean - .006 * w); rig.root.y -= .006 * w
    add('pelvis', rot(0, .05 * lean, -.045 * lean))
    add('lumbar', rot(0, 0, .03 * lean)); add('chest', rot(.025 * w, -.03 * lean, .03 * lean))
    add('neck', rot(.02 * w, 0, -.015 * lean)); add('head', rot(-.02 * w, .07 * Math.sin(t * .31 + 1) * w, -.02 * lean))
    for (const [s, sd] of [[1, '.L'], [-1, '.R']]) add('clavicle' + sd, rot(0, 0, -s * .05 * w))
    rig.fk()
    for (const [s, sd] of [[1, '.L'], [-1, '.R']]) {
      const heading = feet[sd].q, knee = V(0, 0, 1).applyQuaternion(face).addScaledVector(left, s * .25)
      rig.solve('thigh' + sd, 'shin' + sd, 'foot' + sd, feet[sd].p, knee, face.clone().multiply(rot(0, s * .2, 0)), 2.5, 0)
      rig.world('foot' + sd, heading)
    }
    rig.fk()
    for (const [s, sd] of [[1, '.L'], [-1, '.R']]) {
      const b = rig.b, sh = b['upperArm' + sd].p, out = left.clone().multiplyScalar(s), breath = .004 * Math.sin(t * 1.37 + s)
      const reach = b['forearm' + sd].length + b['twist' + sd].length + b['hand' + sd].length, [side, fore, bend] = this.easy[sd]
      const goal = sh.clone().add(V().addScaledVector(out, side).addScaledVector(Y, -1).addScaledVector(f, fore + breath).normalize().multiplyScalar(reach * bend))
      const along = Y.clone().negate().addScaledVector(out, -.16).addScaledVector(f, .2).normalize()
      this.arm(rig, s, sh.clone().add(goal.sub(sh)), palm(s, along, out.clone().addScaledVector(f, .75).normalize()), out.clone().multiplyScalar(.55).addScaledVector(f, -1), face, w)
      fingers(rig, s, { curl: .3, grip: 0, radius: GRIP.radius, time: t })
    }
    rig.fk()
  }
  easy = { '.L': [.075, .34, .95], '.R': [.10, .27, .965] }   // out, forward (for 1 down), and how straight the arm hangs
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
