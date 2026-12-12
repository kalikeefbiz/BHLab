import { Vector3 as V, MathUtils as M } from "three";
export const up = new V(0, 1, 0),
  axis = (a: number) => new V(Math.sin(a), 0, Math.cos(a)),
  sat = (x: number) => M.clamp(x, 0, 1);
const angle = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
export const dt = 1 / 120;
export type Course = "Studio" | "Barrier" | "Steps" | "Shuttle" | "Ice";
export const settings = {
  mass: 78,
  strength: 100,
  friction: 85,
  gravity: 9.81,
  reflex: 115,
  impulse: 190,
};
export const sides = [4, 10];
export const labels = [
  "Pelvis",
  "Spine",
  "Chest",
  "Head",
  ...["Right", "Left"].flatMap((s) =>
    ["hip", "knee", "foot", "shoulder", "elbow", "hand"].map(
      (n) => s + " " + n,
    ),
  ),
];
// Pelvis, lumbar, chest, head, then each hip, knee, ankle, shoulder, elbow, wrist.
const masses = [
  12, 9, 15, 6, 5, 4, 1.4, 2.4, 1.6, 0.6, 5, 4, 1.4, 2.4, 1.6, 0.6,
];
const radii = [
  0.142, 0.112, 0.132, 0.119, 0.098, 0.062, 0.096, 0.074, 0.044, 0.055,
];
export const links: number[][] = [
  [0, 1, 0.23],
  [1, 2, 0.235],
  [2, 3, 0.222],
  [4, 10, 0.196],
  [7, 13, 0.426],
  ...sides.flatMap((i) => [
    [0, i, 0.098],
    [i, i + 1, 0.451],
    [i + 1, i + 2, 0.445],
    [2, i + 3, 0.213],
    [i + 3, i + 4, 0.312],
    [i + 4, i + 5, 0.281],
  ]),
];
// Additional diagonals resist shoulder/pelvis collapse. Minimum spans limit flexion.
const constraints = [
  ...links,
  [0, 2, 0.462],
  [1, 3, 0.444],
  ...sides.flatMap((i) => [
    [i, i + 3, 0.475],
    [1, i, 0.25],
    [1, i + 3, 0.317],
    [i, i + 2, 0.285, 1],
    [i + 3, i + 5, 0.175, 1],
  ]),
  [5, 11, 0.145, 1],
  [6, 12, 0.121, 1],
];
const vectors = () => masses.map(() => new V());
function hinge(a: V, b: V, pole: V, l: number, r: number) {
  const d = b.clone().sub(a),
    n = Math.max(0.001, d.length());
  d.divideScalar(n);
  const x = M.clamp((l * l - r * r + n * n) / (2 * n), 0, l);
  return a
    .clone()
    .addScaledVector(d, x)
    .addScaledVector(
      pole.addScaledVector(d, -pole.dot(d)).normalize(),
      Math.sqrt(Math.max(0, l * l - x * x)),
    );
}
class Foot {
  p = new V();
  from = new V();
  goal = new V();
  phase = 1;
  duration = 0.3;
  yaw = 0;
  roll = 0;
  load = 0.5;
  constructor(public side: number) {
    this.p.set(0.135 * side, 0, 0.046 * side);
  }
}
export class Human {
  joints = vectors();
  private previous = vectors();
  private goal = vectors();
  private last = vectors();
  feet = [new Foot(-1), new Foot(1)];
  p = new V();
  v = new V();
  lean = new V();
  spin = new V();
  com = new V();
  capture = new V();
  time = 0;
  yaw = 0;
  turn = 0;
  shock = 0;
  fatigue = 0;
  breath = 0;
  brace = 0;
  hand = -1;
  fall = 0;
  air = 0;
  lift = 0;
  compression = 0;
  crouch = false;
  grab?: { index: number; target: V };
  private reaction = 0;
  private charge = 0;
  private spring = 0;
  private next = 0;
  private unstable = 0;
  private delta = new V();
  private carry = 0;
  private fallDirection = new V();
  elevation = 0;
  measured = 0;
  constructor(
    public course: Course = "Studio",
    public config = { ...settings },
  ) {
    this.targets();
    this.joints.forEach((p, i) => {
      p.copy(this.goal[i]);
      this.previous[i].copy(p);
      this.last[i].copy(p);
    });
    this.center();
  }
  get speed() {
    return this.v.length();
  }
  get power() {
    return (
      (this.config.strength * 0.01 * (1 - 0.33 * this.fatigue) * 78) /
      this.config.mass
    );
  }
  get drift() {
    return this.course === "Shuttle"
      ? 1.18 * (Math.cos(this.time * 2.7) - 1)
      : 0;
  }
  get state() {
    return this.fall > 0
      ? this.fall < 1.25
        ? "Falling"
        : "Rising"
      : this.grab
        ? labels[this.grab.index]
        : this.air > 0
          ? "Airborne"
          : this.hand >= 0
            ? "Bracing"
            : this.shock > 0.12
              ? "Recovering"
              : this.compression > 0.14
                ? "Crouched"
                : this.speed > 2
                  ? "Running"
                  : this.speed > 0.09
                    ? "Walking"
                    : this.course === "Shuttle"
                      ? "Balancing"
                      : "Standing";
  }
  ground(x: number) {
    return this.course === "Steps"
      ? M.clamp(Math.ceil((-x - 0.52) / 0.49), 0, 5) * 0.135
      : 0;
  }
  jump() {
    if (!this.air && !this.fall && !this.charge) this.charge = 0.19;
  }
  push(impulse: V, index = 2) {
    const dv = impulse.clone().divideScalar(this.config.mass).clampLength(0, 6);
    this.previous[index].addScaledVector(dv, -dt * 2.3);
    this.v.add(new V(dv.x, 0, dv.z));
    this.spin.addScaledVector(dv, 2.7 * this.joints[index].y);
    this.shock += dv.length() * 0.32;
    this.reaction = this.config.reflex / 1000;
  }
  private center() {
    this.com.setScalar(0);
    this.joints.forEach((p, i) => this.com.addScaledVector(p, masses[i] / 72));
  }
  step(intent: V) {
    const c = this.config,
      g = c.gravity,
      old = this.drift;
    this.time += dt;
    const shift = this.drift - old;
    const mu = this.course === "Ice" ? 0.105 : c.friction * 0.01;
    const oldX = this.com.x,
      oldZ = this.com.z;
    this.center();
    this.measured +=
      (Math.hypot(this.com.x - oldX, this.com.z - oldZ) / dt - this.measured) *
      0.085;
    this.elevation += (this.ground(this.p.x) - this.elevation) * 0.115;
    this.shock *= Math.exp(-2.55 * dt);
    this.reaction = Math.max(0, this.reaction - dt);
    this.fatigue = sat(
      this.fatigue + dt * (0.026 * this.speed + 0.08 * this.shock - 0.039),
    );
    this.breath += dt * (1.47 + this.fatigue * 2.5 + this.speed * 0.3);
    if (this.fall) {
      this.fall += dt;
      if (this.fall < 1.25) {
        this.p.copy(this.joints[0]);
        this.p.y = 0;
      }
      this.capture.copy(this.com);
      this.capture.y = 0;
      this.v.setScalar(0);
      this.turn = 0;
      this.lean.setScalar(0);
      this.spin.setScalar(0);
      this.hand = -1;
      if (this.fall > 1.25) {
        this.compression = 0.47 * sat((2.6 - this.fall) / 0.96);
        for (const f of this.feet) {
          f.p
            .copy(this.p)
            .addScaledVector(axis(this.yaw + Math.PI / 2), f.side * 0.17);
          f.p.y = this.ground(f.p.x);
          f.yaw = this.yaw;
          f.phase = 1;
          f.roll = 0;
        }
        if (this.fall > 2.65) this.fall = 0;
      }
    } else {
      const delta = angle(Math.atan2(intent.x, intent.z) - this.yaw);
      this.turn +=
        ((intent.lengthSq() > 0.003 ? M.clamp(delta * 7, -5.4, 5.4) : 0) -
          this.turn) *
        dt *
        13;
      this.yaw += this.turn * dt;
      const desired = axis(this.yaw).multiplyScalar(
        intent.length() ** 1.48 *
          (this.crouch ? 1 : 3.38) *
          sat(1.32 - Math.abs(delta) * 0.62) *
          Math.sqrt(Math.min(1.3, this.power)),
      );
      const acc = desired
        .sub(this.v)
        .multiplyScalar(6)
        .clampLength(
          0,
          this.air
            ? 0.6
            : Math.min(mu * g, 8.7 * this.power) * (this.reaction ? 0.18 : 1),
        );
      if (this.grab) {
        const pull = this.grab.target
          .clone()
          .sub(this.joints[this.grab.index])
          .clampLength(0, 0.85);
        pull.y = 0;
        acc.addScaledVector(pull, (23 * 78) / c.mass);
        this.spin.addScaledVector(pull, dt * 35);
        this.shock = Math.max(this.shock, pull.length());
      }
      const support = this.feet.filter((f) => f.phase === 1);
      const center = new V();
      for (const f of support) center.add(f.p);
      center.divideScalar(Math.max(1, support.length));
      this.capture.copy(this.com).addScaledVector(this.v, Math.sqrt(0.96 / g));
      this.capture.y = 0;
      center.y = 0;
      const offset = this.capture.clone().sub(center);
      if (!this.air && support.length && this.shock > 0.1)
        acc.addScaledVector(
          offset.clone().clampLength(0, 0.48),
          g * sat(this.shock),
        );
      this.v.addScaledVector(acc, dt).clampLength(0, 6);
      this.p.addScaledVector(this.v, dt);
      if (this.course === "Shuttle") {
        // Static friction saturates when the deck reverses under the support foot.
        const change = this.air
          ? 0
          : M.clamp(shift / dt - this.carry, -mu * g * dt, mu * g * dt);
        this.carry += change;
        this.p.x += this.carry * dt;
        this.spin.x -= change * 1.95;
        this.shock = Math.max(
          this.shock,
          Math.min(0.54, 0.31 * Math.abs(shift / dt - this.carry)),
        );
      }
      this.spin
        .addScaledVector(acc, dt * 1.6)
        .addScaledVector(this.lean, -91 * dt * this.power)
        .multiplyScalar(Math.exp(-10 * dt));
      this.lean.addScaledVector(this.spin, dt).clampLength(0, 0.72);
      this.lean.y = 0;
      this.brace = Math.max(0, this.brace - dt);
      if (this.course === "Barrier") {
        if (this.hand >= 0 && this.v.x < 0) {
          this.v.x = Math.min(0, this.v.x + dt * 21 * this.power);
          this.spin.x += dt * 5;
          this.brace = 0.32;
        }
        if (this.p.x < -0.71) {
          this.p.x = -0.71;
          if (this.v.x < -0.7) {
            this.shock -= this.v.x * 0.2;
            this.spin.x -= this.v.x * 2;
          }
          this.v.x = Math.max(0, -0.15 * this.v.x);
          this.brace = 0.45;
        }
      }
      const risk =
        offset.length() > 0.92 * this.power ** 0.45 &&
        this.shock > 0.45 &&
        this.hand < 0 &&
        !this.air;
      this.unstable = M.clamp(this.unstable + (risk ? dt : -dt * 2), 0, 1);
      if (this.unstable > 0.115 && this.course !== "Shuttle") {
        this.fall = dt;
        this.unstable = 0;
        this.fallDirection.copy(this.v).normalize();
        this.previous.forEach((q, i) =>
          q
            .copy(this.joints[i])
            .addScaledVector(this.v, -dt * (i === 3 ? 1.15 : 0.64)),
        );
      }
      if (
        this.charge > 0 &&
        (this.charge = Math.max(0, this.charge - dt)) === 0
      )
        this.lift = 3 * Math.sqrt(this.power);
      this.spring +=
        ((this.charge ? 0.26 : this.crouch ? 0.322 : 0) - this.compression) *
          340 *
          dt -
        this.spring * 23 * dt;
      this.compression = M.clamp(this.compression + this.spring * dt, 0, 0.42);
      this.lift -= g * dt;
      this.air += this.lift * dt;
      if (this.air <= 0) {
        if (this.lift < -1) this.spring -= this.lift * 1.9;
        this.air = this.lift = 0;
      }
      this.plan(shift, mu);
    }
    this.targets();
    this.solve();
  }
  private plan(shift: number, mu: number) {
    const speed = this.speed,
      duration = 0.35 - 0.187 * sat(speed / 3);
    const ideal = (f: Foot, t: number) => {
      const p = this.p
        .clone()
        .addScaledVector(this.v, t)
        .addScaledVector(
          axis(this.yaw + Math.PI / 2),
          f.side * (0.135 - 0.054 * sat(speed) + 0.067 * sat(this.shock)),
        );
      p.addScaledVector(this.lean, 0.29 * sat(this.shock));
      if (this.course === "Barrier") p.x = Math.max(p.x, -0.832);
      p.y = this.ground(p.x);
      return p;
    };
    if (this.air) {
      for (const f of this.feet) {
        f.p.lerp(ideal(f, 0.045 * f.side), dt * 18);
        f.p.y = this.ground(this.p.x) + this.air * (1.08 + 0.28 * f.side);
        f.phase = 1;
        f.yaw = this.yaw;
        f.roll = 0.34;
        f.load = 0;
      }
      return;
    }
    for (const f of this.feet)
      if (f.phase === 1) {
        f.p.x += shift * sat(0.13 + mu * 1.2);
        if (mu < 0.32) f.p.addScaledVector(this.v, dt * (1 - mu * 3));
        f.p.y = this.ground(f.p.x);
        f.roll = 0;
      }
    const f = this.feet.find((x) => x.phase < 1);
    if (f) {
      f.phase = sat(f.phase + dt / f.duration);
      const u = f.phase;
      f.goal.lerp(ideal(f, (1.46 - u) * f.duration), sat(dt * 26 * (1 - u)));
      f.p.lerpVectors(f.from, f.goal, u * u * (3 - 2 * u));
      f.p.y = Math.max(
        this.ground(f.p.x),
        f.p.y +
          Math.sin(Math.PI * u) *
            (0.061 + 0.034 * speed + Math.abs(f.goal.y - f.from.y) * 0.66),
      );
      f.yaw += angle(this.yaw - f.yaw) * sat(dt * 20);
      f.roll = Math.sin(Math.PI * 2 * u) * (0.18 + 0.08 * speed);
    } else if (!this.reaction) {
      const errors = this.feet.map(
        (f) =>
          f.p.distanceTo(ideal(f, duration * 0.64)) +
          0.12 * Math.abs(angle(this.yaw - f.yaw)),
      );
      if (Math.max(...errors) > 0.108) {
        if (errors[1 - this.next] > errors[this.next] + 0.125)
          this.next = 1 - this.next;
        const leg = this.feet[this.next];
        this.next = 1 - this.next;
        leg.phase = 0;
        leg.from.copy(leg.p);
        leg.goal.copy(ideal(leg, duration * 1.46));
        leg.duration = duration;
      }
    }
    const [a, b] = this.feet,
      d = b.p.clone().sub(a.p);
    const w = sat(
      this.com.clone().sub(a.p).dot(d) / Math.max(0.001, d.lengthSq()),
    );
    b.load = b.phase < 1 ? 0 : a.phase < 1 ? 1 : w;
    a.load = 1 - b.load;
  }
  private targets() {
    const t = this.time,
      F = axis(this.yaw),
      R = axis(this.yaw + Math.PI / 2),
      [a, b] = this.feet;
    const run = sat(this.speed / 3),
      wave = Math.sin(this.breath);
    const stride = b.p.clone().sub(a.p).dot(F);
    const shift =
      0.039 * Math.sin(t * 1.17) * (1 - run) + 0.026 * (a.p.y - b.p.y) * 5;
    const hips = this.goal[0]
      .copy(this.p)
      .addScaledVector(R, shift)
      .addScaledVector(F, -0.43 * this.compression);
    const phase = a.phase < 1 ? a.phase : b.phase;
    const bounce = run * 0.026 * Math.cos(2 * Math.PI * phase);
    hips.y =
      bounce +
      this.elevation +
      0.967 +
      this.air -
      this.compression +
      0.004 * wave -
      0.061 * run -
      0.065 * stride * stride;
    if (this.course === "Steps")
      hips.y = Math.min(hips.y, Math.min(a.p.y, b.p.y) + 0.969);
    const slope = F.clone()
      .multiplyScalar(0.058 + this.compression * 1.24 + 0.145 * run)
      .add(this.lean)
      .addScaledVector(R, this.turn * 0.044 - shift);
    const spine = this.goal[1]
      .copy(hips)
      .addScaledVector(
        up.clone().addScaledVector(slope, 0.72).normalize(),
        0.23,
      );
    const chest = this.goal[2]
      .copy(spine)
      .addScaledVector(
        up.clone().addScaledVector(slope, 1.2).normalize(),
        0.235,
      );
    this.goal[3]
      .copy(chest)
      .addScaledVector(
        up
          .clone()
          .addScaledVector(slope, 0.39)
          .addScaledVector(F, 0.11)
          .normalize(),
        0.222,
      );
    this.hand = -1;
    for (const [j, f] of this.feet.entries()) {
      const i = sides[j],
        s = f.side;
      const hip = this.goal[i]
        .copy(hips)
        .addScaledVector(R, s * 0.098)
        .addScaledVector(F, s * 0.082 * stride);
      // Transfer support onto the toe before release. Raise the ankle around
      // the metatarsal pivot and carry that rotation into early swing.
      const trail = this.p.clone().sub(f.p).dot(F);
      if (f.phase === 1 && !this.air)
        f.roll = 0.49 * sat((trail - 0.095) * 5) * run;
      const toe = Math.max(0, Math.sin(f.roll)) * 0.177;
      const ankle = this.goal[i + 2]
        .copy(f.p)
        .addScaledVector(
          up,
          0.096 + Math.max(toe - f.p.y + this.ground(f.p.x), 0),
        );
      this.goal[i + 1].copy(
        hinge(hip, ankle, F.clone().addScaledVector(R, 0.14 * s), 0.451, 0.445),
      );
      const yaw =
        this.yaw + 0.29 * stride + this.turn * 0.05 + 0.042 * Math.sin(t);
      const shoulder = this.goal[i + 3]
        .copy(chest)
        .addScaledVector(axis(yaw + Math.PI / 2), 0.213 * s);
      shoulder.y += wave * 0.005 - s * slope.dot(R) * 0.135;
      const reflex = sat(this.shock + this.air * 0.7);
      const swing =
        trail * 1.48 -
        0.16 +
        0.049 * Math.sin(1.6 * t + s) +
        2.8 * this.compression;
      const bend = 0.46 + run * 1.24 + reflex * 0.59;
      const reach = (x: number) =>
        R.clone()
          .multiplyScalar(s * (0.195 + 0.98 * reflex + 0.07 * run))
          .addScaledVector(up, -Math.cos(x))
          .addScaledVector(F, Math.sin(x))
          .normalize();
      const e = this.goal[i + 4]
        .copy(shoulder)
        .addScaledVector(reach(swing - bend * 0.5), 0.312);
      const wrist = this.goal[i + 5]
        .copy(e)
        .addScaledVector(reach(swing + bend * 0.5), 0.281);
      if (this.fall > 0 && this.fall < 0.52) {
        const joint = this.joints[i + 3];
        const intercept = joint
          .clone()
          .addScaledVector(this.fallDirection, 0.34)
          .addScaledVector(R, 0.18 * s);
        intercept.y = this.ground(intercept.x) + 0.07;
        wrist.copy(intercept).sub(joint).clampLength(0, 0.59).add(joint);
      }
      if (
        this.course === "Barrier" &&
        shoulder.x < -0.33 &&
        s * R.x < 0.12 &&
        (this.v.x < -0.12 || this.brace || this.p.x < -0.55)
      ) {
        const goal = new V(-0.889, 1.075, this.p.z + 0.206 * s);
        const gap = shoulder.distanceTo(goal);
        wrist
          .lerp(goal, sat((0.83 - gap) * 5))
          .sub(shoulder)
          .clampLength(0, 0.592)
          .add(shoulder);
        e.copy(
          hinge(
            shoulder,
            wrist,
            R.clone().multiplyScalar(s).addScaledVector(up, -1),
            0.312,
            0.281,
          ),
        );
        if (gap < 0.606 && this.joints[i + 5].distanceTo(goal) < 0.126)
          this.hand = i + 5;
      }
    }
  }
  // Damped target-relative Verlet motors and inverse-mass Gauss-Seidel projections.
  private solve() {
    const strength = this.fall ? sat((this.fall - 1.25) * 1.6) : 1;
    const d = this.delta;
    this.joints.forEach((p, i) => {
      const q = this.previous[i],
        goal = this.goal[i];
      d.subVectors(p, q);
      q.copy(p);
      const ankle = i === 6 || i === 12;
      const protect =
        (i === 9 || i === 15) && this.fall > 0 && this.fall < 0.52;
      const k = protect
        ? 0.03
        : strength *
          sat(0.73 * this.power) *
          (ankle ? 0.76 : i === 3 ? 0.058 : 0.127);
      const damping = Math.min(0.92, 1.53 * Math.sqrt(k));
      p.addScaledVector(d, 0.994 - damping);
      d.subVectors(goal, this.last[i]);
      p.addScaledVector(d, damping);
      d.subVectors(goal, p).clampLength(0, 0.21);
      p.addScaledVector(d, k);
      p.y -= this.config.gravity * dt * dt * (1 - strength);
      if (this.grab?.index === i)
        p.addScaledVector(
          d.subVectors(this.grab.target, p).clampLength(0, 0.29),
          0.34,
        );
      this.last[i].copy(goal);
    });
    for (let iter = 0; iter < 7; iter++) {
      for (const [i, j, len, min] of constraints) {
        const a = this.joints[i],
          b = this.joints[j];
        d.subVectors(b, a);
        const dist = Math.max(0.00001, d.length());
        if (min && dist > len) continue;
        const wa = 1 / masses[i],
          wb = 1 / masses[j];
        d.multiplyScalar((dist - len) / dist / (wa + wb));
        a.addScaledVector(d, wa);
        b.addScaledVector(d, -wb);
      }
      this.joints.forEach((p, i) => {
        const radius = radii[i >= 10 ? i - 6 : i],
          floor = this.ground(p.x) + radius;
        if (
          !this.fall &&
          (i === 6 || i === 12) &&
          this.feet[i === 6 ? 0 : 1].phase === 1 &&
          this.grab?.index !== i &&
          !this.air
        ) {
          // Yield under overextension instead of allowing unbounded shin stretch.
          const hip = this.joints[i - 2];
          p.lerp(
            this.goal[i],
            0.85 * sat((0.925 - hip.distanceTo(this.goal[i])) / 0.035),
          );
        }
        if (p.y < floor) {
          p.y = floor;
          if (this.fall) {
            const q = this.previous[i];
            q.x += (p.x - q.x) * 0.08;
            q.z += (p.z - q.z) * 0.08;
          }
        }
        if (this.course === "Barrier" && p.y < 1.035 + radius)
          p.x = Math.max(p.x, -0.944 + radius);
      });
    }
  }
}
