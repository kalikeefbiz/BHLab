import { heavy, hipWidth, stanceWidth } from './profile.js'
import { clearanceByPart } from './contact.js'
import {
  V,
  Q,
  rot,
  clamp,
  mix,
  smooth,
  TAU,
  wrap,
  damp,
  sides,
  suffix,
  along,
  palm,
  Rig,
  X,
  Y,
  Z,
} from './rig.js'
import { Gait, clearance } from './gait.js'
import { world, radius } from './world.js'
import { props, wristFor, fingers, propExtent } from './grip.js'
const { sin, cos, PI, abs, max, min } = Math
const pulse = (t, a, b, c, d) => smooth(a, b, t) * (1 - smooth(c, d, t))
const forward = (q, x, y, z) => V(x, y, z).applyQuaternion(q)
const hips = (root, p, q) => root.copy(p).sub(forward(q, 0, 0.937, 0))
export const speeds = [1.36, 2.65, 4.25, 6.6]
export const modes = ['Walk', 'Jog', 'Run', 'Sprint']
export class Motion {
  constructor(id = 0, environment = world(id)) {
    this.world = environment
    this.bound = environment.radius ?? radius
    this.pos = this.world.spawn.clone()
    this.contactOffset = V()
    this.vel = V()
    this.force = V()
    this.accel = V()
    this.speed = 0
    this.yaw = 0
    this.turn = 0
    this.time = 0
    this.rig = new Rig()
    this.stance = 0
    this.shock = 0
    this.stagger = 0
    this.brace = 0
    this.aim = 0
    this.ready = 0
    this.look = 0
    this.elevation = 0
    this.recoil = 0
    this.kickback = 0
    this.grip = 0
    this.holding = false
    this.prop = id === 5 ? 3 : 0
    this.object = { p: V(), q: Q(), v: V(), visible: false, free: false }
    this.tiltProp = false
    this.tiltAmount = 0
    if (id === 4) this.place()
    const rest = [0.16, 0.21, 0.25, 0.3, 0.22]
    this.fingers = { L: rest.slice(), R: rest.slice() }
    this.curls = { L: rest.slice(), R: rest.slice() }
    this.flex = 0
    this.squat = 0
    this.reach = 0
    this.flexed = false
    this.low = false
    this.raised = false
    this.style = 'relaxed'
    this.action = null
    this.attack = null
    this.landing = 0
    this.breath = 0
    this.travel = 0
    this.status = 'Idle'
    this.floor = 0
    this.air = 0
    this.airtime = 0
    this.up = 0
    this.drop = 0
    this.setOrigin(this.pos.x, this.pos.z, environment.heading ?? 0)
    this.tick(0)
  }
  // Establish support in the destination frame when spawning, teleporting
  // or leaving an authored traversal. Keep velocity for a rolling exit.
  setOrigin(x, z, yaw = 0) {
    this.pos.set(x, 0, z)
    this.yaw = yaw
    this.floor = this.world.height(x, z)
    this.lastCeiling = null
    this.gait = new Gait(this.pos, this.world.footwear !== 'field')
    this.gait.height = this.floor
    for (const f of this.gait.feet) {
      f.p.sub(this.pos).applyQuaternion(this.facing).add(this.pos)
      f.p.y += this.floor
      f.yaw += this.yaw
      f.q.copy(rot(0, f.yaw))
      f.ground = this.floor
    }
  }
  get busy() {
    return this.action?.name
  }
  get canMove() {
    return !this.action || this.busy === 'land'
  }
  get facing() {
    return rot(0, this.yaw)
  }
  do(key) {
    const id = this.world.id
    if (key === 'hit' || key === 'push' || key === 'fall' || key === 'back') {
      const strength = key === 'push' ? 2.2 : key === 'hit' ? 1.52 : 4.8
      const d = key === 'back' ? -1 : 1
      this.impulse(
        forward(
          this.facing,
          id === 3 && key === 'push' ? strength : 0,
          0,
          id === 3 && key === 'push' ? 0.2 : d * strength,
        ),
      )
      return
    }
    if (key === 'recover' && this.busy === 'fall') {
      this.action.recover = true
      return
    }
    if (!this.canMove) return
    switch (key) {
      case 'jump':
        if (this.air > 0.001 || this.up > 0 || (this.world.id === 4 && this.holding && this.grip < 1)) break
        this.up = 4.05 + min(0.6, this.speed * 0.12)
        this.landing = 0
        break
      case 'traverse':
        this.traverse()
        break
      case 'grasp':
        if (this.holding) this.release()
        else if (this.object.free) {
          this.place()
          this.grip = 0
        } else {
          if (this.pos.length() > 0.34 || abs(this.yaw) > 0.88 || this.air > 0 || this.up > 0)
            return 'Face the stand or reset the area'
          if (this.speed > 0.95) return 'Slow down to pick up the object'
          this.holding = true
        }
        break
      case 'tilt':
        this.tiltProp = !this.tiltProp
        break
      case 'next':
        this.prop = (this.prop + 1) % 3
        this.holding = false
        this.grip = 0
        this.place()
        break
      case 'ready':
      case 'aim':
      case 'guard':
        this.style = this.style === key ? 'relaxed' : key
        this.attack = null
        break
      case 'pulse':
        this.style = 'aim'
        this.kickback += 2.65
        break
      case 'punch':
      case 'kick':
      case 'block':
        if (!this.attack || this.attack.t > 0.34) {
          this.style = 'guard'
          this.attack = { name: key, t: 0 }
        }
        break
      case 'flex':
        this.flexed = !this.flexed
        break
      case 'squat':
        this.low = !this.low
        break
      case 'raise':
        this.raised = !this.raised
        break
    }
  }
  place() {
    const o = this.object,
      shape = props[this.prop]
    this.tiltProp = false
    o.rest = null
    o.visible = true
    o.free = false
    o.p.set(shape.span ? 0 : -0.253, 0.946 + shape.height * 0.5 + (shape.span ? 0.008 : 0), 0.532)
    o.q.identity()
    o.v.set(0, 0, 0)
    this.anchor = o.p.clone()
  }
  release() {
    if (this.holding && this.grip >= 0.8 && this.object.visible && this.world.id === 4) {
      const o = this.object
      o.free = true
      // Save the release frame. Once detached, the prop is independent
      // of the actor, including its eventual resting orientation.
      o.rest = this.facing
      o.spin = V(this.tiltAmount * 1.5, this.turn * 0.25, -this.vel.x * 0.29)
      if (!props[this.prop].span && (this.tiltAmount > 0.42 || this.speed > 1.2)) {
        const axis = V(0, 1, 0).applyQuaternion(o.q).applyQuaternion(o.rest.clone().invert())
        axis.y = 0
        if (axis.lengthSq() < 0.01) axis.copy(this.vel).applyQuaternion(o.rest.clone().invert())
        if (axis.lengthSq() < 0.01) axis.copy(Z)
        o.rest.multiply(Q().setFromUnitVectors(Y, axis.normalize()))
      }
      this.object.v.copy(this.vel).add(forward(this.facing, 0, 0.27, 0.45))
    }
    this.holding = false
  }
  impulse(v) {
    if (this.busy === 'fall') {
      this.vel.addScaledVector(v, 0.45)
      return
    }
    this.force.addScaledVector(v, heavy ? 0.84 : 1)
    this.shock = 1
    this.kickback += v.length() * 0.55
    this.attack = null
    const wall = this.world.blocks.find(
      (b) =>
        b.type === 'brace' && abs(this.pos.z - b.z) < b.d / 2 && this.pos.x < b.x && this.pos.x > b.x - 1.7,
    )
    if (wall && this.force.x > 1) {
      this.braceZ = this.pos.z + 0.133
      this.brace = 1
      this.force.x = Math.min(this.force.x, 2.35)
    }
    if (this.force.length() > 3.45 || this.busy === 'vault' || this.busy === 'climb' || this.air > 0.25) {
      this.fall(this.force.dot(forward(this.facing, 0, 0, 1)) >= 0 ? 1 : -1)
    }
  }
  fall(sign) {
    const previous = this.action
    const disrupted = previous && ['climb', 'vault', 'roll', 'miss'].includes(previous.name)
    const pose = new Rig()
    pose.copy(this.rig)
    const launch = this.up
    // Commit to the side of the obstacle that is actually supporting
    // the centre of mass. A missed pull-up falls away from the face.
    if (disrupted && previous.b) {
      const progress = previous.sign * (this.pos.z - previous.edge)
      const b = previous.b
      const landed = b.type === 'ledge' && progress > 0 && pose.b.pelvis.p.y > b.h
      const across = b.type === 'vault' && progress > b.d / 2
      sign = landed || across ? 1 : -1
      if (landed) this.floor = b.h
      this.force.z = previous.sign * sign * (landed ? 2.3 : 4.35)
      this.vel.z *= 0.18
    }
    // Save the incoming pose for a short inertial handoff to the
    // constrained fall. Starting a fall must not reset an airborne root.
    const offset = pose.b.pelvis.p.y - this.floor - 0.916
    this.air = max(0, offset)
    this.up = launch
    this.airtime = 0
    this.landing = 0
    this.action = {
      name: 'fall',
      t: 0,
      sign,
      angle: 0,
      entry: pose,
      offset: min(0, offset),
      blendTime: disrupted ? 0.314 : 0.157,
      keepPose: previous?.name === 'climb' && sign < 0 ? 0.093 : 0,
      takeoff: pose.b.pelvis.p.y,
      velocity: launch,
      ballistic: offset > 0.1 || abs(launch) > 0.33,
      spin: sign * (1.4 + this.force.length() * 0.37),
      impact: 0,
    }
    this.style = 'relaxed'
    this.attack = null
    this.brace = 0
    this.release()
    this.vel.addScaledVector(this.force, 0.59)
    this.force.set(0, 0, 0)
  }
  traverse() {
    if (this.air > 0 || this.up > 0) return
    const q = this.facing
    let best = null,
      dist = Infinity
    for (const b of this.world.blocks) {
      if (!['wall', 'ledge', 'vault'].includes(b.type)) continue
      const dir = forward(q, 0, 0, 1)
      if (abs(dir.z) < 0.56 || abs(this.pos.x - b.x) > b.w / 2 - 0.13) continue
      const sign = Math.sign(dir.z)
      const d = (b.z - this.pos.z) * sign - b.d / 2
      if (d > -0.08 && d < dist && d < 2.6 && b.h > this.floor + 0.36) {
        dist = d
        best = b
      }
    }
    if (!best) {
      this.do('jump')
      return
    }
    const sign = Math.sign(cos(this.yaw))
    this.action = {
      name: best.h > 2 ? 'miss' : best.type === 'vault' ? 'vault' : 'climb',
      t: 0,
      b: best,
      sign,
      start: this.pos.clone(),
      edge: best.z - (sign * best.d) / 2,
      approach: max(0.165, (dist - 0.48) / 3.36, abs(wrap(this.yaw - (sign > 0 ? 0 : PI))) / 3.1),
      centreX: clamp(this.pos.x, best.x - best.w / 2 + 0.435, best.x + best.w / 2 - 0.435),
      yaw: this.yaw,
      base: this.floor,
    }
    this.release()
    this.attack = null
    this.style = 'relaxed'
  }
  rollPathClear(dir = this.vel.clone().normalize(), speed = this.speed) {
    if (dir.dot(forward(this.facing, 0, 0, 1)) < 0.71) return false
    const distance = 0.37 * (speed + 2.25) + 0.86
    const p = this.pos.clone()
    // A committed roll needs a strip of clear, approximately level ground.
    for (let d = 0; d <= distance + 0.15; d += 0.15) {
      p.copy(this.pos).addScaledVector(dir, d)
      if (p.length() > this.bound - 0.42) return false
      for (const s of [-1, 0, 1]) {
        const h = this.world.height(p.x + s * 0.32 * dir.z, p.z - s * 0.32 * dir.x)
        if (abs(h - this.floor) > 0.15) return false
      }
    }
    return true
  }
  move(dt, input) {
    const { vel, pos, world } = this
    const old = vel.clone(),
      goal = input.move?.clone() || V()
    const aligning = world.id === 4 && this.holding && this.grip < 1
    const strafe =
      aligning || this.style === 'aim' || this.style === 'ready' || this.style === 'guard' || input.strafe
    const onSteps = world.id === 1 && abs(pos.x) < 1.3 && pos.z > -4.1 && pos.z < 2
    const top = min(input.speed ?? speeds[0], onSteps ? 1.24 : 7)
    goal.clampLength(0, 1).multiplyScalar(strafe ? min(2.8, top) : top)
    const targetYaw = strafe
      ? aligning
        ? 0
        : (input.heading ?? this.yaw)
      : goal.lengthSq() > 0.001
        ? Math.atan2(goal.x, goal.z)
        : this.yaw
    const turn = clamp(wrap(targetYaw - this.yaw) * 10, -7.8, 7.8)
    this.turn += damp(heavy ? 14 : 17, dt) * (turn - this.turn)
    this.yaw = wrap(this.yaw + this.turn * dt)
    if (!strafe) goal.multiplyScalar(0.25 + 0.75 * smooth(-0.22, 0.94, cos(targetYaw - this.yaw)))
    // A small aligning step keeps the reach inside the arm's working
    // radius even when the pickup is initiated off-centre.
    if (this.attack?.name === 'kick') goal.multiplyScalar(smooth(0.84, 0.985, this.attack.t))
    if (aligning) goal.copy(pos).multiplyScalar(-9).clampLength(0, 0.85)
    const inAir = this.air > 0.01 || this.up > 0
    const delta = goal.sub(vel)
    delta.clampLength(0, dt * (heavy && !inAir ? 0.92 : 1) * (inAir ? 2.7 : goal.dot(vel) < 0 ? 10.2 : 7.3))
    vel.add(delta)
    const dv = damp(14, dt)
    vel.addScaledVector(this.force, dv)
    this.force.multiplyScalar(1 - dv)
    if (this.busy === 'fall' || this.busy === 'roll') return
    this.advance(dt)
    this.speed = vel.length()
    this.accel.lerp(
      vel
        .clone()
        .sub(old)
        .multiplyScalar(1 / max(dt, 0.001)),
      damp(6, dt),
    )
    this.travel += this.speed * dt
    const ground = world.height(pos.x, pos.z)
    if (inAir || this.floor - ground > 0.24 || this.air > 0) {
      if (!this.airtime) this.departureHeight = this.floor
      this.airtime += dt
      this.gait.moveSupport(ground)
      this.up -= 9.81 * dt
      this.air += this.up * dt + this.floor - ground
      if (this.air <= 0 && this.up < 0) {
        this.landing = clamp(-this.up / 5)
        this.drop = -this.up
        this.up = 0
        this.air = 0
        this.airtime = 0
        this.action = { name: 'land', t: 0 }
        if ((this.speed > 4.95 || (this.drop > 5.1 && this.speed > 2)) && this.rollPathClear()) {
          this.landing = 0
          this.action = { name: 'roll', t: 0, dir: this.vel.clone().normalize(), speed: this.speed }
          this.release()
        }
      }
    }
    this.floor = ground
    if (this.busy === 'land') {
      this.landing = clamp(this.drop / 5) * pulse(this.action.t, 0, 0.095, 0.12, 0.45)
      if (this.action.t > 0.46) {
        this.action = null
        this.landing = 0
      }
    }
    this.gait.tick(dt, this)
  }
  advance(dt) {
    const p = this.pos
    const r = 0.225
    for (const k of ['x', 'z']) {
      const prev = p[k]
      p[k] += this.vel[k] * dt
      for (const b of this.world.blocks) {
        const top = b.h + (b.rise || 0) * clamp((p.z - b.z) / b.d + 0.5)
        if (top < this.floor + this.air + (this.air > 0 ? 0.013 : 0.245)) continue
        const gap = b.type === 'brace' ? 0.325 : r
        if (abs(p.x - b.x) < b.w / 2 + gap && abs(p.z - b.z) < b.d / 2 + gap) {
          const size = (k === 'x' ? b.w : b.d) / 2 + gap
          if (abs(prev - b[k]) >= size - 0.0001 || abs(prev - b[k]) > abs(p[k] - b[k])) {
            p[k] = prev
            this.vel[k] = 0
          }
        }
      }
    }
    if (p.length() > this.bound - 0.65) {
      p.setLength(this.bound - 0.65)
      this.vel.addScaledVector(p, -this.vel.dot(p) / p.lengthSq())
    }
  }
  special(dt) {
    const a = this.action,
      t = a.t
    const finish = () => {
      this.action = null
      this.landing = 0
      this.setOrigin(this.pos.x, this.pos.z, this.yaw)
    }
    if (a.name === 'fall') {
      // A reachable hand or forearm begins taking load before the
      // torso arrives. Dampen both rotation and sliding at that point.
      const support = smooth(0.86, 1.237, abs(a.angle)) * (1 - smooth(0.07, 0.39, this.air))
      const resistance = 0.8 + (a.sign > 0 ? 9.9 : 6.65) * support
      a.spin += (10.25 * sin(a.angle) - resistance * a.spin) * dt
      a.angle += a.spin * dt
      if (abs(a.angle) > 1.49) {
        a.angle = a.sign * 1.49
        if (!a.impact) a.impact = t
        a.spin = abs(a.spin) > 0.8 ? -a.spin * 0.18 : 0
      }
      this.vel.multiplyScalar(Math.exp(-(a.impact ? 7 : 2.05 + 5 * support) * dt))
      this.advance(dt)
      const ground = this.world.height(this.pos.x, this.pos.z)
      if (ground < this.floor + 0.25) {
        this.air += this.floor - ground
        this.floor = ground
      }
      this.up -= 9.81 * dt
      this.air = max(0, this.air + this.up * dt)
      if (!this.air) this.up = 0
      if (!this.air && a.impact && t - a.impact > (a.recover ? 0.16 : 1.03)) {
        this.action = { name: 'recover', sign: a.sign, t: 0 }
      }
    } else if (a.name === 'recover') {
      if (t > 1.45) finish()
    } else if (a.name === 'roll') {
      if (t <= dt && !this.rollPathClear(a.dir, a.speed)) {
        this.action = { name: 'land', t: 0 }
        this.drop = 4.6
        this.vel.clampLength(0, 1.65)
        return
      }
      this.vel.copy(a.dir).multiplyScalar(mix(a.speed, 2.25, smooth(0, 0.74, t)))
      this.advance(dt)
      if (t > 0.81) finish()
    } else {
      const u = t - a.approach
      this.yaw = wrap(a.yaw + wrap((a.sign === 1 ? 0 : PI) - a.yaw) * smooth(0, a.approach, t))
      const approach = a.edge - a.sign * (a.name === 'miss' ? 0.716 : 0.48)
      const entry = smooth(0, a.approach, t)
      this.pos.x = mix(a.start.x, a.centreX, entry)
      this.pos.z = mix(a.start.z, approach, entry)
      this.vel.set(0, 0, 0)
      if (u <= 0) {
        const slope = (6 * t * (a.approach - t)) / a.approach ** 3
        this.vel.set((a.centreX - a.start.x) * slope, 0, (approach - a.start.z) * slope)
        this.speed = this.vel.length()
        this.gait.tick(dt, this)
        return
      }
      if (a.name === 'miss') {
        this.air = 0.53 * pulse(u, 0, 0.32, 0.34, 0.71)
        if (u > 0.62) {
          this.force.set(0, 0, -a.sign * 2.61)
          this.fall(-1)
        }
      } else {
        const vault = a.name === 'vault'
        this.pos.z =
          approach +
          a.sign *
            (vault
              ? (a.b.d + 1.08) * smooth(0.085, 0.867, u)
              : 0.308 * smooth(0.12, 0.62, u) + 0.782 * smooth(0.74, 1.59, u))
        if (u > (vault ? 1.02 : 1.62)) {
          finish()
          this.vel.z = a.sign * (vault ? 1.65 : 0.25)
        }
      }
    }
    this.speed = this.vel.length()
  }
  tick(dt, input = {}) {
    this.time += dt
    if (this.action) this.action.t += dt
    if (this.attack) {
      // Keep the stance foot down for the entire strike. Allow a step
      // already in flight to finish before unloading the other leg.
      if (
        this.attack.name !== 'kick' ||
        this.attack.t > 0 ||
        (this.speed < 0.32 && this.gait.feet[1].lock && this.air <= 0)
      )
        this.attack.t += dt
      if (this.attack.t > 0.97) this.attack = null
    }
    const ease = (key, target, rate = 8) => (this[key] += damp(rate, dt) * (target - this[key]))
    ease('stance', +(this.style === 'guard'), 5.2)
    ease('aim', +(this.style === 'aim'))
    if (['ready', 'aim'].includes(this.style)) ease('ready', 1)
    else this.ready = max(0, this.ready - min(dt * 1.92, this.ready * damp(8, dt)))
    ease('look', clamp(input.look || 0, -1.08, 1.08), 12)
    ease('elevation', clamp(input.elevation || 0, -0.57, 0.57), 10)
    ease('tiltAmount', +(this.tiltProp && this.holding), 6)
    const near = this.pos.lengthSq() < 0.0016 && abs(this.yaw) < 0.12
    const rate = this.holding
      ? near || this.grip > 0.42 || this.grip < 0.12
        ? 1.48
        : 0
      : this.grip > 0.52
        ? -3.85
        : -2.22
    this.grip = clamp(this.grip + rate * dt)
    ease('flex', +this.flexed, 6)
    ease('squat', +this.low, 5)
    ease('reach', +this.raised, 3.2)
    if (this.world.id === 6) {
      for (const side of ['L', 'R']) {
        for (let i = 0; i < 5; i++) {
          const goal = mix(this.fingers[side][i], 0.93, this.flex)
          this.curls[side][i] += damp([16, 16.5, 17, 17.7, 13.5][i], dt) * (goal - this.curls[side][i])
        }
      }
    }
    this.shock = max(0, this.shock - dt * 1.23)
    this.stagger = pulse(this.shock, 0, 0.76, 0.78, 1)
    this.brace = max(0, this.brace - dt * 0.86)
    this.kickback += (-150 * this.recoil - 17 * this.kickback) * dt
    this.recoil += this.kickback * dt
    this.breath += dt * (1.61 + 0.4 * this.speed)
    if (this.canMove) this.move(dt, input)
    else this.special(dt)
    this.updateProp(dt)
    this.pose(dt)
    this.status =
      this.attack?.name ||
      this.busy ||
      (this.air > 0.01
        ? 'Jump'
        : this.brace
          ? 'Brace'
          : this.stagger
            ? 'Stumble'
            : this.style !== 'relaxed'
              ? this.style
              : this.holding
                ? 'Carry'
                : this.low
                  ? 'Squat'
                  : this.raised
                    ? 'Reach'
                    : this.flexed
                      ? 'Flex'
                      : this.speed > 0.13
                        ? modes[+(this.speed > 1.75) + +(this.speed > 3.35) + +(this.speed > 5.2)]
                        : 'Idle')
  }
  updateProp(dt) {
    const o = this.object
    if (!o.free || !dt) return
    const shape = props[this.prop]
    o.v.y -= 9.81 * dt
    o.p.addScaledVector(o.v, dt)
    if (this.grip < 0.53) o.q.premultiply(rot(o.spin.x * dt, o.spin.y * dt, o.spin.z * dt)).normalize()
    const support = () => propExtent(shape, o.q, Y)
    let floor = 0
    for (const b of this.world.blocks) {
      if (b.type !== 'stand') continue
      if (Math.abs(o.p.x - b.x) > b.w / 2 + propExtent(shape, o.q, X)) continue
      if (Math.abs(o.p.z - b.z) > b.d / 2 + propExtent(shape, o.q, Z)) continue
      if (o.p.y > b.h - 0.01) floor = b.h
    }
    if (o.p.y <= floor + support()) {
      o.q.slerp(o.rest, damp(11, dt))
      o.p.y = floor + support()
      o.v.y = o.v.y < -0.58 ? -o.v.y * 0.21 : 0
      const friction = Math.exp(-11 * dt)
      o.v.x *= friction
      o.v.z *= friction
      o.spin.multiplyScalar(friction)
    }
    if (o.p.x ** 2 + o.p.z ** 2 > (this.bound - 0.25) ** 2) {
      const normal = V(o.p.x, 0, o.p.z).normalize()
      o.p.addScaledVector(normal, this.bound - 0.25 - o.p.dot(normal))
      o.v.addScaledVector(normal, -1.22 * o.v.dot(normal))
    }
  }
  // Build pelvis and spine first. Limb goals below are relative to the
  // ground frame, not the rotating thorax, for support and reach.
  pose(dt) {
    const rig = this.rig,
      g = this.gait,
      a = this.action,
      t = this.time
    const q = this.facing
    const carryOver = this.canMove ? 1 : 1 - smooth(0, 0.23, Math.max(0, a.t - (a.approach || 0)))
    const power = g.power * carryOver,
      run = g.run * carryOver,
      step = g.wave * carryOver * (a?.approach ? 1 - smooth(-0.215, -0.032, a.t - a.approach) : 1)
    const cycle = TAU * g.phase,
      breath = sin(this.breath),
      idle = sin(t * 1.37) * 0.016 * (1 - power)
    const effort = clamp(this.speed / 6 + 0.28 * this.grip + 0.2 * this.stance)
    const crouch = this.squat * 0.355 + this.landing * 0.231 + this.stance * 0.071
    const localAcc = this.accel.clone().applyQuaternion(q.clone().invert())
    const block = this.attack?.name === 'block' ? pulse(this.attack.t, 0, 0.17, 0.49, 0.73) : 0
    const jab = this.attack?.name === 'punch' ? pulse(this.attack.t, 0, 0.14, 0.18, 0.47) : 0
    const kick = this.attack?.name === 'kick' ? pulse(this.attack.t, 0.09, 0.34, 0.46, 0.8) : 0
    const chamber = this.attack?.name === 'kick' ? pulse(this.attack.t, 0, 0.17, 0.58, 0.91) : 0
    const lateral = g.offset + idle + 0.118 * chamber + 0.023 * kick + 0.05 * jab
    const leap = smooth(0.01, 0.58, this.air) * smooth(0, 0.148, this.airtime || 1)
    let h =
      (this.air > 0 ? this.floor : g.height) +
      0.932 +
      this.air -
      crouch -
      0.033 * run -
      0.035 * power +
      0.024 * power * cos(2 * cycle - 2.3) +
      0.002 * breath
    const lane = g.lane * carryOver * (1 - leap)
    const pace = smooth(0.44, 1.59, this.speed)
    // High point over a straight walking leg, low point when its heel
    // partner accepts weight. Running inverts the timing at mid-stance.
    const over = mix(0.35, (g.recovery - 1) * 0.5, run)
    const pendulum = cos(2 * cycle - TAU * over)
    const sprint = smooth(2.15, 4.2, this.speed) * run
    const cruising = 0.934 - (0.024 + 0.016 * run - 0.007 * sprint) * pace + (0.024 + 0.011 * run - 0.008 * sprint) * pace * pendulum
    h = mix(h, g.height + this.air + cruising - crouch + 0.0017 * breath, lane)
    let rootZ =
      (heavy ? -0.012 - 0.016 * this.squat : 0) +
      -0.135 * this.squat -
      0.079 * this.landing -
      0.036 * this.stance
    let tilt = 0,
      roll = 0,
      lean =
        0.025 +
        0.17 * run +
        0.06 * power +
        0.49 * crouch +
        0.116 * this.squat +
        0.17 * this.landing +
        clamp(localAcc.z * 0.014, -0.082, 0.088) +
        0.19 * this.stagger -
        this.recoil -
        0.24 * kick +
        0.135 * jab
    let twist = step * 0.16 - 0.48 * jab + 0.32 * kick + 0.41 * this.stance + this.look * 0.74 * this.ready
    let hipTurn = -0.115 * step + 0.13 * this.stance - 0.12 * jab
    lean -= lane * (0.052 * power + 0.069 * run - 0.031 * sprint)
    hipTurn += lane * step * (0.235 + 0.015 * run)
    twist -= lane * step * (0.413 + 0.075 * run)
    if (this.world.id === 4) lean += 0.174 * pulse(this.grip, 0.03, 0.63, 0.802, 1)
    const bank = -clamp(localAcc.x * 0.018, -0.16, 0.16) - this.turn * 0.014
    const u = a ? a.t - (a.approach || 0) : 0
    const vault = a?.name === 'vault' && u >= 0,
      climb = a?.name === 'climb' && u >= 0,
      miss = a?.name === 'miss' && u >= 0
    const climbReach = a?.name === 'climb' && u > -0.127
    const grounded = this.busy === 'fall' || this.busy === 'recover'
    const recover = this.busy === 'recover' ? smooth(0.24, 1.45, u) : 0
    const down = grounded ? (this.busy === 'fall' ? abs(a.angle) / 1.49 : 1 - recover) : 0
    const rolling = this.busy === 'roll'
    const tuck = rolling ? pulse(u, 0, 0.18, 0.58, 0.81) : 0
    const shoulderRoll = rolling ? -0.806 * pulse(u, 0.066, 0.218, 0.282, 0.441) : 0
    const tiltFrame = q.clone().multiply(rot(0, 0, shoulderRoll))
    // Match the end of the approach. The airborne trajectory uses the
    // measured support and ledge heights in both travel directions.
    const initialHeight = h
    if (vault) {
      const lift = pulse(u, 0, 0.37, 0.56, 0.9)
      h = a.base + 0.918 + (a.b.h - a.base - 0.573) * lift - 0.155 * pulse(u, 0.74, 0.88, 0.89, 1.02)
      roll = -0.59 * lift
      tilt = 0.81 * lift
      lean = 0.046 + 0.72 * lift
      hipTurn = 0.29 * lift
    }
    if (climb) {
      h =
        a.base +
        0.918 -
        0.122 * pulse(u, 0, 0.12, 0.12, 0.29) +
        (a.b.h - a.base - 0.706) * smooth(0.11, 0.6, u) +
        0.249 * smooth(0.67, 1.1, u) +
        0.457 * smooth(1.13, 1.61, u)
      tilt = 0.36 * pulse(u, 0.22, 0.57, 0.78, 1.21)
      lean = 0.046 + 0.72 * pulse(u, 0.19, 0.57, 1.04, 1.55)
      hipTurn = -0.4 * pulse(u, 0.4, 0.83, 1.1, 1.58)
    }
    if (vault || climb) h = mix(initialHeight, h, smooth(0, 0.092, u))
    if (miss) lean += 0.12 * sin((PI * u) / 0.7)
    if (grounded) {
      const rise = this.busy === 'recover'
      tilt = rise ? a.sign * 1.49 * (1 - smooth(0.03, a.sign > 0 ? 1.18 : 0.72, u)) : a.angle
      h =
        this.floor +
        this.air +
        (rise
          ? 0.151 + 0.219 * smooth(0, 0.61, u) + 0.548 * smooth(0.67, 1.44, u)
          : 0.151 + 0.765 * max(0, (cos(a.angle) - 0.0807) / 0.9193))
      lean = rise ? 0.046 + 0.58 * pulse(u, 0.14, 0.72, 0.87, 1.4) : 0.065 + 0.12 * down
      if (a.sign < 0) {
        const settle = rise ? 1 - smooth(0.01, 0.44, u) : smooth(0.68, 1, down)
        h -= 0.019 * settle
        tilt -= 0.034 * settle
        lean = mix(lean, -0.051, settle)
      }
      hipTurn *= 1 - down
      twist *= 1 - down
    }
    if (rolling) {
      tilt = TAU * smooth(0.06, 0.725, u)
      h = this.floor + 0.918 - 0.43 * pulse(u, 0, 0.18, 0.566, 0.81) + 0.142 * pulse(u, 0.17, 0.32, 0.43, 0.6)
      lean = 0.046 + 1.44 * tuck
      roll = 0.15 * tuck
      twist = -0.23 * tuck
    }
    if (this.busy === 'fall' && a.ballistic) {
      h = max(h, a.takeoff + a.velocity * u - 4.905 * u * u)
    }
    const entering = this.busy === 'fall' ? 1 - smooth(a.keepPose, a.blendTime, u) : 0
    if (entering) h += a.offset * entering
    const rootQ = tiltFrame.clone().multiply(rot(tilt, hipTurn, roll + bank * 0.34 + step * 0.045))
    // Lower into a predicted downhill landing before locking its foot.
    // A support-only constraint would drop the hips in one simulation step.
    if (this.canMove && this.air <= 0) {
      for (const f of g.feet) {
        const sw = f.swing
        if (!sw?.goal) continue
        const remain = sw.time - sw.age
        const projected = along(this.pos, V(lateral + f.s * hipWidth, 0, rootZ), q).addScaledVector(
          this.vel,
          remain,
        )
        const d2 = (sw.goal.x - projected.x) ** 2 + (sw.goal.z - projected.z) ** 2
        const ceiling = sw.goal.y + Math.sqrt(max(0.38, 0.852 ** 2 - d2)) - 0.004
        const preview = smooth(0.293, 0, remain) * (1 - lane)
        h = mix(h, min(h, max(h - 0.2, ceiling)), preview)
      }
      if (dt > 0 && this.lastCeiling != null)
        h = min(h, this.lastCeiling + max(0.022, dt * (1.32 + run * 0.8)))
    }
    const centre = along(this.pos, V(lateral, h, rootZ), q)
    const targets = g.feet.map((f, i) => {
      const s = f.s
      let p = f.p.clone(),
        r = f.q.clone(),
        toe = f.toe
      const goal = (x, y, z, weight, pitch = 0, side = 0) => {
        p.lerp(along(this.pos, V(x, y, z), q), weight)
        r.slerp(q.clone().multiply(rot(pitch, 0.105 * s, side)), weight)
      }
      if (this.air > 0) {
        p.y += this.air
        goal(s * 0.14, this.floor + this.air + 0.19 + 0.083 * s, 0.23 * s, leap, 0.42 - 0.29 * s)
        if (this.departureHeight > this.floor + 0.24) {
          // Clear the vertical face with the entire shoe, not just its
          // ankle. Release the trailing foot horizontally before lowering it.
          const dir = forward(r, 0, 0, 1)
          for (const b of this.world.blocks) {
            if (b.h <= this.floor + 0.24 || b.h > this.departureHeight + 0.02 || b.rise) continue
            const dx = this.pos.x - b.x,
              dz = this.pos.z - b.z
            const key = abs(dx) - b.w * 0.5 > abs(dz) - b.d * 0.5 ? 'x' : 'z'
            const sign = Math.sign(this.pos[key] - b[key])
            if (key === 'z' ? abs(p.x - b.x) > b.w * 0.5 + 0.22 : abs(p.z - b.z) > b.d * 0.5 + 0.22) continue
            const margin = 0.106 + 0.122 * max(0, -dir[key] * sign)
            const inset = (key === 'x' ? b.w : b.d) / 2 + margin - (p[key] - b[key]) * sign
            if (inset > 0 && inset < 1.1) {
              const step = smooth(0, 0.171, this.airtime)
              p[key] += inset * step * sign
              if (step < 1 && inset * (1 - step) > 0.023)
                p.y = max(p.y, b.h + 0.088 + 0.19 * abs(dir.y) + 0.069 * toe)
            }
          }
        }
      }
      if (s === -1 && chamber)
        goal(-0.14, this.floor + 0.565 + 0.49 * kick, 0.18 + 0.54 * kick, chamber, -0.14 - 0.38 * kick)
      if (vault) {
        if (u > 0.43) goal(s * stanceWidth, a.base + 0.084, s * 0.053 - 0.006, 1)
        const k = pulse(u, 0.006, 0.201, 0.61, 0.917)
        goal(-0.56 + s * 0.127, a.b.h + 0.459 - 0.12 * s, 0.129 + s * 0.11, k, 0.49)
        if (u < 0.2) {
          const border = a.edge - a.sign * 0.246
          p.z -= a.sign * max(0, (p.z - border) * a.sign) * (1 - smooth(0.125, 0.22, u))
        }
      }
      if (climb) {
        const lift = s === 1 ? smooth(0.44, 0.8, u) : smooth(0.78, 1.19, u)
        const plant = s === 1 ? smooth(0.748, 1.087, u) : smooth(1.16, 1.39, u)
        const z = a.sign * (a.edge - this.pos.z) + mix(-0.438, s === 1 ? 0.35 : 0.217, plant)
        const height = mix(max(a.base + 0.084, h - 0.826), a.b.h + 0.23, lift) - 0.146 * plant
        const raise = sin(PI * lift)
        goal(
          s * (0.141 + 0.131 * raise + (s === 1 ? 0.046 * sin(PI * plant) : 0)),
          height,
          mix(z, s * 0.053 - 0.006, smooth(1.36, 1.6, u)),
          smooth(0, 0.125, u),
          0.39 * raise,
        )
      }
      if (climb || vault) {
        toe *= 1 - smooth(0, 0.092, u)
        if (u < 0.21) {
          const dy = forward(r, 0, 0, 1).y
          p.y = max(p.y, a.base + 0.084 + max(-0.197 * dy, 0.068 * dy) + 0.076 * toe)
        }
      }
      if ((grounded && this.busy === 'recover') || rolling)
        goal(s * stanceWidth, this.floor + 0.084, s * 0.053 - 0.006, 1)
      if (grounded) {
        const planted = this.busy === 'recover' ? smooth(0.07, 0.65, u) : 0
        const foldTime = smooth(0.0, 0.75, planted)
        const dist = mix(-a.sign * 0.846, s * 0.186, foldTime)
        const footPitch = a.sign * (a.sign > 0 ? 1.09 : 1.25) * (1 - foldTime)
        const safe = a.sign > 0 ? 0.223 : 0.079
        goal(
          s * 0.166,
          this.floor + mix(safe, 0.084, foldTime) + 0.056 * sin(PI * foldTime),
          dist,
          down,
          footPitch,
          0.12 * s * (1 - foldTime),
        )
        if (a.sign > 0) p.y = max(p.y, this.floor + 0.084 + 0.147 * sin(footPitch * down))
        else p.y = max(p.y, this.floor + 0.084 + 0.015 * sin(-footPitch * down))
      }
      if (rolling) {
        const arc = rot(0, 0, shoulderRoll * 0.76).multiply(rot(tilt))
        const v = V(s * 0.174, -0.307, 0.221 + 0.087 * s).applyQuaternion(arc)
        const fold = pulse(u, 0.1, 0.27, 0.575, 0.74)
        goal(v.x, max(this.floor + 0.173, h + v.y), v.z, fold, tilt + 0.65)
        if (u < 0.21) {
          p.z -= ((0.27 * u) / 0.21) * (1 - fold) * cos(this.yaw)
          p.x -= ((0.27 * u) / 0.21) * (1 - fold) * sin(this.yaw)
        }
        p.y = max(p.y, this.floor + 0.084 + 0.148 * Math.abs(sin(tilt + 0.65)) * tuck)
      }
      // Roll about the distal metatarsal during terminal stance. The ball
      // stays put while the ankle leaves the floor.
      const hip = along(centre, V(s * hipWidth, 0, 0), rootQ)
      if (!this.action && this.air <= 0 && (f.lock || f.rollAngle)) {
        const footprint = p.clone(),
          orientation = r.clone()
        const stretch = hip.distanceTo(p) - 0.844
        const behind = V()
          .subVectors(hip, p)
          .dot(forward(r, 0, 0, 1))
        const pushOff = max(stretch * 6, (behind - 0.21) * 1.15 * run)
        const target = f.lock
          ? clamp(pushOff, 0, 0.96) * smooth(0.04, 0.29, behind) * (this.world.id === 1 ? 0.22 : 1)
          : 0
        const angle = (f.rollAngle += clamp(target - f.rollAngle, -dt * 7.5, dt * 12.4))
        if (angle > 0) {
          const pivot = V(s * 0.001, -0.056, 0.131)
          const before = pivot.clone().applyQuaternion(r)
          r.multiply(rot(angle))
          toe = -angle
          p.add(before).sub(pivot.applyQuaternion(r))
        }
        if (lane > 0 && f.lock) {
          f.support(hip, run, this.speed)
          const rollToe = f.applySupport(footprint, orientation, f.yaw)
          p.lerp(footprint, lane)
          r.slerp(orientation, lane)
          toe = mix(toe, rollToe, lane)
        } else if (lane > 0) {
          p.lerp(footprint, lane)
          r.slerp(orientation, lane)
          toe = mix(toe, f.toe, lane)
        }
      }
      if (this.canMove && this.air <= 0 && f.lock && !(s < 0 && chamber)) {
        const d2 = (hip.x - p.x) ** 2 + (hip.z - p.z) ** 2
        const ceiling = p.y + Math.sqrt(max(0.35, 0.852 ** 2 - d2)) - (hip.y - centre.y)
        centre.y = min(centre.y, max(h - 0.198, ceiling))
      }
      if (f.swing && lane > 0 && this.canMove && this.air <= 0 && !chamber) {
        const dx = hip.x - p.x,
          dz = hip.z - p.z
        const t = f.swing.age / f.swing.time
        const soft = 0.85 - 0.007 * pulse(t, 0, 0.23, 0.43, 0.96)
        const floor = hip.y - Math.sqrt(max(0.04, soft * soft - dx * dx - dz * dz))
        const clearance = p.y - floor
        p.y += lane * (Math.sqrt(clearance * clearance + 0.000054) - clearance) * 0.5
      }
      return { p, r, toe }
    })
    this.lastCeiling = this.canMove && this.air <= 0 ? centre.y : null
    hips(rig.root, centre, rootQ)
    rig.local('root', rootQ)
    rig.local('pelvis', Q())
    rig.local('lumbar', rot(lean * 0.33, twist * 0.25, bank * 0.22))
    rig.local('spine', rot(lean * 0.4, twist * 0.41, bank * 0.27))
    rig.local('chest', rot(lean * 0.27 - 0.014 * breath, twist * 0.34, bank * 0.17 - step * 0.05))
    const gaze =
      (1 - this.ready) * (0.162 * sin(t * 0.78) + 0.088 * sin(t * 1.29)) * (1 - power) +
      this.look * (1 - 0.68 * this.ready) +
      0.047 * this.turn
    const nod =
      0.047 - lean * 0.74 + 0.034 * sin(t * 0.92) - 0.19 * down + 1.91 * tuck - this.elevation * this.ready
    rig.local('neck', rot(nod * 0.39, gaze * 0.45 - twist * 0.25, 0))
    rig.local(
      'head',
      rot(nod * 0.61, gaze * 0.55 - twist * (0.6 - 0.7 * this.ready), -0.33 * bank - 0.034 * sin(t * 0.71)),
    )
    rig.local('jaw', Q())
    rig.morph[0] = (0.5 + 0.49 * breath) * (0.69 + 0.31 * effort)
    for (let i = 0; i < 2; i++) {
      const s = sides[i],
        side = suffix(s),
        { p, r, toe } = targets[i]
      const ref = tiltFrame.clone().multiply(rot(tilt, 0.155 * s + hipTurn, roll))
      if (this.canMove && this.air <= 0 && !chamber) {
        const align = wrap(g.feet[i].yaw - this.yaw)
        ref.multiply(rot(0, clamp(align * 0.52, -0.37, 0.37)))
      }
      const pole = forward(ref, (heavy ? 0.16 : 0.09) * s, 0, 1)
      if (chamber && s < 0) pole.lerp(forward(q, -0.114, 1, 0.246), chamber)
      if (grounded) {
        // Fold laterally through the kneeling transition. A sagittal pole
        // points into the floor once the trunk rotates through horizontal.
        if (this.busy === 'recover') {
          const fold = pulse(u, 0, 0.13, 0.64, 0.97)
          pole.lerp(forward(q, s * 0.68, 0.48, 0.84), fold)
        }
        if (a.sign > 0) pole.add(forward(q, s * 0.19 * down, 0, 0))
      }
      if (climb) {
        const k = s === 1 ? pulse(u, 0.3, 0.44, 0.61, 0.705) : pulse(u, 0.58, 0.9, 1.02, 1.183)
        pole.lerp(forward(q, 1.8 * s, 0.82, -0.38), k)
        if (s === 1) {
          pole.lerp(forward(q, 0.625, 1.31, 0.36), pulse(u, 0.52, 0.64, 0.94, 1.16))
          pole.lerp(forward(q, 1.22, 0.76, 1.05), pulse(u, 0.68, 0.825, 0.93, 1.18))
        }
      }
      const knee = rig.solve(
        'thigh' + side,
        'shin' + side,
        'foot' + side,
        p,
        pole,
        ref,
        2.59,
        dt *
          (grounded || rolling || this.air > 0 || (s === -1 && chamber) || ((vault || climb) && u > 0.21)
            ? 19.5
            : 0),
      )
      const ankle = rig.b['foot' + side]
      rig.world('foot' + side, r)
      // During a high swing, let the toes follow the shin. Constrain the
      // added ankle pitch by clearance at the heel and both toe edges.
      const footPlan = g.feet[i]
      if (this.canMove && !footPlan.lock && this.air <= 0 && !chamber) {
        const flex = wrap(2 * Math.atan2(ankle.local.x, ankle.local.w))
        let limit = clamp(-0.48 - flex, 0, 0.98)
        if (limit > 0) {
          const pitch = footPlan.pitch + footPlan.rollAngle
          const margin = ankle.p.y - 0.008 - 0.074 * Math.max(0, toe)
          // The toe may move towards a riser as the foot points down.
          // Bound its entire sweep, including the corners between samples.
          let top = -Infinity
          if (this.world.id === 1)
            for (const b of this.world.blocks) {
              if (b.rise) continue
              const dx = max(0, abs(ankle.p.x - b.x) - b.w / 2)
              const dz = max(0, abs(ankle.p.z - b.z) - b.d / 2)
              if (dx * dx + dz * dz < 0.233 ** 2) top = max(top, b.h)
            }
          const safe = (delta) => {
            const theta = pitch + delta
            const edge = top + 0.085 * cos(theta) + max(0.213 * sin(theta), -0.078 * sin(theta))
            return edge <= margin && clearance(ankle.p, this.world, footPlan.yaw, theta, 0.018) <= margin
          }
          if (!safe(limit)) {
            let low = 0
            for (let k = 0; k < 7; k++) {
              const mid = (limit + low) * 0.5
              if (safe(mid)) low = mid
              else limit = mid
            }
            limit = low
          }
          rig.world('foot' + side, r.multiply(rot(limit)))
        }
      }
      if (
        (rolling || vault || climb || (chamber > 0 && s === -1) || grounded) &&
        ankle.local.angleTo(Q()) > 1.24
      ) {
        ankle.local.rotateTowards(Q(), ankle.local.angleTo(Q()) - 1.24)
        rig.update(ankle)
      }
      rig.local('toe' + side, rot(toe))
      rig.update(rig.b['tip' + side])
      const m = s < 0 ? 7 : 1
      rig.morph[m + 2] = smooth(0.35, 2.2, knee)
      rig.morph[m + 3] = clamp(0.2 + effort * 0.32 + smooth(0.22, 1.88, knee) * 0.7)
      rig.morph[m + 5] = smooth(0.56, 1.96, rig.b['thigh' + side].local.angleTo(Q()))
    }
    const o = this.object
    const shape = props[this.prop]
    const handling = this.world.id === 4
    const phase = handling ? this.grip : this.ready
    const carry = smooth(0, 0.612, phase)
    const close = smooth(0.611, handling && o.free ? 0.995 : 0.819, phase)
    const opposition = smooth(0.19, 0.47, phase)
    const propQ = q
      .clone()
      .multiply(rot(-this.elevation * this.aim - 0.12 * this.recoil, this.look * this.ready, 0))
    if (!o.free) {
      o.visible = handling || carry > 0.075
      o.q.copy(propQ)
      const range = this.prop === 3
      const y = range ? 1.034 + 0.367 * this.aim : shape.span ? 1.094 : 1.155
      const hold = V(
        shape.span ? 0 : -0.295,
        y - 1.35,
        (heavy && range ? 0.535 - 0.105 * this.aim : shape.span ? 0.43 : 0.39) +
          0.11 * this.aim -
          this.recoil * 0.36,
      )
      o.p
        .copy(centre)
        .add(V(0, 0.432, 0))
        .add(hold.applyQuaternion(propQ))
      if (handling) {
        const lift = smooth(0.801, 1, this.grip)
        o.p.lerp(this.anchor, 1 - lift)
        o.q.multiply(rot(0.44 * this.tiltAmount, 0, 0.56 * this.tiltAmount)).slerp(Q(), 1 - lift)
      }
    }
    for (let i = 0; i < 2; i++) {
      const s = sides[i],
        side = suffix(s),
        m = s < 0 ? 7 : 1
      const swing = s * step
      const curl = this.flex
      const raised = max(smooth(0, 1, this.reach), miss ? smooth(0, 0.38, u) : 0)
      rig.local(
        'clavicle' + side,
        rot(
          0,
          -s * (0.079 * power * swing + 0.13 * carry + 0.13 * this.stance + 0.25 * jab * (s < 0)),
          s * (0.02 * breath + 0.265 * raised + 0.048 * curl + 0.044 * effort),
        ),
      )
      const shoulder = rig.update(rig.b['upperArm' + side])
      const rest = rot(0, 0, (-s * PI) / 6)
      const swingAngle =
        mix(
          0.117 + 0.06 * power + 0.18 * run - (0.34 + 0.37 * run) * swing,
          0.109 + 0.259 * run - (0.243 + 0.58 * run) * swing - 0.102 * run * smooth(0.25, 1, swing),
          lane,
        ) +
        0.018 * sin(1.5 * t + s)
      const elbowAngle = mix(
        0.41 + 0.14 * power + 0.89 * run + 0.13 * swing,
        0.23 + 0.076 * swing + run * (1.245 + 0.142 * swing),
        lane,
      )
      // The loose sleeve is wider than the anatomical arm. Let the
      // elbow pass beside the waist, and bring the fist across only
      // after it has cleared the front of the torso.
      const room = this.world.footwear === 'field' || a ? 0 : 1 - clamp(this.stance + carry + raised)
      const lateral = (heavy ? .182 : .116) + .064 * run + .018 * s + room * (.049 + .037 * run)
      const humerus = q.clone().multiply(rot(swingAngle, -s * .07, s * lateral))
      const cross = .12 + .19 * run - room * run * .232 * (1 - smooth(-.20,.57,swing))
      const lower = humerus.clone().multiply(rot(-elbowAngle, -s * cross, 0))
      let wrist = along(shoulder.p, V(0, -0.309, 0), humerus).add(forward(lower, 0, -0.269, 0))
      if (heavy) {
        // Limit inward swing relative to the torso even in a sharp turn.
        const local = wrist.clone().sub(centre).applyQuaternion(rootQ.clone().invert())
        const gap = 0.316 - 0.15 * smooth(0.14, 0.36, Math.abs(local.z))
        wrist.add(forward(rootQ, s * max(0, gap - s * local.x), 0, 0))
      }
      let orientation = lower
        .clone()
        .multiply(
          rot(0.119 + lane * (0.071 - 0.17 * run), -s * (0.034 + 0.22 * lane), -s * (0.075 + 0.044 * lane)),
        )
        .multiply(rest)
      let spread = 0.15 + 0.022 * sin(t * 1.75 + s) + 0.38 * effort
      let flat = 0
      const target = (x, y, z, w, pitch = -1.4, yaw = 0, roll = 0) => {
        wrist.lerp(along(centre, V(x, y, z), q), w)
        orientation.slerp(
          q
            .clone()
            .multiply(rot(pitch, yaw, roll))
            .multiply(rest),
          w,
        )
      }
      target(0.23 * s, 0.19, 0.4, this.squat + 0.3 * this.landing)
      target(0.36 * s, 0.659, 0.131, smooth(0, 1, curl), -2.85, 0, -s * 0.18)
      if (raised) {
        const angle = raised * 2.747
        const radius = 0.538
        const arc = V(s * (0.086 + 0.09 * sin(angle)), -radius * cos(angle), radius * sin(angle) + 0.053)
        wrist.lerp(along(shoulder.p, arc, q), smooth(0, 0.25, raised))
        orientation.slerp(
          q
            .clone()
            .multiply(rot(-angle - 0.238))
            .multiply(rest),
          smooth(0, 0.25, raised),
        )
      }
      target(0.488 * s, 0.359, 0.24, leap, -1.59)
      target(0.485 * s, 0.352, 0.24, this.stagger, -1.37)
      target(
        stanceWidth * s,
        0.517,
        (heavy ? 0.31 : 0.269) + 0.068 * s,
        smooth(0, 1, this.stance),
        -2.63,
        -s * 0.26,
        0.25 * s,
      )
      target(0.122 * s, 0.616, 0.305, block, -3.09)
      if (s < 0) target(-0.127, 0.483, 0.631, jab, -1.57, 0.04, 1.38)
      target((heavy ? 0.51 : 0.34) * s, 0.368, -s * 0.131, kick, -2.04)
      spread = mix(spread, 0.92, max(this.stance, curl))
      spread = mix(spread, 0.487 + 0.194 * run + 0.032 * swing, lane * (1 - carry))
      const grip = s < 0 || shape.span ? smooth(0, 1, carry) : 0
      if (grip > 0) {
        // Lead with the heel of the palm above the stand and leave
        // space on the outside for the open fingers. Oppose the thumb
        // as this clearance closes, then transfer the load to the arm.
        const reach = wristFor(o.p, o.q, s, shape)
        const sideGap = (1 - smooth(0.44, 0.622, phase)) * 0.055
        const behind = Math.min(shape.radius + 0.016, sideGap * 2.47)
        const reachArc = sin(PI * grip)
        reach.add(forward(o.q, s * (sideGap + 0.087 * reachArc), 0, -behind))
        wrist.lerp(reach, grip)
        wrist.y += (handling ? 0.165 : 0.065) * reachArc
        spread *= 1 - smooth(0, 0.44, phase)
        orientation.slerp(
          o.q
            .clone()
            .multiply(rot(-PI / 2))
            .multiply(rest),
          grip,
        )
      }
      if (this.brace && s === 1) {
        const contact = pulse(this.brace, 0.02, 0.34, 0.81, 1)
        wrist.lerp(V(0.781 - 0.097 * sin(PI * contact), 1.33, this.braceZ), contact)
        orientation.slerp(palm(s, Y, V(-1, 0, 0)), contact)
        flat = contact
      }
      if (vault || climbReach) {
        const w = vault
          ? s > 0
            ? pulse(u, 0, 0.22, 0.46, 0.73)
            : pulse(u, 0, 0.19, 0.29, 0.49)
          : pulse(u, -0.127, 0.19, 0.61, 1.07)
        wrist.lerp(
          V(this.pos.x + 0.27 * s * a.sign, a.b.h + 0.051, a.edge + a.sign * (vault ? 0.155 : 0.033)),
          w,
        )
        orientation.slerp(palm(s, forward(q, 0, 0, 1), Y), climbReach ? smooth(0, 0.78, w) : w)
        // Retract above the edge before releasing the wrist.
        if (w > 0) {
          const out = smooth(vault ? 0.44 : 0.64, vault ? 0.68 : 1.02, u)
          wrist.y += 0.24 * sin(PI * out)
          if (climbReach && u < 0.19) {
            const raise = sin(PI * w)
            wrist.y += 0.281 * raise + 0.007 * smooth(0, 0.95, w)
            wrist.x += a.sign * s * 0.138 * raise
            wrist.z -= a.sign * 0.086 * raise
            const advance = (wrist.z - shoulder.p.z) * a.sign
            wrist.z += a.sign * max(0, 0.212 - advance) * smooth(0, 0.3, w)
          }
          if (vault && s < 0) wrist.y += 0.162 * pulse(u, 0.29, 0.36, 0.43, 0.49)
        }
        flat = w
      }
      if (grounded) {
        const protect = smooth(0.04, 0.58, down)
        const slide = this.busy === 'recover' ? smooth(0.08, 0.61, u) : 0
        const fwd = a.sign > 0
        const relative = fwd ? 0.684 : -0.102
        const loc = along(
          this.pos,
          V(s * (fwd ? 0.358 : 0.421), this.floor + (fwd ? 0.046 : 0.05), mix(relative, 0.15, slide)),
          q,
        )
        wrist.lerp(loc, protect)
        orientation.slerp(palm(s, forward(q, (fwd ? 0.37 : 0.62) * s, 0, 1), Y), protect)
        flat = protect
      }
      if (rolling) {
        wrist.lerp(along(centre, V(0.281 * s, -0.037, 0.327).applyQuaternion(rot(tilt)), tiltFrame), tuck)
        orientation.slerp(
          tiltFrame
            .clone()
            .multiply(rot(tilt - 0.18, 0, -s * 0.32))
            .multiply(rest),
          tuck,
        )
        const plant = s > 0 ? pulse(u, 0.006, 0.184, 0.2, 0.349) : pulse(u, 0.005, 0.132, 0.162, 0.25)
        const j = along(this.pos, V(s * 0.362, this.floor + 0.047, 0.52 - (u - 0.14) * 4.27), q)
        wrist.lerp(j, plant)
        // Peel the wrist into the tuck as load rolls from palm to
        // outer arm. A second arc clears the thumb on first contact.
        wrist.y += 0.086 * pulse(u, 0.19, 0.24, 0.255, 0.33)
        wrist.y += 0.058 * pulse(u, 0.109, 0.176, 0.19, 0.225)
        orientation.slerp(palm(s, forward(q, -0.21 * s, 0, 1), Y), smooth(0, 0.665, plant))
        flat = plant
      }
      const ref = rootQ
        .clone()
        .multiply(rot(-2.747 * raised))
        .multiply(rest)
      const pole = forward(
        rootQ,
        s * ((heavy ? 0.82 : 0.36) + 0.38 * this.stance + 0.5 * curl),
        -0.68 - this.stance,
        -1 + 0.86 * this.stance,
      )
      if (rolling) {
        pole.lerp(forward(tiltFrame, s, 0.391, -0.27), tuck)
        pole.lerp(forward(q, s, 0.09, -0.57), pulse(u, 0.018, 0.14, 0.166, 0.27))
      }
      if (climbReach) pole.lerp(forward(q, s * 0.92, -1, -0.46), pulse(u, -0.111, 0.036, 0.24, 0.54))
      if (raised) pole.lerp(forward(ref, 0.58 * s, 0, -1), smooth(0, 0.67, raised))
      if (grounded && a.sign > 0) pole.lerp(forward(q, s * 0.83, 0.276, -0.428), smooth(0.32, 0.72, down))
      if (grounded && a.sign < 0) pole.lerp(forward(q, s, -0.34, -0.64), smooth(0.13, 0.56, down))
      const bend = rig.solve(
        'upperArm' + side,
        'forearm' + side,
        'twist' + side,
        wrist,
        pole,
        ref,
        2.53,
        dt * (rolling ? 18 : vault ? 28 : grounded ? 21 : 18.75),
      )
      // Distribute axial pronation over the forearm and the wrist.
      const fore = rig.b['forearm' + side].q
      const axis = V(0.5 * s, -Math.sqrt(0.75), 0)
      const rel = fore.clone().invert().multiply(orientation)
      const spin = clamp(wrap(2 * Math.atan2(rel.x * axis.x + rel.y * axis.y, rel.w)), -2.63, 2.63)
      const prior = rig.b['twist' + side].local
      const prevHand = rig.b['hand' + side].local.clone()
      const turn = Q().setFromAxisAngle(axis, 0.72 * spin)
      rig.local('twist' + side, dt ? prior.rotateTowards(turn, dt * 16) : turn)
      const hand = rig.world('hand' + side, orientation)
      const deviation = hand.local.angleTo(Q())
      if (deviation > 1.54) hand.local.rotateTowards(Q(), deviation - 1.54)
      if (dt) hand.local.copy(prevHand.rotateTowards(hand.local, dt * 19))
      rig.update(hand)
      fingers(rig, s, {
        curl: spread,
        grip: grip > 0 ? close : 0,
        opposition: grip > 0 ? opposition : 0,
        radius: shape.radius,
        time: t,
        flat,
        individual: this.world.id === 6 ? this.curls[side[1]] : null,
      })
      rig.morph[m] = smooth(0.33, 2.45, bend) * (0.65 + 0.35 * max(curl, grip, this.stance))
      rig.morph[m + 1] = smooth(0.45, 2.4, bend)
      rig.morph[m + 4] = smooth(0.67, 2.34, rig.b['upperArm' + side].local.angleTo(Q()))
    }
    if (entering) {
      rig.layer(a.entry, entering)
      hips(rig.root, centre, rig.b.root.q)
      rig.fk()
    }
    if (rolling || grounded || climb || vault) {
      const constrained = rolling || grounded
      const clear = clearanceByPart(
        rig,
        this.world,
        constrained ? this.floor : Infinity,
        constrained ? this.contactOffset : null,
        this.pos,
      )
      if (constrained && this.contactOffset.lengthSq() > 0) {
        // Preserve tangential momentum and remove only the velocity into
        // the wall. A short cap resolves deep interrupted poses over time.
        this.contactOffset.clampLength(0, 0.065)
        for (const k of ['x', 'z']) if (this.vel[k] * this.contactOffset[k] < 0) this.vel[k] = 0
        this.pos.add(this.contactOffset)
        rig.root.add(this.contactOffset)
        rig.fk()
      }
      const gap = Math.min(...Object.values(clear))
      if (rolling) {
        // Let the current contact patch, including the shoulder and back,
        // determine the centre height. Entry and exit remain velocity driven.
        const y =
          (0.008 + 0.021 * pulse(u, 0.44, 0.483, 0.5, 0.548) - gap) *
          (gap < 0 ? 1 : pulse(u, 0, 0.072, 0.681, 0.81))
        rig.root.y += y
        rig.fk()
      } else if (grounded && gap < 0.003) {
        rig.root.y += 0.003 - gap
        rig.fk()
      }
      this.contacts = clear
    }
  }
}

// City and wardrobe builds use low tops. Built-in lab environments mark
// the narrower anatomical foot explicitly. External stages can set
// environment.footwear to 'field' to use that profile.
export class StreetMotion extends Motion {
  constructor(id = 0, environment = world(id)) {
    super(id, { ...environment, footwear: 'lowTops' })
  }
}
export const streetPace = { walk: 1.6, run: 4.2 }
