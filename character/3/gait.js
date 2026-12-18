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
class Foot {
  constructor(s, pos) {
    this.s = s
    this.p = pos.clone().add(V(stanceWidth * s, 0.084, -0.006 + s * 0.053))
    this.yaw = s * 0.105
    this.pitch = 0
    this.toe = 0
    this.rollAngle = 0
    this.q = rot(0, this.yaw)
    this.swing = null
    this.age = 0
    this.lock = true
    this.ground = 0
  }
  lift(time) {
    this.swing = {
      from: this.p.clone(),
      yaw: this.yaw,
      pitch: this.pitch,
      time,
      age: 0,
      goal: null,
      clearance: 0,
    }
    this.lock = false
  }
  tick(dt, world, target, yaw, speed, run) {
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
      if (t >= 1) {
        this.p.copy(goal)
        this.pitch = newPitch
        this.ground = goal.y - 0.084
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
  constructor(pos) {
    this.feet = [new Foot(-1, pos), new Foot(1, pos)]
    this.next = 0
    this.until = 0
    this.phase = 0
    this.phaseError = 0
    this.lastSpeed = 0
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
    const freq = stairs
      ? Math.max(1.62, speed / 0.44)
      : mix(1.66 + forecast * 0.32, 2.6 + forecast * 0.245, smooth(1.45, 3.3, forecast))
    const beat = 1 / freq
    const period = beat * mix(0.81, 1.47, smooth(1.5, 4.5, forecast))
    const contact = Math.min((beat * 2 - period) * 0.5, 0.336 / Math.max(0.01, speed))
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
        if (behind > mix(0.407, 0.465, run)) {
          this.next = i
          this.until = 0
        }
      }
    }
    const width = stanceWidth - 0.052 * stride + stance * 0.055 + stagger * 0.055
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
        this.feet[pick].lift(speed < 0.14 ? 0.27 : period)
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
      f.tick(dt, world, target, yaw + f.s * (0.1 - 0.08 * stride), speed, run)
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
        const reach = 0.46 + 0.127 * run
        if (off.length() > reach) f.p.addScaledVector(off, reach / off.length() - 1)
        f.p.y = Math.max(f.p.y, clearance(f.p, world, f.yaw, f.pitch, world.id === 1 ? 0.031 : 0))
      }
    }
    const [a, b] = this.feet
    const mid = (a.ground + b.ground) * 0.5
    const support = mix(mid, world.height(pos.x, pos.z), 0.38)
    this.height += damp(13, dt) * (support - this.height)
    const favor = (b.lock ? 1 : 0) - (a.lock ? 1 : 0)
    this.offset += damp(12, dt) * (favor * (0.038 - 0.024 * run) - this.offset)
  }
  get wave() {
    return Math.sin(TAU * (this.phase - 0.19)) * this.power
  }
}
