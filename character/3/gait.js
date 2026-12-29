import { stanceWidth } from './profile.js'
import { V, rot, clamp, mix, smooth, damp, TAU, wrap, Y } from './rig.js'

// Seat a footprint inside an available tread before solving its pitch.
// The stair pair uses a 440 mm run and the sole extends 206 mm forward.
function fitTread(p, world, yaw) {
  if (world.id !== 1) return
  const cos = Math.cos(yaw)
  for (const b of world.blocks) {
    if (b.rise || Math.abs(b.x - p.x) > b.w * 0.5 || Math.abs(b.z - p.z) > b.d * 0.5) continue
    const pad = 0.087 + 0.029 * Math.abs(Math.sin(yaw))
    p.z = clamp(
      p.z,
      b.z - b.d * 0.5 + pad + 0.126 * Math.max(0, -cos),
      b.z + b.d * 0.5 - pad - 0.126 * Math.max(0, cos),
    )
    return
  }
}
export function clearance(p, world, yaw, angle, pad = 0) {
  const x = Math.sin(yaw),
    z = Math.cos(yaw)
  let y = -1
  const sn = Math.sin(angle),
    cs = Math.cos(angle)
  for (const t of [-0.061, -0.018, 0.033, 0.098, 0.153, 0.195]) {
    const d = t * cs - 0.084 * sn + Math.sign(t) * pad
    const side = Math.abs(t - 0.098) < 0.07 ? 0.052 : 0.036
    const px = p.x + x * d,
      pz = p.z + z * d
    const h =
      world.id === 1
        ? Math.max(world.height(px + z * side, pz - x * side), world.height(px - z * side, pz + x * side))
        : world.height(px, pz)
    if (h < world.height(p.x, p.z) + 0.31) y = Math.max(y, h + t * sn + 0.084 * cs)
  }
  return y
}
const vertical = (p, world, yaw) => {
  const x = Math.sin(yaw),
    z = Math.cos(yaw)
  const h = world.height(p.x, p.z)
  const heel = world.height(p.x - x * 0.065, p.z - z * 0.065)
  const toe = world.height(p.x + x * 0.189, p.z + z * 0.189)
  // Leave room under a projecting toe at the riser. Ignore walls.
  const valid = (a) => (a > h + 0.24 ? h : a)
  const pitch =
    Math.abs(valid(heel) - valid(toe)) > 0.1
      ? 0
      : clamp(Math.atan2(valid(heel) - valid(toe), 0.254), -0.34, 0.34)
  p.y = clearance(p, world, yaw, pitch)
  return pitch
}
// Angles are pitches around local X. Keep a *flat* footprint in world
// space and rotate about the loaded edge. The contact changes from heel
// to sole to metatarsal without translating the footprint.
function offset(s, angle, shoe) {
  const v = angle < 0 ? V(0, -0.081, -0.074) : V(s * 0.001, -0.056, 0.131)
  const delta = v.clone().sub(v.applyQuaternion(rot(angle)))
  // The sculpted sole and the MC's low tops have different silhouettes
  // around their heel and flex joint. Roll about the same horizontal
  // point and follow the lower envelope measured from the skinned mesh.
  const u = Math.abs(angle)
  const heel = angle < 0
  if (shoe)
    delta.y -= heel ? Math.min(0.132 * u, 0.0057 - 0.0048 * u) : Math.min(0.067 * u, 0.00552 - 0.00314 * u)
  else delta.y += heel ? -0.052 * u + 0.05 * u * u : 0.0048 * u - 0.0005 * u * u
  return delta
}
function strike(speed, run) {
  return -(0.218 + 0.116 * smooth(0.75, 1.57, speed) - 0.073 * run) * smooth(0.27, 0.95, speed)
}
const tuck = (x, a, b, c, d) => smooth(a, b, x) * (1 - smooth(c, d, x))

