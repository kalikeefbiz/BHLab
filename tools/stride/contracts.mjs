// Exercise the live controller. Saved takes document an observation and
// cannot stand in for evaluating the next revision of the solver.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { V } from '../../character/3/rig.js'
import { StreetMotion } from '../../character/3/motion.js'
import { Pose, STOUT, TRIM } from '../../hero/pose.js'
import { TYPES } from '../../bodies/types.js'
import { BodyRig } from '../../bodies/fit.js'
import { Rig } from '../../character/3/rig.js'

const rad = 180 / Math.PI
function within(label, value, lo, hi) {
  assert.ok(value >= lo && value <= hi, label + ' = ' + value + ' outside [' + lo + ', ' + hi + ']')
}

function straight(hz, speed) {
  const m = new StreetMotion()
  const b = m.rig.b
  m.bound = m.world.radius = 1e6
  const strikes = [],
    previous = [],
    flex = [],
    roll = []
  let air = 0,
    drift = 0,
    front = 0,
    rear = 0,
    fold = 0,
    carry = 0,
    yaw = 0,
    tilt = 0
  for (let i = -2 * hz; i < 4 * hz; ++i) {
    m.tick(1 / hz, { move: V(0, 0, 1), speed })
    if (i < 0) continue
    const fwd = V(0, 0, 1).applyQuaternion(b.chest.q)
    yaw = Math.max(yaw, Math.abs(rad * Math.atan2(fwd.x, fwd.z)))
    tilt += rad * Math.atan2(-fwd.y, fwd.z)
    if (m.gait.feet.every((f) => !f.lock)) ++air
    for (const [j, side] of ['.R', '.L'].entries()) {
      const foot = m.gait.feet[j]
      const hip = b['thigh' + side].p,
        knee = b['shin' + side].p,
        ankle = b['foot' + side]
      const thigh = rad * Math.atan2(knee.z - hip.z, hip.y - knee.y)
      if (foot.swing) {
        fold = Math.max(fold, rad * knee.clone().sub(hip).angleTo(ankle.p.clone().sub(knee)))
        if (thigh > 45) carry = Math.max(carry, ankle.p.y)
      }
      front = Math.max(front, thigh)
      rear = Math.max(rear, -thigh)
      const ray = V(0, 0, 1).applyQuaternion(ankle.q)
      const pitch = rad * Math.atan2(ray.y, ray.z)
      const old = previous[j]
      const heel = foot.rock < -0.00001
      const toe = b['toe' + side]
      const anchor = heel
        ? V(0, -0.081, -0.074).applyQuaternion(ankle.q).add(ankle.p)
        : V(0, -0.028, 0).applyQuaternion(toe.q).add(toe.p)
      if (old && foot.lock) {
        if (!old.lock) {
          strikes.push(i)
          within('landing pitch', pitch, 10, 23)
          within('track width', Math.abs(2 * foot.p.x), 0.067, 0.134)
        } else if (heel === old.heel) {
          drift = Math.max(drift, Math.hypot(old.anchor.x - anchor.x, old.anchor.z - anchor.z))
        }
        if (Math.abs(ankle.p.z - hip.z) < 0.046) {
          flex.push(rad * knee.clone().sub(hip).angleTo(ankle.p.clone().sub(knee)))
        }
      } else if (old?.lock) roll.push(-old.pitch)
      previous[j] = { lock: foot.lock, anchor, heel, pitch }
    }
  }
  assert.ok(strikes.length >= 6)
  const cadence = (hz * (strikes.length - 1)) / (strikes.at(-1) - strikes[0])
  const median = (a) => a.sort((a, b) => a - b)[Math.floor(a.length / 2)]
  within('loaded pivot drift (metres per tick)', drift, 0, 0.0003)
  if (speed <= 1.6) {
    assert.equal(air, 0, 'walking needs at least one loaded sole')
    within('passing knee', median(flex), 4, 14)
    within('forward thigh', front, 20, 35)
    within('chest yaw', yaw, 4, 11)
    within('walking cadence', cadence, speed === 1.6 ? 1.99 : 1.68, speed === 1.6 ? 2.13 : 2.08)
    within('toe departure', median(roll), speed === 1.6 ? 31 : 16, 48)
  } else {
    within('running cadence', cadence, 3.42, 3.62)
    within('flight', air / (4 * hz), 0.24, 0.5)
    within('rear extension', rear, 27, 38)
    within('forward thigh', front, 54, 64)
    within('recovery knee bend', fold, 124, 137)
    within('ankle height during knee drive', carry, 0.42, 0.60)
    within('chest incline', tilt / (4 * hz), 5, 11)
  }
}

for (const hz of [60, 90]) {
  for (const speed of [1, 1.3, 1.6, 4.2]) {
    test('Street motion at ' + speed + ' m/s, ' + hz + ' Hz', () => straight(hz, speed))
  }
}

test('Fitted shoulders are repeatable without changing bind coordinates or arm lengths', () => {
  const source = new StreetMotion()
  for (const type of TYPES) {
    const fitted = new BodyRig(type)
    const rest = fitted.rest['upperArm.L'].clone()
    fitted.follow(source.rig)
    const first = fitted.b['upperArm.L'].p.clone()
    for (let i = 0; i < 5; i++) fitted.follow(source.rig)
    assert.ok(first.distanceTo(fitted.b['upperArm.L'].p) < 1e-9)
    assert.ok(rest.equals(fitted.rest['upperArm.L']))
    for (const name of ['forearm.L', 'twist.L', 'hand.L']) {
      within(
        type.id + ' link length error',
        Math.abs(fitted.b[name].length - source.rig.b[name].length),
        0,
        1e-8,
      )
    }
    if (type.shoulder < 0) assert.ok(fitted.b['upperArm.L'].offset.x < rest.x - fitted.rest['clavicle.L'].x)
  }
})

test('Switching between raised arms starts at the actual pose even partway through a draw', () => {
  const original = new StreetMotion()
  const previous = new Rig()
  for (const type of TYPES) {
    const pose = new Pose(type.stout ? STOUT : TRIM)
    const rig = new BodyRig(type)
    rig.follow(original.rig)
    for (const kind of ['one', 'two', 'off', 'low', 'two', 'one', 'off']) {
      pose.apply(rig, 0.123, 2, true)
      previous.copy(rig)
      pose.restore(rig)
      pose.set(kind)
      pose.apply(rig, 0, 2, true)
      for (const bone of rig.list)
        within(type.id + ' ' + bone.name, previous.b[bone.name].local.angleTo(bone.local), 0, 0.0001)
      pose.restore(rig)
    }
  }
})
