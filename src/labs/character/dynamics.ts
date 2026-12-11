import { Vector3 as V, MathUtils } from "three";
export const clamp = (x: number) => MathUtils.clamp(x, 0, 1);
export const up = new V(0, 1, 0);
export const axis = (yaw: number) => new V(Math.sin(yaw), 0, Math.cos(yaw));
const angle = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
class Foot {
  p = new V();
  start = new V();
  target = new V();
  yaw = 0;
  phase = 1;
  duration = 0.3;
  constructor(public side: number) {
    this.p.set(0.135 * side, 0, 0.045 * side);
  }
}
// SI units. Horizontal control is force limited. The support planner recaptures
// the moving centre of mass with alternating, world-anchored foot placements.
export class Human {
  p = new V();
  v = new V();
  lean = new V();
  spin = new V();
  yaw = 0;
  turn = 0;
  feet = [new Foot(-1), new Foot(1)];
  mass = 78;
  time = 0;
  shock = 0;
  compression = 0;
  spring = 0;
  vertical = 0;
  crouch = false;
  next = 0;
  charge = 0;
  wall = false;
  wallX = 1.1;
  contact = 0;
  get speed() {
    return Math.hypot(this.v.x, this.v.z);
  }
  get state() {
    return this.p.y > 0
      ? "Airborne"
      : this.contact > 0
        ? "Bracing"
        : this.shock > 0.19
          ? "Recovering"
          : this.compression > 0.15
            ? "Crouching"
            : this.speed > 2
              ? "Running"
              : this.speed > 0.1
                ? "Walking"
                : this.feet.some((f) => f.phase < 1)
                  ? "Settling"
                  : "Standing";
  }
  push(impulse: V) {
    const dv = impulse.clone().divideScalar(this.mass).clampLength(0, 4);
    this.v.add(dv);
    this.spin.addScaledVector(dv, 3);
    this.shock = Math.min(1.5, this.shock + dv.length() * 0.38);
  }
  jump() {
    if (!this.p.y && !this.charge) this.charge = 0.18;
  }
  step(dt: number, input: V) {
    this.time += dt;
    const grounded = this.p.y <= 0;
    this.contact = Math.max(0, this.contact - dt);
    this.shock *= Math.exp(-2.25 * dt);
    if (this.charge > 0 && (this.charge = Math.max(0, this.charge - dt)) === 0)
      this.vertical = 3.05 * Math.sqrt(78 / this.mass);
    this.spring +=
      ((this.charge ? 0.255 : this.crouch ? 0.31 : 0) - this.compression) *
        310 *
        dt -
      this.spring * 23 * dt;
    this.compression = MathUtils.clamp(
      this.compression + this.spring * dt,
      0,
      0.38,
    );
    this.vertical -= 9.81 * dt;
    this.p.y += this.vertical * dt;
    if (this.p.y <= 0) {
      if (this.vertical < -1) this.spring += -this.vertical * 1.95;
      this.vertical = this.p.y = 0;
    }
    const delta = angle(Math.atan2(input.x, input.z) - this.yaw);
    this.turn +=
      ((input.lengthSq() > 0.002 ? MathUtils.clamp(delta * 7, -5, 5) : 0) -
        this.turn) *
      dt *
      14;
    this.yaw += this.turn * dt;
    const target = axis(this.yaw).multiplyScalar(
      input.length() ** 1.5 *
        (this.crouch ? 1 : 3.35) *
        clamp(1.25 - Math.abs(delta) * 0.6),
    );
    // A disturbed stance can only brake through the planted support.
    // Approximate the inverted pendulum about the centre of pressure.
    const support = this.feet.filter((f) => f.phase === 1);
    const cop = new V();
    for (const foot of support) cop.add(foot.p);
    cop.divideScalar(Math.max(1, support.length));
    const offset = this.p.clone().sub(cop);
    offset.y = 0;
    const acc = target
      .sub(this.v)
      .multiplyScalar(6)
      .clampLength(0, (grounded ? 620 : 55) / this.mass / (1 + this.shock));
    if (grounded && support.length)
      acc.addScaledVector(
        offset.clampLength(0, 0.48),
        9.81 * clamp(this.shock),
      );
    this.v.addScaledVector(acc, dt);
    this.p.addScaledVector(this.v, dt);
    if (this.wall && this.p.x > this.wallX - 0.38) {
      this.p.x = this.wallX - 0.38;
      if (this.v.x > 0.35) {
        this.shock += this.v.x * 0.15;
        this.spin.x -= this.v.x * 2;
      }
      this.v.x = Math.min(0, -this.v.x * 0.18);
      this.contact = 0.25;
    }
    this.spin
      .addScaledVector(acc, dt * 1.6)
      .addScaledVector(this.lean, -95 * dt)
      .multiplyScalar(Math.exp(-10 * dt));
    this.lean.addScaledVector(this.spin, dt).clampLength(0, 0.52);
    const speed = this.speed,
      duration = 0.35 - 0.183 * clamp(speed / 3);
    const ideal = (f: Foot, t: number) => {
      const point = this.p
        .clone()
        .addScaledVector(this.v, t)
        .addScaledVector(this.lean, 0.36 * clamp(this.shock))
        .addScaledVector(
          axis(this.yaw + Math.PI / 2),
          f.side * (0.135 - 0.052 * clamp(speed) + this.shock * 0.05),
        );
      point.y = 0;
      if (this.wall) point.x = Math.min(point.x, this.wallX - 0.14);
      return point;
    };
    if (this.p.y > 0) {
      for (const f of this.feet) {
        f.p.lerp(ideal(f, 0.042 * f.side), dt * 16);
        f.p.y = this.p.y * (1 + 0.3 * f.side);
        f.phase = 1;
        f.yaw = this.yaw;
      }
      return;
    }
    const active = this.feet.find((f) => f.phase < 1);
    if (active) {
      const f = active;
      f.phase = clamp(f.phase + dt / f.duration);
      const u = f.phase;
      f.target.lerp(
        ideal(f, (1.48 - u) * f.duration),
        clamp(dt * 24 * (1 - u)),
      );
      f.p.lerpVectors(f.start, f.target, u * u * (3 - 2 * u));
      f.p.y = Math.sin(Math.PI * u) * (0.062 + 0.035 * speed);
      f.yaw += angle(this.yaw - f.yaw) * clamp(dt * 19);
    } else {
      const errors = this.feet.map(
        (f) =>
          f.p.distanceTo(ideal(f, duration * 0.65)) +
          0.13 * Math.abs(angle(this.yaw - f.yaw)),
      );
      if (Math.max(...errors) > 0.115) {
        if (errors[1 - this.next] > errors[this.next] + 0.12)
          this.next = 1 - this.next;
        const f = this.feet[this.next];
        this.next = 1 - this.next;
        f.start.copy(f.p);
        f.target.copy(ideal(f, duration * 1.48));
        f.phase = 0;
        f.duration = duration;
      }
      for (const f of this.feet) f.p.y = 0;
    }
  }
}