class Foot {
  constructor(s, pos, shoe) {
    this.shoe = shoe
    this.s = s
    this.p = pos.clone().add(V(stanceWidth * s, 0.084, -0.006 + s * 0.053))
    this.yaw = s * 0.105
    this.pitch = 0
    this.toe = 0
    this.rollAngle = 0
    this.rock = 0
    this.heel = 0
    this.heelTime = 0.115
    this.q = rot(0, this.yaw)
    this.swing = null
    this.age = 0
    this.lock = true
    this.ground = 0
  }
  lift(time) {
    this.swing = {
      from: this.p.clone(),
      departure: this.rock,
      yaw: this.yaw,
      pitch: this.pitch,
      time,
      age: 0,
      goal: null,
      clearance: 0,
    }
    this.lock = false
  }
  // Angle about the current support point. Bind the receiving heel
  // angle to the end of *this* swing even if the stick is released.
  support(hip, run, speed) {
    if (!this.lock) return
    const behind = (hip.z - this.p.z) * Math.cos(this.yaw) + (hip.x - this.p.x) * Math.sin(this.yaw)
    const extent = mix(0.558, 0.466, run)
    const drive = clamp((behind - 0.061) / (extent - 0.061))
    const push = drive * drive * (0.91 + 0.04 * drive)
    const heel = this.heel * (1 - smooth(0, this.heelTime, this.age))
    this.rock = heel + push
  }
  applySupport(p, r, yaw) {
    p.add(offset(this.s, this.rock, this.shoe).applyAxisAngle(Y, yaw))
    r.multiply(rot(this.rock))
    return -Math.max(0, this.rock)
  }
  tick(dt, world, target, yaw, speed, run, lane) {
    const sw = this.swing
    if (sw) {
      sw.age += dt
      const t = clamp(sw.age / sw.time)
      const u = t * t * (3 - 2 * t)
      vertical(target, world, yaw)
      if (!sw.goal) {
        sw.goal = target
        // Track one continuous turn arc through +/- pi. Re-wrapping
        // its endpoint midway through a swing can reverse the whole foot.
        sw.angle = sw.yaw + wrap(yaw - sw.yaw)
      }
      const correction = damp(35, dt) * (1 - smooth(0.47, 0.93, t))
      sw.goal.lerp(target, correction)
      sw.angle += wrap(yaw - sw.angle) * correction
      const goal = sw.goal
      fitTread(goal, world, sw.angle)
      const newPitch = vertical(goal, world, sw.angle)
      const delta = goal.y - sw.from.y
      const arc = Math.sin(Math.PI * t)
      const rise =
        (0.058 + 0.23 * run + 0.014 * speed + Math.min(0.16, Math.abs(delta) * 0.49)) *
        arc *
        (1 + 0.36 * run * Math.cos(Math.PI * t))
      // A rising step lifts before advecting; a descending step delays lowering.
      this.p.lerpVectors(sw.from, goal, u)
      this.p.y = mix(sw.from.y, goal.y, delta > 0 ? smooth(0.01, 0.58, t) : smooth(0.38, 1, t)) + rise
      const planned = mix(sw.yaw, sw.angle, u)
      const lag = wrap(yaw - planned)
      const desired = planned + lag - clamp(lag, -0.46, 0.46)
      this.yaw += clamp(wrap(desired - this.yaw), -dt * 10, dt * 10)
      this.pitch = mix(sw.pitch, newPitch, u) + arc * (0.48 + 0.84 * run) * Math.cos(t * Math.PI * 0.75)
      this.toe = 0.12 * arc
      // The foot recovers behind the knee before the shin swings
      // through. Start and end with zero world velocity at the contacts.
      const heel = strike(speed, run)
      if (lane > 0 && t < 1) {
        const start = sw.from.clone().add(offset(this.s, sw.departure, this.shoe).applyAxisAngle(Y, sw.yaw))
        const end = goal.clone().add(offset(this.s, heel, this.shoe).applyAxisAngle(Y, sw.angle))
        const delay = mix(0.86, mix(1.04 - 0.49 * smooth(0.25, 0.61, t), 2.38 - 1.83 * smooth(0.18, 0.53, t), smooth(2.15, 4.2, speed)), run) * t * t * (1 - t) * (1 - t)
        const mid = start.clone().lerp(end, u - delay)
        const lift = tuck(t, -0.013, 0.219 + 0.09 * run, 0.253 + 0.067 * run, 0.705 + 0.042 * run)
        const push = 1 - smooth(0.071, 0.63, t)
        const sweep = smooth(0.52, 0.936, t)
        const rise = 1 - smooth(0.21, 0.715, t)
        const active = smooth(0.3, 1.12, speed)
        const toe = -sw.departure * (1 - smooth(0.0, 0.276, t))
        const pitch =
          sw.departure * push +
          active * (0.186 + 0.388 * run) * tuck(t, 0, 0.188, 0.264, 0.674) +
          heel * sweep
        // Carry the heel through knee drive, then unfold the shin before
        // heel strike. Leave the push-off and contact anchors untouched.
        const recovery = run * smooth(2.15, 4.2, speed) * tuck(t, 0.21, 0.49, 0.505, 0.88)
        const ankle =
          0.084 +
          offset(this.s, sw.departure, this.shoe).y * rise +
          offset(this.s, heel, this.shoe).y * sweep +
          (0.056 + 0.212 * run) * lift * active +
          0.203 * recovery +
          (0.019 + 0.033 * run) * arc
        const ball = 0.056 * Math.cos(pitch) + 0.131 * Math.sin(pitch)
        const toes = ball + 0.028 * Math.cos(pitch + toe) + Math.max(0, 0.077 * Math.sin(pitch + toe))
        mid.y = mix(sw.from.y, goal.y, u) - 0.084 + Math.max(ankle, toes + 0.009 * arc)
        this.p.lerp(mid, lane)
        this.pitch = mix(this.pitch, pitch, lane)
        this.toe = mix(this.toe, toe, lane)
      }
      this.rock = 0
      if (t >= 1) {
        this.p.copy(goal)
        this.pitch = newPitch
        this.ground = goal.y - 0.084
        this.heel = heel
        this.heelTime = mix(0.119, 0.077, run)
        this.lock = true
        this.age = 0
        this.swing = null
        this.toe = 0
      }
    } else {
      this.age += dt
      // Unwind about the loaded forefoot when a rapid turn exceeds
      // comfortable hip rotation. Preserve the existing ball contact.
      const lag = wrap(yaw - this.yaw)
      if (Math.abs(lag) > 0.38) {
        const d = clamp(lag - clamp(lag, -0.38, 0.38), -8.3 * dt, 8.3 * dt)
        const pivot = V(this.s * 0.001, -0.056, 0.131).applyQuaternion(this.q)
        const pos = this.p.clone().add(pivot).sub(pivot.applyAxisAngle(Y, d))
        const next = vertical(pos, world, this.yaw + d)
        if (Math.abs(pos.y - this.p.y) < 0.037) {
          this.p.copy(pos)
          this.yaw += d
          this.pitch = next
          this.ground = pos.y - 0.084
        }
      }
    }
    this.q.setFromAxisAngle(Y, this.yaw).multiply(rot(this.pitch))
  }
}

export class Gait {
  constructor(pos, shoe = false) {
    this.feet = [new Foot(-1, pos, shoe), new Foot(1, pos, shoe)]
    this.next = 0
    this.until = 0
    this.phase = 0
    this.phaseError = 0
    this.lastSpeed = 0
    this.lane = 0
    this.recovery = 0.81
    this.power = 0
    this.run = 0
    this.height = 0
    this.offset = 0
  }
  // Foot plans are relative to the current support. During free flight
  // translate the plan to the new landing surface as the reference plane
  // changes. Retain the horizontal stride clock and landing prediction.
  moveSupport(height) {
    const delta = height - this.height
    for (const f of this.feet) {
      f.p.y += delta
      f.ground += delta
      if (f.swing) {
        f.swing.from.y += delta
        if (f.swing.goal) f.swing.goal.y += delta
      }
    }
    this.height = height
  }
  tick(dt, ctx) {
    const { pos, yaw, vel, speed, stance, stagger } = ctx
    const world = ctx.world.blocks.length
      ? {
          id: ctx.world.id,
          blocks: ctx.world.blocks,
          height: (x, z) => {
            const value = ctx.world.height(x, z)
            // At toe-off the leading foot can already be two treads
            // ahead of the pelvis. Check intervening heights before
            // treating a predicted landing as an inaccessible wall.
            if (Math.abs(value - ctx.floor) <= 0.26) return value
            if (ctx.world.id === 1 && Math.abs(value - ctx.floor) < 0.46) {
              const mid = ctx.world.height(0.5 * (x + pos.x), 0.5 * (z + pos.z))
              if (Math.abs(mid - ctx.floor) <= 0.23 && Math.abs(value - mid) <= 0.23) return value
            }
            return ctx.floor
          },
        }
      : ctx.world
    const stride = clamp(speed / 1.35)
    const run = smooth(1.55, 3.75, speed)
    const acc = clamp((speed - this.lastSpeed) / Math.max(0.001, dt), 0, 8)
    this.lastSpeed = speed
    const forecast = speed + 0.18 * acc
    const stairs = world.id === 1 && Math.abs(pos.x) < 1.17 && pos.z > -3.15 && pos.z < 1.2
    // Only use long forward strides when the floor, heading and ankle
    // reach permit it. Turns, lateral travel and uneven ground retain
    // their short independent contact plans.
    const straight = (vel.x * Math.sin(yaw) + vel.z * Math.cos(yaw)) / Math.max(0.05, speed)
    const clear =
      world.id !== 1 &&
      ctx.canMove &&
      !ctx.air &&
      !ctx.up &&
      !world.blocks.some(
        (b) => Math.abs(b.x - pos.x) < b.w * 0.5 + 1.08 && Math.abs(b.z - pos.z) < b.d * 0.5 + 1.08,
      )
    const line = clear
      ? smooth(0.4, 0.93, speed) *
        smooth(0.73, 0.97, straight) *
        (1 - smooth(1.3, 4.8, Math.abs(ctx.turn))) *
        (1 - clamp(stance + ctx.squat + stagger))
      : 0
    this.lane += damp(line > this.lane ? 11 : 16, dt) * (line - this.lane)
    if (Math.abs(this.lane - line) < 0.001) this.lane = line
    const lane = this.lane
    const shortRate = stairs
      ? Math.max(1.62, speed / 0.44)
      : mix(1.66 + forecast * 0.32, 2.6 + forecast * 0.245, smooth(1.45, 3.3, forecast))
    const walkRate = 1.407 + 0.406 * forecast
    // Increase turnover into the sprint while keeping the street speed and support distance.
    const runRate = 1.66 + 0.28 * forecast + 0.694 * smooth(2.15, 4.2, forecast)
    const freq = mix(shortRate, mix(walkRate, runRate, smooth(1.72, 3.8, forecast)), lane)
    const beat = 1 / freq
    const old = beat * mix(0.81, 1.47, smooth(1.5, 4.5, forecast))
    const supportTime = Math.min(
      beat * (1.126 - 0.13 * run),
      (0.861 - 0.062 * run) / Math.max(0.05, forecast),
    )
    const period = mix(old, 2 * beat - supportTime, lane)
    this.recovery += damp(12, dt) * (period / beat - this.recovery)
    const contact = mix(
      Math.min(beat - old * 0.5, 0.336 / Math.max(0.01, speed)),
      (0.434 - 0.016 * run) * supportTime,
      lane,
    )
    this.power += damp(9, dt) * (stride - this.power)
    this.run += damp(9, dt) * (run - this.run)
    this.until -= dt
    // Reschedule a release when a faster-than-predicted acceleration would
    // take the support ankle outside its reach cone.
    if (speed > 0.14) {
      for (let i = 0; i < 2; i++) {
        const f = this.feet[i]
        if (!f.lock) continue
        const behind = ((pos.x - f.p.x) * vel.x + (pos.z - f.p.z) * vel.z) / speed
        if (behind > mix(mix(0.407, 0.465, run), 0.63, lane)) {
          this.next = i
          this.until = 0
        }
      }
    }
    const width =
      stanceWidth -
      0.052 * stride -
      lane * (0.04 + 0.01 * run + 0.03 * (1 - stride)) +
      stance * 0.055 +
      stagger * 0.055
    const q = rot(0, yaw)
    const base = this.feet.map((f) =>
      V(f.s * width, 0, -0.009 + f.s * (0.053 * (1 - stride) + stance * 0.164))
        .applyQuaternion(q)
        .add(pos),
    )
    if (this.until <= 0) {
      let pick = this.next
      if (speed < 0.14) {
        const errors = this.feet.map((f, i) =>
          f.swing ? 0 : Math.hypot(base[i].x - f.p.x, base[i].z - f.p.z) + 0.11 * Math.abs(wrap(yaw - f.yaw)),
        )
        pick = errors[0] >= errors[1] ? 0 : 1
        if (errors[pick] < 0.068) pick = -1
      }
      if (pick === 1 && ctx.attack?.name === 'kick' && ctx.attack.t < 0.92 && speed < 0.32) pick = -1
      if (pick >= 0 && !this.feet[pick].swing) {
        // Schedule the heel on a simulation sample. Fractional live
        // periods otherwise change the reach by as much as one tick of
        // travel and produce alternating short and long support phases.
        let duration = speed < 0.14 ? 0.27 : period
        if (dt > 0 && lane > 0.45 && speed > 0.14) {
          const nextLift = Math.ceil((2 * beat + Math.max(-dt, this.until)) / dt - 1e-6)
          const loaded = Math.round(supportTime / dt) + 1
          const planned = Math.max(3, nextLift - loaded + 1) * dt - 1e-8
          duration = mix(duration, planned, smooth(0.45, 0.975, lane))
        }
        this.feet[pick].lift(duration)
        this.until = speed < 0.14 ? 0.3 : beat + Math.max(-dt, this.until)
        this.next = 1 - pick
        // Re-time the oscillator over a step when the scheduler has
        // to change support. Snapping phase also snaps the hands and hips.
        this.phaseError = wrap((pick * 0.5 - this.phase) * TAU) / TAU
        if (this.power < 0.06) {
          this.phase = pick * 0.5
          this.phaseError = 0
        }
      }
    }
    const advance = dt * freq * 0.5
    const adjust = clamp(this.phaseError * damp(15, dt), -advance * 0.86, advance * 0.65)
    this.phase = (this.phase + advance + adjust) % 1
    this.phaseError -= adjust
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i]
      const left = f.swing ? Math.max(0, f.swing.time - f.swing.age - dt) : 0
      const lead = left + contact
      const target = base[i].clone().addScaledVector(vel, lead)
      fitTread(target, world, yaw)
      if (f.swing && speed > 0.14) {
        const u = f.swing.age / f.swing.time
        const forecastDistance = 0.5 * acc * left * left
        target.addScaledVector(vel, (forecastDistance / speed) * (1 - u))
      }
      // Shorten a misdirected step before it crosses the other leg.
      const other = this.feet[1 - i]
      if (other.lock && Math.hypot(other.p.x - target.x, other.p.z - target.z) < 0.135)
        target.add(V(stanceWidth * f.s, 0, 0).applyQuaternion(q))
      f.tick(
        dt,
        world,
        target,
        yaw + f.s * (0.1 - 0.08 * stride + 0.038 * lane * (1 - run)),
        speed,
        run,
        lane,
      )
      if ([2, 3, 4].includes(world.id)) {
        for (const b of ctx.world.blocks) {
          if (b.h <= ctx.floor + 0.26 || ctx.air > 0) continue
          if (Math.abs(pos.x - b.x) > b.w * 0.5 + 0.18) continue
          const sign = Math.sign(b.z - pos.z)
          const edge = b.z - sign * (b.d / 2 + 0.235)
          if (sign * (f.p.z - edge) > 0) f.p.z = edge
        }
      }
      if (f.swing) {
        // During flight the ankle follows the travelling pelvis. Limit
        // horizontal separation to keep the knee soft at toe-off.
        const off = f.p.clone().sub(base[i])
        off.y = 0
        const reach = mix(0.46 + 0.127 * run, 0.59 + 0.115 * run, lane)
        if (off.length() > reach) f.p.addScaledVector(off, reach / off.length() - 1)
        const clearanceY = clearance(f.p, world, f.yaw, f.pitch, world.id === 1 ? 0.031 : 0)
        f.p.y = Math.max(f.p.y, clearanceY + Math.min(0, 0.079 * Math.sin(f.toe)) * lane)
      }
    }
    const [a, b] = this.feet
    const mid = (a.ground + b.ground) * 0.5
    const support = mix(mid, world.height(pos.x, pos.z), 0.38)
    this.height += damp(13, dt) * (support - this.height)
    const favor = (b.lock ? 1 : 0) - (a.lock ? 1 : 0)
    const sway = Math.cos(TAU * (this.phase - 0.113)) * (0.023 - 0.014 * run)
    this.offset += damp(12, dt) * (mix(favor * (0.038 - 0.024 * run), sway, lane) - this.offset)
  }
  get wave() {
    const peak = mix(0.44, this.recovery * 0.5 - 0.017 - 0.068 * this.run, this.lane)
    return Math.cos(TAU * (this.phase - peak)) * this.power
  }
}
