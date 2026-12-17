// Somatic motor system: the character's "nervous system". It never plays an animation. Every frame it senses
// the simulated body (centre of mass, momentum, foot loading, tilt), decides what the body is trying to do,
// and expresses that as muscle targets plus a bounded balance reserve. Movement emerges from the physics:
//
//  • Balance: the capture point (where the body must step to come to rest, from the linear inverted pendulum)
//    is compared with the support polygon of the planted feet. Inside: ankle/hip strategy. Outside: step to
//    it. Unreachable: fall, with protective reflexes.
//  • Locomotion: a gait clock schedules swing phases; every swing foot re-plans its landing continuously from
//    the predicted capture point, so walking, stopping, turning and push recovery are one mechanism.
//  • Reflexes: arms counter-rotate and abduct under threat, reach for nearby surfaces and grip them, brace
//    toward the ground, tuck the head; the body goes limp on hard impacts, then gets up.
//  • Physical traits: mass, strength and build change acceleration limits, turn rates, step reach, muscle
//    stiffness and the balance reserve, so a heavy or weak body carries itself differently.
//
// The balance reserve is a small set of force-limited "virtual" forces on the pelvis and chest standing in
// for the net effect of ankle torque and ground reaction that a far richer muscle model would produce. It is
// bounded and switched off whenever the feet cannot provide it (airborne, falling, lying down).

import { Noise1, Q, Rng, V3, approach, clamp, lerp, smooth, wrapAngle } from "../math";
import { Attachment, Body, StaticBox, World } from "../physics/xpbd";
import { SEGMENTS, Seg, Skeleton } from "../body";
import { segmentRotation, twoBone } from "./ik";

export interface Intent {
  /** Desired horizontal movement direction in world space, magnitude 0..1 (stick deflection). */
  move: V3;
  run: boolean;
  crouch: boolean;
  /** Edge-triggered. */
  jump: boolean;
  /** Point of interest the eyes and head should follow, if any. */
  lookAt: V3 | null;
}

export type Mode = "stand" | "move" | "air" | "fall" | "down" | "getup";

interface Foot {
  side: 0 | 1; seg: "footL" | "footR";
  planted: boolean;
  /** Sole origin (ankle projected onto the sole) in world. */
  ground: V3; yaw: number; pitch: number;
  t: number; dur: number; from: V3; fromYaw: number; to: V3; toYaw: number; clearance: number; recovery: boolean;
  load: number; lastLand: number;
}

export interface Telemetry {
  mode: Mode; label: string;
  com: V3; comVel: V3; capture: V3; support: V3[]; authority: number; speed: number;
  stepCount: number; threat: number; exertion: number; grip: boolean; heading: number;
}

const UP = new V3(0, 1, 0);
const _v1 = new V3(), _v2 = new V3(), _v3 = new V3(), _v4 = new V3(), _v5 = new V3(), _v6 = new V3();
const _q1 = new Q(), _q2 = new Q(), _q3 = new Q();

export class MotorController {
  readonly sk: Skeleton;
  mode: Mode = "stand";
  modeTime = 0;
  label = "Standing";
  heading = 0;
  private headingRate = 0;
  vRef = new V3();
  comRef = new V3();
  private feet: [Foot, Foot];
  private phase = 0;
  private clockOn = false;
  private nextSwing: 0 | 1 = 0;
  private swingDue = false;
  running = false;
  private stopping = false;
  private swingFrac = 0.38;
  private cycleRate = 0.9;
  authority = 1;
  private authTarget = 1;
  tone = 1;
  /** Desired world orientations of every segment this frame (pose layer). */
  private des = {} as Record<Seg, Q>;
  private rel = {} as Record<string, Q>;
  com = new V3(); comVel = new V3(); capture = new V3();
  support: V3[] = [];
  private omega = 3.2;
  threat = 0;
  exertion = 0;
  breathPhase = 0;
  breath = 0;
  private noise = [new Noise1(3), new Noise1(7), new Noise1(11), new Noise1(19), new Noise1(23)];
  private rng = new Rng(1234);
  private weightSide = 0;
  private weightTarget = 0;
  private nextShift = 4;
  private time = 0;
  stepCount = 0;
  private recoverySteps = 0;
  private crouch = 0;
  private landDip = 0;
  private landSoft = 0;
  private jumpState: "none" | "load" | "launch" = "none";
  private jumpT = 0;
  private airTime = 0;
  private noGround = 0;
  private fallDir = new V3(0, 0, 1);
  private severity = 0;
  private getupKind: "prone" | "supine" = "prone";
  private getupYaw = 0;
  private stillTime = 0;
  grip: Attachment | null = null;
  private gripHand: 0 | 1 = 0;
  private reach: { hand: 0 | 1; point: V3; normal: V3; box: StaticBox } | null = null;
  private gripTime = 0;
  private flinch = 0;
  private flinchDir = new V3();
  lookAt: V3 | null = null;
  gaze = new V3(0, 1.6, 2);
  private glanceT = 0;
  private glance = new V3();
  blink = 0;
  private blinkT = 2;
  private standH: number;
  private legLen: number;
  /** Joint names whose tone is overridden this frame. */
  private toneMap: Record<string, number> = {};
  /** Optional world grabs from outside (touch); the controller treats them as disturbances. */
  externalPull = 0;

  constructor(public world: World, sk: Skeleton) {
    this.sk = sk;
    const L = sk.lm;
    this.standH = sk.bindPos.pelvis.y - 0.004 * L.H;
    this.legLen = L.thighLen + L.shinLen;
    const mkFoot = (side: 0 | 1): Foot => ({
      side, seg: side === 0 ? "footL" : "footR", planted: true,
      ground: new V3(L.ankle[side].x, 0, L.ankle[side].z), yaw: 0, pitch: 0,
      t: 0, dur: 0.4, from: new V3(), fromYaw: 0, to: new V3(), toYaw: 0, clearance: 0.06, recovery: false, load: 0.5, lastLand: 0,
    });
    this.feet = [mkFoot(0), mkFoot(1)];
    for (const s of SEGMENTS) this.des[s] = new Q();
    for (const j of sk.joints) this.rel[j.name] = new Q();
    world.onSubstep = (h) => this.applyAssist(h);
    this.placeAt(0, 0, 0);
  }

  placeAt(x: number, z: number, yaw: number) {
    this.sk.reset(x, z, yaw);
    this.heading = yaw;
    const q = new Q().setAxisAngle(0, 1, 0, yaw);
    for (const f of this.feet) {
      const a = this.sk.lm.ankle[f.side];
      f.ground.set(a.x, 0, a.z).applyQ(q).add(new V3(x, 0, z));
      f.ground.y = this.world.heightAt(f.ground.x, f.ground.z, 10);
      f.yaw = yaw; f.pitch = 0; f.planted = true;
    }
    this.vRef.set(0, 0, 0);
    this.sk.com(this.com); this.comRef.copy(this.com);
    this.setMode("stand");
    this.authority = 1;
  }

  private setMode(m: Mode) { if (this.mode !== m) { this.mode = m; this.modeTime = 0; } }

  get m() { return this.sk.physique.mass; }
  /** Physical capability factors: strength relative to body weight governs how briskly the body moves. */
  get power() { const p = this.sk.physique; return clamp(p.strength * (0.8 + 0.4 * p.muscle) * Math.pow(75 / p.mass, 0.45), 0.25, 1.8); }

  // ───────────────────────────────────────────────────────────── sensing
  private sense(dt: number) {
    const sk = this.sk;
    sk.com(this.com); sk.comVel(this.comVel);
    const g = this.groundUnder(this.com);
    const z = Math.max(0.35, this.com.y - g);
    this.omega = Math.sqrt(9.81 / z);
    this.capture.set(this.com.x + this.comVel.x / this.omega, g, this.com.z + this.comVel.z / this.omega);
    for (const f of this.feet) {
      const b = sk.bodies[f.seg];
      const l = b.touching ? clamp(b.contactImpulse / (this.m * 9.81 * dt), 0, 2) : 0;
      f.load += (l - f.load) * approach(25, dt);
    }
    this.support = this.supportPolygon();
  }

  private groundUnder(p: V3) { return this.world.heightAt(p.x, p.z, p.y - 0.2); }

  /** Convex hull of the planted feet's sole outlines. */
  private supportPolygon(): V3[] {
    const pts: V3[] = [];
    const L = this.sk.lm;
    for (const f of this.feet) {
      if (!f.planted) continue;
      const fq = _q1.setAxisAngle(0, 1, 0, f.yaw);
      const heelZ = L.heel[0].z - L.ankle[0].z, toeZ = L.toe[0].z - L.ankle[0].z, w = L.footHalfWidth;
      for (const [x, zz] of [[w, heelZ], [-w, heelZ], [w * 1.2, toeZ * 0.9], [-w * 1.1, toeZ * 0.9]]) {
        pts.push(new V3(x, 0, zz).applyQ(fq).add(f.ground));
      }
    }
    return hull2(pts);
  }

  // ───────────────────────────────────────────────────────────── main update
  update(dt: number, intent: Intent) {
    this.time += dt; this.modeTime += dt;
    this.sense(dt);
    this.lookAt = intent.lookAt;
    const p = this.sk.physique;
    const pow = this.power;
    const speedNow = Math.hypot(this.comVel.x, this.comVel.z);
    this.exertion = clamp(this.exertion + dt * (speedNow > 2.5 ? 0.06 : speedNow > 1 ? 0.004 : -0.025) / Math.max(0.4, p.strength), 0, 1);
    this.threat = Math.max(0, this.threat - dt * 1.5);
    this.flinch = Math.max(0, this.flinch - dt * 2.5);
    this.detectImpacts();

    switch (this.mode) {
      case "stand": case "move": this.updateGrounded(dt, intent, pow); break;
      case "air": this.updateAir(dt); break;
      case "fall": this.updateFall(dt); break;
      case "down": this.updateDown(dt); break;
      case "getup": this.updateGetup(dt); break;
    }
    this.authority += (this.authTarget - this.authority) * approach(this.authTarget < this.authority ? 14 : 3, dt);
    this.updateLife(dt);
    this.composeUpperBody(dt);
    this.writeTargets();
    this.sk.applyTone(this.tone, this.toneMap);
  }

  private detectImpacts() {
    for (const s of SEGMENTS) {
      if (s === "footL" || s === "footR") continue;
      const b = this.sk.bodies[s];
      if (b.impactSpeed > 2.2 && this.mode !== "down" && this.mode !== "fall") {
        this.flinch = Math.min(1, b.impactSpeed / 6);
        this.threat = Math.max(this.threat, this.flinch);
        this.flinchDir.copy(b.contactNormal);
      }
    }
  }

  // ───────────────────────────────────────────────────────────── grounded: standing and locomotion
  private updateGrounded(dt: number, intent: Intent, pow: number) {
    const sk = this.sk;
    this.toneMap = {};
    this.tone = 1;
    // Intent → desired velocity, limited by build.
    const crouchT = intent.crouch ? 1 : 0;
    this.crouch += (crouchT - this.crouch) * approach(6 * pow, dt);
    const mag = Math.min(1, intent.move.len());
    const walkMax = 1.5 * Math.pow(pow, 0.25), runMax = 3.4 * Math.pow(pow, 0.5);
    let topSpeed = intent.run && this.crouch < 0.5 ? runMax : walkMax;
    topSpeed *= lerp(1, 0.5, this.crouch) * (1 - 0.35 * this.exertion * (intent.run ? 1 : 0));
    const vDes = _v1.copy(intent.move).setY(0);
    if (mag > 1e-3) vDes.scale((topSpeed * smooth(mag) * Math.min(1, mag * 1.3)) / mag); else vDes.set(0, 0, 0);
    vDes.y = 0;

    // Heading turns toward the direction of travel at a rate the body can afford.
    const desSpeed = vDes.len();
    let headingGoal = this.heading;
    if (desSpeed > 0.08) headingGoal = Math.atan2(vDes.x, vDes.z);
    const yawErr = wrapAngle(headingGoal - this.heading);
    const spd = Math.hypot(this.vRef.x, this.vRef.z);
    const maxTurn = (spd > 2.3 ? 2.0 : spd > 0.6 ? 2.8 : 3.6) * Math.pow(pow, 0.5);
    const rateGoal = clamp(yawErr * 8, -maxTurn, maxTurn);
    this.headingRate += (rateGoal - this.headingRate) * approach(12, dt);
    this.heading = wrapAngle(this.heading + this.headingRate * dt);

    // Velocity reference with acceleration limits (heavier and weaker bodies change speed more slowly).
    const aMax = (vDes.len() < spd ? 3.6 : spd > 1.4 ? 2.2 : 3.0) * pow;
    const dv = _v2.subVectors(vDes, this.vRef);
    const dvl = dv.len();
    if (dvl > aMax * dt) dv.scale((aMax * dt) / dvl);
    // While moving, velocity mostly follows the body's facing (people don't strafe at speed).
    this.vRef.add(dv);

    // Disturbance acceptance: if the body is carried away (capture point outside support), the plan
    // adopts the real momentum and must brake by stepping.
    const vErr = _v3.subVectors(this.comVel, this.vRef).setY(0);
    const vErrL = vErr.len();
    // While walking the capture point legitimately runs ahead of the feet; judge only the unplanned part.
    const xi = this.clockOn ? _v6.copy(this.com).addScaled(vErr, 1 / this.omega) : this.capture;
    const outside = this.support.length ? distOutside(xi, this.support) : 1;
    this.supportMargin = this.clockOn ? clamp(0.06 - (vErrL - 0.35) * 0.15, -0.1, 0.06) : -outside;
    if (outside > 0.03 || vErrL > 0.6) {
      this.vRef.lerp(_v4.copy(this.comVel).setY(0), approach(6, dt));
      this.threat = Math.max(this.threat, clamp(outside * 3 + (vErrL - 0.3), 0, 1));
    }

    const moving = desSpeed > 0.05 || spd > 0.2 || Math.abs(yawErr) > 0.45;
    this.stopping = desSpeed < 0.05 && spd < 0.5;
    // Gait clock.
    const s = spd;
    // Gait selection with hysteresis: walk→run above 2.3 m/s, run→walk only below 1.6 m/s (a vaulting walk
    // at running speed would launch the body off the stance leg).
    if (s > 2.3) this.running = true; else if (s < 1.6) this.running = false;
    const running = this.running;
    const stepRate = running ? 2.45 + 0.14 * Math.max(0, s - 1.6) : 1.55 + 0.36 * s;
    this.cycleRate = (stepRate / 2) * lerp(1, 0.8, this.crouch);
    this.swingFrac = running ? lerp(0.5, 0.62, smooth((s - 1.6) / 1.5)) : 0.37;

    if (moving && !this.clockOn) this.startClock(vDes);
    if (this.clockOn) {
      const prev = this.phase;
      this.phase = (this.phase + this.cycleRate * dt) % 1;
      const crossed = (a: number) => (prev <= this.phase ? prev < a && this.phase >= a : prev < a || this.phase >= a);
      // Feet strictly alternate: at each half-cycle slot the foot whose turn it is lifts (if the other foot is
      // down, or we're running). A disturbed gait therefore never steps twice with the same foot.
      if (crossed(0) || crossed(0.5)) this.swingDue = true;
      if (this.swingDue) {
        // A slot missed because the other foot was still in the air stays pending until it can be taken,
        // after a short double support; the clock is re-synchronised to the step actually taken.
        const f = this.feet[this.nextSwing], o = this.feet[1 - f.side];
        const ds = running ? 0 : 0.05;
        if (f.planted && ((o.planted && this.time - o.lastLand >= ds) || running)) {
          this.lift(f, this.swingFrac / this.cycleRate, false);
          this.phase = f.side === 0 ? 0.001 : 0.501;
          this.swingDue = false;
        }
      }
      if (!moving && this.feet[0].planted && this.feet[1].planted && (this.stanceSettled(0.09) || (this.stanceUsable() && outside <= 0))) { this.clockOn = false; }
    }
    // Balance stepping when standing (or when the gait isn't coping).
    // Walking: the COM is legitimately outside single-foot support; only unplanned momentum is a threat.
    const threatStep = this.clockOn ? vErrL > 0.75 : outside > 0.025 + 0.01 * (1 - this.threat);
    if (threatStep && this.feet[0].planted && this.feet[1].planted) {
      const f = this.clockOn ? this.feet[this.nextSwing] : this.pickRecoveryFoot();
      if (this.clockOn) this.phase = f.side === 0 ? 0.001 : 0.501; // re-sync the clock to the step taken
      const urgency = clamp(outside * 4, 0, 1);
      this.lift(f, lerp(0.34, 0.22, urgency) / Math.sqrt(Math.max(0.4, pow)), true);
      this.recoverySteps++;
    } else if (!moving && !this.clockOn && this.feet[0].planted && this.feet[1].planted && this.modeTime > 0.3 && !this.stanceSettled(0.11) && !this.stanceUsable()) {
      // Tidy-up step: bring the feet back to a comfortable stance after recovering or stopping.
      const f = this.worstFoot();
      if (f && this.time - Math.max(this.feet[0].lastLand, this.feet[1].lastLand) > 0.25) this.lift(f, 0.42, false);
    }
    if (outside <= 0 && this.feet[0].planted && this.feet[1].planted) this.recoverySteps = Math.max(0, this.recoverySteps - dt * 2);

    // Swing feet.
    for (const f of this.feet) if (!f.planted) this.updateSwing(f, dt, running);

    // Fall decision: capture point beyond any step the leg could take, or the trunk is already gone.
    const chestUp = _v5.set(0, 1, 0).applyQ(sk.bodies.chest.rot).y;
    const reachMax = this.legLen * (0.95 + 0.25 * pow);
    // Judge the unplanned capture point while walking; a swinging foot counts at its landing target.
    const cp = this.clockOn ? xi : this.capture;
    let far = Infinity;
    for (const f of this.feet) { const q = f.planted ? f.ground : f.to; far = Math.min(far, Math.hypot(cp.x - q.x, cp.z - q.z)); }
    const pelvisH = sk.bodies.pelvis.pos.y - this.groundUnder(sk.bodies.pelvis.pos);
    if (far > reachMax * 1.35 || chestUp < Math.cos(0.85) || pelvisH < this.standH * 0.45 || this.recoverySteps > 5) {
      this.startFall(far > reachMax ? clamp((far - reachMax) / reachMax, 0, 1) : 0.4);
      return;
    }

    // Walking off a ledge / being lifted: no feet on anything for a while.
    const anyContact = sk.bodies.footL.touching || sk.bodies.footR.touching || this.feet.some((f) => f.load > 0.05);
    this.noGround = anyContact ? 0 : this.noGround + dt;
    const flightOk = running ? 0.2 : 0.09;
    if (this.noGround > flightOk && this.jumpState === "none") { this.enterAir(); return; }

    // Jump.
    if (intent.jump && this.jumpState === "none" && this.modeTime > 0.2 && this.crouch < 0.6) { this.jumpState = "load"; this.jumpT = 0; }
    if (this.jumpState !== "none") this.updateJump(dt);

    this.landDip *= Math.exp(-dt * 5);
    this.landSoft *= Math.exp(-dt * 6);
    this.authTarget = clamp(1 - Math.max(0, chestUp < 0.8 ? (0.8 - chestUp) * 2 : 0), 0, 1);
    this.setMode(this.clockOn || !this.feet[0].planted || !this.feet[1].planted ? "move" : "stand");
    this.label = this.jumpState !== "none" ? "Jumping" : this.recoverySteps > 0.5 && this.threat > 0.3 ? "Recovering balance" :
      this.mode === "stand" ? (this.crouch > 0.5 ? "Crouching" : "Standing") : running ? "Running" : spd > 0.3 ? (this.crouch > 0.5 ? "Crouch walking" : "Walking") : "Stepping";

    // Reference COM: standing → over the support centre (with idle weight shift); moving → integrated plan.
    if (!this.clockOn && this.feet[0].planted && this.feet[1].planted) {
      const fL = this.feet[0].ground, fR = this.feet[1].ground;
      const w = 0.5 + this.weightSide * 0.2;
      const cx = lerp(fR.x, fL.x, w), cz = lerp(fR.z, fL.z, w);
      const fwd = _v4.set(Math.sin(this.heading), 0, Math.cos(this.heading));
      const sway = 0.004 + 0.004 * this.exertion;
      const tx = cx + fwd.x * 0.02 + this.noise[0].fbm(this.time * 0.35) * sway;
      const tz = cz + fwd.z * 0.02 + this.noise[1].fbm(this.time * 0.31) * sway;
      this.comRef.x += (tx - this.comRef.x) * approach(3, dt);
      this.comRef.z += (tz - this.comRef.z) * approach(3, dt);
      this.vRef.scale(Math.exp(-dt * 4));
    } else {
      this.comRef.addScaled(this.vRef, dt);
      // Keep the plan within reach of the body.
      const ex = this.comRef.x - this.com.x, ez = this.comRef.z - this.com.z, el = Math.hypot(ex, ez), lim = 0.12;
      if (el > lim) { this.comRef.x = this.com.x + (ex / el) * lim; this.comRef.z = this.com.z + (ez / el) * lim; }
    }
    this.poseLegs(dt, running);
  }

  private startClock(vDes: V3) {
    this.clockOn = true;
    // Lead with the foot that is behind relative to travel, or the less loaded one.
    const dir = vDes.lenSq() > 1e-4 ? _v4.copy(vDes).normalize() : _v4.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    const a = this.feet[0].ground.dot(dir) - this.feet[0].load * 0.05, b = this.feet[1].ground.dot(dir) - this.feet[1].load * 0.05;
    this.phase = a < b ? 0.999 : 0.499;
    this.nextSwing = a < b ? 0 : 1;
    this.swingDue = false;
  }

  private stanceSettled(tol = 0.07) {
    const n = this.nominalFoot(0, _v5), m = this.nominalFoot(1, _v6);
    const e0 = Math.hypot(n.x - this.feet[0].ground.x, n.z - this.feet[0].ground.z);
    const e1 = Math.hypot(m.x - this.feet[1].ground.x, m.z - this.feet[1].ground.z);
    const y0 = Math.abs(wrapAngle(this.feet[0].yaw - this.heading)), y1 = Math.abs(wrapAngle(this.feet[1].yaw - this.heading));
    return e0 < tol * 1.6 && e1 < tol * 1.6 && e0 + e1 < tol * 2 && y0 < 0.45 && y1 < 0.45;
  }
  /** Feet side by side at a usable width, whatever the COM is doing: good enough to stop stepping. */
  private stanceUsable() {
    const a = this.feet[0].ground, b = this.feet[1].ground;
    const c = Math.cos(this.heading), s = Math.sin(this.heading);
    const dx = a.x - b.x, dz = a.z - b.z;
    const lat = dx * c - dz * s, fwd = dx * s + dz * c;
    const y0 = Math.abs(wrapAngle(this.feet[0].yaw - this.heading)), y1 = Math.abs(wrapAngle(this.feet[1].yaw - this.heading));
    return Math.abs(fwd) < 0.24 && lat > 0.1 && lat < 0.5 && y0 < 0.5 && y1 < 0.5;
  }
  private worstFoot() {
    const e = this.feet.map((f) => { const n = this.nominalFoot(f.side, _v5); return Math.hypot(n.x - f.ground.x, n.z - f.ground.z) + 0.1 * Math.abs(wrapAngle(f.yaw - this.heading)); });
    return e[0] > e[1] ? this.feet[0] : this.feet[1];
  }
  /** Comfortable stance position for a foot relative to the current COM and heading. */
  private nominalFoot(side: 0 | 1, out: V3) {
    const L = this.sk.lm, lat = (side === 0 ? 1 : -1) * (Math.abs(L.ankle[0].x) + 0.012 + this.crouch * 0.05);
    const c = Math.cos(this.heading), s = Math.sin(this.heading);
    return out.set(this.com.x + c * lat - s * 0.015, 0, this.com.z - s * lat - c * 0.015);
  }
  private pickRecoveryFoot() {
    const d = _v4.subVectors(this.capture, this.com).setY(0);
    const left = _v5.set(Math.cos(this.heading), 0, -Math.sin(this.heading));
    const lat = d.dot(left);
    const sc = this.feet.map((f) => {
      const side = f.side === 0 ? 1 : -1;
      // Lateral threat: step with the foot on that side. Sagittal: step with the unloaded / trailing foot.
      const behind = -_v6.subVectors(f.ground, this.com).setY(0).dot(_v4.copy(d).normalize());
      return lat * side * 6 + behind * 2 - f.load * 0.6;
    });
    return sc[0] > sc[1] ? this.feet[0] : this.feet[1];
  }

  private lift(f: Foot, dur: number, recovery: boolean) {
    if (!f.planted) return;
    const other = this.feet[1 - f.side];
    if (!other.planted && !recovery && this.cycleRate < 1.2) return; // walking keeps one foot down
    f.planted = false; f.t = 0; f.dur = clamp(dur, 0.16, 0.7); f.recovery = recovery;
    this.nextSwing = (1 - f.side) as 0 | 1;
    f.from.copy(f.ground); f.fromYaw = f.yaw;
    f.to.copy(f.ground); f.toYaw = f.yaw;
    const spd = Math.hypot(this.vRef.x, this.vRef.z);
    f.clearance = (recovery ? 0.05 : 0.055 + 0.03 * Math.min(spd, 4)) * (this.sk.lm.H / 1.8) + this.crouch * 0.02;
    this.stepCount++;
  }

  private updateSwing(f: Foot, dt: number, running: boolean) {
    f.t += dt / f.dur;
    const t = Math.min(1, f.t);
    // Continuous re-planning until 85% of the swing: land where the body will need support.
    if (t < 0.85) {
      const rem = Math.max(0.02, (1 - t) * f.dur);
      const L = this.sk.lm;
      // LIPM prediction of the COM at touchdown.
      const cx = this.com.x + this.comVel.x * rem, cz = this.com.z + this.comVel.z * rem;
      const vx = this.comVel.x, vz = this.comVel.z;
      const ex = vx - this.vRef.x, ez = vz - this.vRef.z;
      // Symmetric gait lands the foot half a step ahead of the COM; the unplanned velocity adds a capture
      // offset (Raibert / capture-point foot placement).
      const half = 0.5 / (2 * this.cycleRate);
      let tx = cx + this.vRef.x * half + ex / this.omega * (f.recovery ? 1.15 : 0.8);
      let tz = cz + this.vRef.z * half + ez / this.omega * (f.recovery ? 1.15 : 0.8);
      // Lateral placement relative to heading; never cross more than slightly over the stance foot.
      const c = Math.cos(this.heading), s = Math.sin(this.heading);
      const side = f.side === 0 ? 1 : -1;
      if ((!this.clockOn || this.stopping) && !f.recovery) { const n = this.nominalFoot(f.side, _v4); tx = n.x; tz = n.z; }
      else {
        const halfW = Math.abs(L.ankle[0].x) * (running ? 0.35 : 0.9) + this.crouch * 0.05;
        tx += c * side * halfW; tz += -s * side * halfW;
      }
      const other = this.feet[1 - f.side];
      const relLat = (tx - other.ground.x) * c - (tz - other.ground.z) * s;
      const minLat = running ? 0.04 : 0.1;
      if (relLat * side < minLat) { const k = minLat * side - relLat; tx += c * k; tz -= s * k; }
      // Reach limit from the hip.
      const hip = this.sk.bodies.pelvis.pos;
      const reach = this.legLen * (running ? 1.15 : 0.85) * (0.85 + 0.15 * this.power);
      const hx = tx - hip.x, hz = tz - hip.z, hl = Math.hypot(hx, hz);
      if (hl > reach) { tx = hip.x + (hx / hl) * reach; tz = hip.z + (hz / hl) * reach; }
      f.to.set(tx, this.world.heightAt(tx, tz, f.ground.y + 0.55), tz);
      // Foot yaw: heading, toeing out slightly.
      f.toYaw = this.heading + side * 0.07;
    }
    // Swing trajectory: minimum-jerk horizontally, arc vertically, clearing any step-up.
    // Unweight and lift first, then travel: a foot dragged along the floor would brake the whole body.
    const th = clamp((t - 0.08) / 0.84, 0, 1);
    const sm = th * th * th * (10 - 15 * th + 6 * th * th);
    const climb = Math.max(0, f.to.y - f.from.y);
    const yBase = lerp(f.from.y, f.to.y, smooth(t * 1.6));
    f.ground.x = lerp(f.from.x, f.to.x, sm);
    f.ground.z = lerp(f.from.z, f.to.z, sm);
    f.ground.y = yBase + (f.clearance + climb * 0.6) * Math.sin(Math.PI * Math.pow(Math.min(1, t * 1.04), 0.75));
    this.sk.bodies[f.seg].friction = t < 0.85 ? 0.12 : 1;
    f.yaw = f.fromYaw + wrapAngle(f.toYaw - f.fromYaw) * sm;
    // Toe-off, then heel strike (walking) or flat landing (running, recovery).
    const heelStrike = running || f.recovery ? 0.05 : -0.22;
    f.pitch = t < 0.3 ? lerp(0.35, 0.05, t / 0.3) : lerp(0.05, heelStrike, smooth((t - 0.3) / 0.6));
    // Touchdown: real contact after mid-swing, or swing time over.
    const b = this.sk.bodies[f.seg];
    // Early scuffs (the heel brushing the floor mid-swing) don't end the swing; the low swing friction lets
    // the foot carry on to its target.
    const sd = f.side === 0 ? "L" : "R";
    this.toneMap["hip" + sd] = 1.35; this.toneMap["knee" + sd] = 1.3;
    if ((t > (f.recovery ? 0.6 : 0.8) && b.touching && b.contactNormal.y > 0.5) || f.t >= 1.08) this.land(f);
  }

  private land(f: Foot) {
    f.planted = true;
    this.sk.bodies[f.seg].friction = 1;
    // The foot is where the physics put it: plant there.
    const b = this.sk.bodies[f.seg];
    const L = this.sk.lm;
    const ank = _v4.copy(L.ankle[f.side]).sub(this.sk.bindPos[f.seg]).applyQ(b.rot).add(b.pos);
    f.ground.set(ank.x, this.world.heightAt(ank.x, ank.z, ank.y + 0.1), ank.z);
    const fw = _v5.set(0, 0, 1).applyQ(b.rot);
    const physYaw = Math.atan2(fw.x, fw.z);
    f.yaw = f.toYaw + clamp(wrapAngle(physYaw - f.toYaw), -0.3, 0.3);
    f.pitch = 0;
    f.lastLand = this.time;
  }

  private updateJump(dt: number) {
    this.jumpT += dt;
    if (this.jumpState === "load") {
      this.landDip = Math.max(this.landDip, smooth(this.jumpT / 0.2) * 0.14 * this.sk.lm.H / 1.8);
      if (this.jumpT > 0.2) {
        this.jumpState = "launch";
        const vy = 2.7 * Math.pow(this.power, 0.5);
        for (const s of SEGMENTS) { const b = this.sk.bodies[s]; b.vel.y += vy; b.vel.x += this.vRef.x * 0.15; b.vel.z += this.vRef.z * 0.15; }
        this.landDip = 0;
        for (const f of this.feet) { f.planted = false; f.t = 0; f.dur = 0.6; f.from.copy(f.ground); f.fromYaw = f.yaw; f.to.copy(f.ground); f.toYaw = f.yaw; f.clearance = 0; }
        this.enterAir();
        this.jumpState = "none";
      }
    }
  }

  // ───────────────────────────────────────────────────────────── airborne
  private enterAir() { this.setMode("air"); this.airTime = 0; this.authTarget = 0; this.label = "Airborne"; for (const f of this.feet) f.planted = false; }

  private updateAir(dt: number) {
    this.airTime += dt;
    this.authTarget = 0;
    this.tone = 1; this.toneMap = {};
    const vy = this.comVel.y;
    // Legs: tuck on the way up, reach toward the predicted landing on the way down.
    const g = this.groundUnder(this.com);
    const h = this.com.y - g;
    const tLand = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * 9.81 * Math.max(0, h - this.standH * 0.95)))) / 9.81;
    for (const f of this.feet) {
      const n = this.nominalFoot(f.side, _v4);
      const tx = n.x + this.comVel.x * (tLand + 0.06), tz = n.z + this.comVel.z * (tLand + 0.06);
      f.ground.x += (tx - f.ground.x) * approach(10, dt);
      f.ground.z += (tz - f.ground.z) * approach(10, dt);
      const tuck = vy > 0 ? 0.22 : 0.08 * clamp(tLand * 3, 0, 1);
      f.ground.y = Math.max(this.world.heightAt(f.ground.x, f.ground.z, this.com.y), this.com.y - this.standH * 1.02 + tuck * this.sk.lm.H / 1.8 * 0.8);
      f.yaw = this.heading + (f.side === 0 ? 0.07 : -0.07); f.pitch = vy > 0 ? 0.2 : 0.05;
    }
    this.label = vy > 0.3 ? "Airborne" : "Falling, bracing to land";
    this.poseLegs(dt, false);
    // Landing.
    const L = this.sk.bodies.footL, R = this.sk.bodies.footR;
    if ((L.touching || R.touching) && this.airTime > 0.08) {
      const impact = Math.max(-vy, L.impactSpeed, R.impactSpeed);
      const ok = impact < 6.5 * Math.sqrt(this.power) && _v5.set(0, 1, 0).applyQ(this.sk.bodies.chest.rot).y > 0.75;
      if (!ok) { this.startFall(clamp(impact / 8, 0.3, 1)); return; }
      for (const f of this.feet) { const b = this.sk.bodies[f.seg]; if (b.touching || this.airTime > 0.2) this.land(f); }
      this.landDip = clamp(impact * 0.045, 0.02, 0.32) * this.sk.lm.H / 1.8 * Math.sqrt(this.m / 75);
      this.landSoft = clamp(impact / 6, 0, 0.8);
      this.vRef.set(this.comVel.x, 0, this.comVel.z);
      this.comRef.copy(this.com);
      this.threat = Math.max(this.threat, clamp(impact / 7, 0, 1));
      this.setMode("stand");
      // If one foot is still in the air, let the gait catch it.
      for (const f of this.feet) if (!f.planted) { f.planted = true; f.ground.y = this.world.heightAt(f.ground.x, f.ground.z, f.ground.y + 0.3); }
    }
  }

  // ───────────────────────────────────────────────────────────── falling, lying, getting up
  startFall(severity: number) {
    if (this.mode === "fall" || this.mode === "down") return;
    this.setMode("fall");
    this.severity = clamp(severity, 0.2, 1);
    this.authTarget = 0;
    this.fallDir.copy(this.comVel).setY(0);
    if (this.fallDir.lenSq() < 0.01) {
      this.fallDir.set(0, 1, 0).applyQ(this.sk.bodies.chest.rot).setY(0);
      if (this.fallDir.lenSq() < 1e-4) this.fallDir.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    }
    this.fallDir.normalize();
    this.threat = 1;
    this.findSupport();
    for (const f of this.feet) f.planted = false;
    this.clockOn = false;
    this.jumpState = "none";
  }

  /** Look for a surface within arm's reach in (or near) the direction of the fall. */
  private findSupport() {
    this.reach = null;
    const chest = this.sk.bodies.chest.pos;
    const armLen = (this.sk.lm.upperArmLen + this.sk.lm.foreArmLen) * 1.25;
    let best = Infinity;
    const cp = new V3(), nn = new V3();
    for (const box of this.world.boxes) {
      for (const side of [0, 1] as const) {
        const sh = this.sk.bodies[side === 0 ? "upperArmL" : "upperArmR"].pos;
        const probe = _v4.copy(sh).addScaled(this.fallDir, 0.25).addScaled(UP, -0.1);
        const d = box.closest(probe, cp, nn);
        if (d <= 0) continue;
        const toward = _v5.subVectors(cp, sh);
        const dist = toward.len();
        if (dist > armLen + 0.25) continue;
        const align = toward.normalize().dot(this.fallDir);
        const score = dist - align * 0.4 + (cp.y < chest.y - 1.0 ? 0.5 : 0);
        if (align > -0.2 && score < best) { best = score; this.reach = { hand: side, point: cp.clone(), normal: nn.clone(), box }; }
      }
    }
  }

  private updateFall(dt: number) {
    const sk = this.sk;
    this.label = this.grip ? "Catching himself" : this.reach ? "Reaching for support" : "Falling";
    // Muscles: legs give, arms brace, neck holds the head off the ground.
    this.tone = 0.35 + 0.25 * (1 - this.severity);
    this.toneMap = {
      shoulderL: 0.85, shoulderR: 0.85, elbowL: 0.6, elbowR: 0.6, wristL: 0.6, wristR: 0.6, neck: 0.9,
      lumbar: 0.5, thoracic: 0.5, hipL: 0.35, hipR: 0.35, kneeL: 0.3, kneeR: 0.3, ankleL: 0.3, ankleR: 0.3,
    };
    this.authTarget = 0;
    if (this.reach && !this.grip) {
      // Refresh the target with the closest point to the reaching hand.
      const hb = sk.bodies[this.reach.hand === 0 ? "handL" : "handR"];
      const d = this.reach.box.closest(hb.pos, this.reach.point, this.reach.normal);
      if (d < 0.07 && hb.touching) {
        const at = new Attachment(hb, new V3(0, -0.02, 0), null, this.reach.point.clone().addScaled(this.reach.normal, 0.03));
        at.maxForce = 1400 * this.sk.physique.strength;
        at.compliance = 2e-5;
        this.world.attachments.push(at);
        this.grip = at; this.gripHand = this.reach.hand; this.gripTime = 0;
      }
      if (this.modeTime > 1.2) this.reach = null;
    }
    if (this.grip) {
      this.gripTime += dt;
      if (!this.world.attachments.includes(this.grip)) this.grip = null;
      else {
        // With a hand on something solid, the body tries to get its feet back under itself.
        const pelvisH = sk.bodies.pelvis.pos.y - this.groundUnder(sk.bodies.pelvis.pos);
        if (pelvisH > this.standH * 0.62 && this.gripTime > 0.25) {
          this.toneMap = { [this.gripHand === 0 ? "shoulderL" : "shoulderR"]: 1, [this.gripHand === 0 ? "elbowL" : "elbowR"]: 1 };
          this.tone = 1;
          this.recoverFromBrace();
          return;
        }
        if (this.gripTime > 2.2) this.releaseGrip();
      }
    }
    // Lying still → down.
    const v = this.comVel.len();
    const pelvisH = sk.bodies.pelvis.pos.y - this.groundUnder(sk.bodies.pelvis.pos);
    this.stillTime = v < 0.25 && pelvisH < this.standH * 0.55 ? this.stillTime + dt : 0;
    if (this.stillTime > 0.35 || this.modeTime > 4) { this.releaseGrip(); this.setMode("down"); this.stillTime = 0; }
  }

  /** Feet back under the body while holding on, then let go. */
  private recoverFromBrace() {
    this.setMode("stand");
    this.authority = 0.25; this.authTarget = 1;
    this.recoverySteps = 0;
    for (const f of this.feet) {
      const b = this.sk.bodies[f.seg];
      const L = this.sk.lm;
      const ank = _v4.copy(L.ankle[f.side]).sub(this.sk.bindPos[f.seg]).applyQ(b.rot).add(b.pos);
      f.ground.set(ank.x, this.world.heightAt(ank.x, ank.z, ank.y + 0.2), ank.z);
      const fw = _v5.set(0, 0, 1).applyQ(b.rot); f.yaw = Math.atan2(fw.x, fw.z); f.planted = true; f.pitch = 0;
    }
    const fw = _v5.set(0, 0, 1).applyQ(this.sk.bodies.pelvis.rot);
    this.heading = Math.atan2(fw.x, fw.z);
    this.vRef.set(0, 0, 0); this.comRef.copy(this.com);
    this.braceRelease = 0.7;
  }
  private braceRelease = 0;
  /** How far inside the support the (unplanned) capture point is; negative = outside. Bounds the balance reserve. */
  private supportMargin = 0.05;
  releaseGrip() {
    if (this.grip) this.world.attachments = this.world.attachments.filter((a) => a !== this.grip);
    this.grip = null; this.reach = null;
  }

  private updateDown(_dt: number) {
    this.authTarget = 0;
    this.label = "Down";
    this.tone = lerp(0.12, 0.3, smooth(this.modeTime / 1.5));
    this.toneMap = { neck: 0.5 };
    const wait = 0.9 + this.severity * 1.4;
    if (this.modeTime > wait && this.comVel.len() < 0.6) this.beginGetup();
  }

  private beginGetup() {
    const chestFwd = _v4.set(0, 0, 1).applyQ(this.sk.bodies.chest.rot);
    this.getupKind = chestFwd.y < -0.2 ? "prone" : "supine";
    this.getupRoll = this.getupKind === "supine" ? 0 : -1;
    // Which way to roll: toward the side the chest already faces.
    const left = _v5.set(1, 0, 0).applyQ(this.sk.bodies.chest.rot);
    this.rollSign = left.y > 0 ? 1 : -1;
    this.anchorGetup();
    this.setMode("getup");
  }
  /** Fix the rise's heading (toward the head) and anchor (where the pelvis is) from the lying body. */
  private anchorGetup() {
    const up = _v5.set(0, 1, 0).applyQ(this.sk.bodies.chest.rot).setY(0);
    if (up.lenSq() < 1e-4) up.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    this.getupYaw = Math.atan2(up.x, up.z);
    const p = this.sk.bodies.pelvis.pos, c = this.sk.bodies.chest.pos;
    this.getupAnchor.set(p.x, this.groundUnder(p), p.z);
    this.getupStart.pelvisY = p.y - this.getupAnchor.y;
    this.getupStart.chestY = c.y - this.getupAnchor.y;
    this.getupU = 0; this.getupT = 0;
  }
  private getupRoll = -1;
  private rollSign = 1;
  private getupT = 0;
  private getupAnchor = new V3();
  private getupStart = { pelvisY: 0.15, chestY: 0.15 };

  /**
   * Getting up is a staged, force-bounded guide rather than a playback: supine bodies first roll onto their
   * front, then push up to hands and knees, kneel on one knee, and rise through the front leg. Pelvis and
   * chest are led along the rise by bounded forces (the stand-in for the arms and legs pushing), while the
   * joints drive the limbs into the supporting shapes, so the result still responds to collisions and pushes.
   */
  private updateGetup(dt: number) {
    const pow = this.power;
    this.label = "Getting up";
    this.toneMap = {};
    this.authTarget = 1;
    this.heading = this.getupYaw;
    if (this.getupRoll >= 0) {
      this.label = "Rolling over";
      this.getupRoll += dt;
      this.tone = 0.5;
      this.toneMap = { hipL: 0.4, hipR: 0.4, kneeL: 0.4, kneeR: 0.4 };
      const chestFwd = _v4.set(0, 0, 1).applyQ(this.sk.bodies.chest.rot);
      if (chestFwd.y < -0.6 || this.getupRoll > 1.6) { this.getupRoll = -1; this.getupKind = "prone"; this.anchorGetup(); }
      return;
    }
    const dur = 3.0 / Math.sqrt(Math.max(0.4, pow)) * (1 + 0.3 * this.exertion);
    this.getupT += dt;
    const u = clamp(this.getupT / dur, 0, 1);
    this.getupU = u;
    this.tone = lerp(0.6, 1, smooth(u * 2));
    // Legs and spine comply with the rise (they are being pushed through it); the guide leads.
    const lt = lerp(0.3, 0.6, smooth((u - 0.6) / 0.4));
    this.toneMap = { hipL: lt, hipR: lt, kneeL: lt + 0.15, kneeR: lt + 0.15, ankleL: 0.5, ankleR: 0.5, lumbar: 0.6, thoracic: 0.6 };
    // Rear foot slides in as the body rises through the front leg.
    this.sk.bodies.footR.friction = u > 0.62 && u < 0.97 ? 0.15 : 1;
    const upright = _v4.set(0, 1, 0).applyQ(this.sk.bodies.chest.rot).y > 0.9 && _v5.set(0, 1, 0).applyQ(this.sk.bodies.pelvis.rot).y > 0.9;
    if (u >= 1 && (upright || this.getupT > dur + 1.2)) {
      this.sk.bodies.footR.friction = 1;
      this.placeFeetFromBody();
      this.vRef.set(0, 0, 0); this.sk.com(this.comRef);
      this.recoverySteps = 0; this.threat = 0.2;
      this.setMode("stand");
      return;
    }
    // A big disturbance during the rise sends the body back down.
    if (this.comVel.len() > 2.2) { this.startFall(0.5); }
  }
  /** Guide pose at rise progress u: pelvis height above ground, trunk pitch, pelvis travel along the heading. */
  private getupGuide(u: number) {
    const H = this.sk.lm.H / 1.8;
    const quad = { h: 0.47 * H, th: 1.4, d: 0 };
    const kneel = { h: 0.5 * H, th: 0.25, d: 0.1 * H };
    const stand = { h: this.standH, th: 0.04, d: 0.2 * H };
    const st = { h: this.getupStart.pelvisY, th: 1.5, d: 0 };
    const k1 = smooth(u / 0.32), k2 = smooth((u - 0.32) / 0.3), k3 = smooth((u - 0.62) / 0.38);
    const mix = (a: number, b: number, c: number, d: number) => lerp(lerp(lerp(a, b, k1), c, k2), d, k3);
    return { h: mix(st.h, quad.h, kneel.h, stand.h), th: mix(st.th, quad.th, kneel.th, stand.th), d: mix(st.d, quad.d, kneel.d, stand.d), k1, k2, k3 };
  }
  private getupU = 0;
  private shift = new V3();

  private placeFeetFromBody() {
    for (const f of this.feet) {
      const n = this.nominalFoot(f.side, _v4);
      const b = this.sk.bodies[f.seg];
      const x = lerp(b.pos.x, n.x, 0.5), z = lerp(b.pos.z, n.z, 0.5);
      f.ground.set(x, this.world.heightAt(x, z, b.pos.y + 0.2), z);
      f.yaw = this.heading + (f.side === 0 ? 0.07 : -0.07); f.planted = true; f.pitch = 0;
    }
  }

  // ───────────────────────────────────────────────────────────── idle life
  private updateLife(dt: number) {
    // Breathing: rate and depth follow exertion and threat.
    const rate = lerp(0.24, 0.62, Math.max(this.exertion, this.threat * 0.5));
    this.breathPhase += dt * rate * Math.PI * 2;
    const depth = lerp(0.35, 1, Math.max(this.exertion, this.threat * 0.6));
    // Inhale slightly shorter than exhale.
    const s = Math.sin(this.breathPhase);
    this.breath = (s > 0 ? s : s * 0.85) * depth;
    // Weight shifting every few seconds when standing.
    this.nextShift -= dt;
    if (this.nextShift <= 0) {
      this.weightTarget = this.rng.next() < 0.25 ? 0 : (this.weightTarget > 0 ? -1 : 1) * this.rng.range(0.55, 1);
      this.nextShift = this.rng.range(3.5, 8);
    }
    const ws = this.mode === "stand" && this.threat < 0.2 ? this.weightTarget : 0;
    this.weightSide += (ws - this.weightSide) * approach(1.4, dt);
    // Blinks, more often under stress.
    this.blinkT -= dt * (1 + this.threat * 2);
    if (this.blinkT <= 0) { this.blink = 1; this.blinkT = this.rng.range(1.8, 5.5); }
    this.blink = Math.max(0, this.blink - dt * 7);
    // Gaze: interest point, else glances.
    this.glanceT -= dt;
    if (this.glanceT <= 0) {
      const a = this.heading + this.rng.range(-1.1, 1.1);
      this.glance.set(Math.sin(a) * 4, this.rng.range(0.6, 1.9), Math.cos(a) * 4);
      this.glanceT = this.rng.range(1.5, 4.5);
    }
    const pelvis = this.sk.bodies.pelvis.pos;
    const goal = _v4;
    if (this.flinch > 0.2) goal.copy(this.sk.bodies.head.pos).addScaled(this.flinchDir, -2);
    else if (this.mode === "fall") goal.copy(this.com).addScaled(this.fallDir, 2).setY(this.groundUnder(this.com));
    else if (this.lookAt && this.mode !== "move") goal.copy(this.lookAt);
    else if (this.mode === "move") goal.set(pelvis.x + Math.sin(this.heading) * 5, pelvis.y + 0.6, pelvis.z + Math.cos(this.heading) * 5);
    else goal.set(pelvis.x + this.glance.x, this.glance.y, pelvis.z + this.glance.z);
    this.gaze.lerp(goal, approach(this.flinch > 0.2 ? 20 : 6, dt));
    if (this.braceRelease > 0) { this.braceRelease -= dt; if (this.braceRelease <= 0) this.releaseGrip(); }
  }

  // ───────────────────────────────────────────────────────────── pose composition
  /** Leg IK from the reference pelvis pose to the foot plans; writes thigh/shin/foot desired orientations. */
  private poseLegs(dt: number, running: boolean) {
    const sk = this.sk, L = sk.lm;
    const pelvis = sk.bodies.pelvis;
    const pq = this.pelvisRefRot(_q3, running);
    {
      const ex = this.comRef.x - this.com.x, ez = this.comRef.z - this.com.z, el = Math.hypot(ex, ez), lim = 0.07;
      const k = el > lim ? lim / el : 1;
      this.shift.set(ex * k, 0, ez * k);
    }
    this.des.pelvis.copy(pq);
    const hRef = this.pelvisHeightRef(running);
    for (const f of this.feet) {
      const i = f.side;
      const side = i === 0 ? 1 : -1;
      // Hip placed where the pelvis must be for the centre of mass to reach its reference (ankle strategy
      // through real joint torques), within what the legs can do; reference height vertically.
      const hipLocal = _v1.copy(L.hip[i]).sub(sk.bindPos.pelvis);
      const hip = _v2.copy(hipLocal).applyQ(pq).add(_v3.set(pelvis.pos.x + this.shift.x, hRef, pelvis.pos.z + this.shift.z));
      // Foot desired orientation: yaw then pitch about the foot's lateral axis, with heel-off in late stance.
      let pitch = f.pitch;
      if (f.planted && this.clockOn) {
        // Heel rises as the body passes ahead of the stance foot (roll-over onto the ball).
        const fwd = _v4.set(Math.sin(f.yaw), 0, Math.cos(f.yaw));
        const behind = -(_v5.subVectors(f.ground, this.com).dot(fwd));
        pitch = clamp((behind - 0.12) * 2.2, 0, 0.6);
      }
      const yawQ = _q1.setAxisAngle(0, 1, 0, f.yaw);
      const footQ = this.des[f.seg].copy(yawQ).mul(_q2.setAxisAngle(1, 0, 0, pitch));
      // Pivot: ball when the heel is up, heel when the toes are up.
      const ankleBind = L.ankle[i];
      const pivotLocal = _v5.set(0, 0, pitch >= 0 ? L.ball[i].z - ankleBind.z : L.heel[i].z - ankleBind.z);
      const pivotW = _v6.copy(pivotLocal).applyQ(yawQ).add(f.ground);
      const ankle = _v4.set(0, ankleBind.y, 0).sub(pivotLocal).applyQ(footQ).add(pivotW);
      if (f.planted && this.landSoft > 0) ankle.y -= 0; // soft knees handled by tone
      // Knee points along the foot with a touch of the leg's natural outward angle.
      const pole = _v5.set(Math.sin(f.yaw) + side * 0.08 * Math.cos(f.yaw), 0, Math.cos(f.yaw) - side * 0.08 * Math.sin(f.yaw));
      const knee = new V3(), end = new V3();
      twoBone(hip, L.thighLen, L.shinLen, ankle, pole, knee, end);
      const bindThigh = _v6.subVectors(L.knee[i], L.hip[i]);
      segmentRotation(bindThigh, FWD, _v1.subVectors(knee, hip), pole, this.des[i === 0 ? "thighL" : "thighR"]);
      const bindShin = _v6.subVectors(L.ankle[i], L.knee[i]);
      segmentRotation(bindShin, FWD, _v1.subVectors(end, knee), pole, this.des[i === 0 ? "shinL" : "shinR"]);
    }
    if (this.landSoft > 0.05) {
      const k = 1 - this.landSoft * 0.6;
      this.toneMap = { ...this.toneMap, kneeL: k, kneeR: k, hipL: k, hipR: k, ankleL: k, ankleR: k };
    }
    void dt;
  }

  /** Pelvis height reference, rate-limited so the legs never get a step command (which would launch the body). */
  private pelvisHeightRef(running: boolean) {
    const raw = this.pelvisHeightRaw(running);
    const now = this.time;
    if (now !== this.hRefTime) {
      const dt = Math.min(0.05, now - this.hRefTime);
      this.hRefTime = now;
      if (!(this.hRefSm > -1e3) || dt <= 0) this.hRefSm = raw;
      else this.hRefSm += clamp(raw - this.hRefSm, -1.2 * dt, 0.45 * dt);
    }
    return Math.min(this.hRefSm, raw + 0.03);
  }
  private hRefSm = NaN;
  private hRefTime = -1;
  private pelvisHeightRaw(running: boolean) {
    const g = (this.feet[0].planted || this.feet[1].planted) ? this.supportHeight() : this.groundUnder(this.com);
    const H = this.sk.lm.H / 1.8;
    let h = g + this.standH - this.crouch * 0.3 * H - this.landDip;
    if (this.clockOn) {
      const spd = Math.hypot(this.vRef.x, this.vRef.z);
      const ph = this.phase * 4 * Math.PI;
      // Walking vaults over the stance leg (high mid-stance); running compresses at mid-stance.
      h += running ? -0.035 * H - 0.03 * Math.cos(ph - 0.6) * H : -0.012 * spd * H + 0.012 * Math.cos(ph - 1.3) * H;
    }
    // Idle: weight on one leg drops the hip slightly; breathing lifts it imperceptibly.
    h -= Math.abs(this.weightSide) * 0.008 * H;
    // Never ask for a pelvis higher than the planted legs can reach (a wide stance lowers the hips);
    // straining legs past full extension would only launch the body.
    const L = this.sk.lm, pel = this.sk.bodies.pelvis.pos;
    const reach = 0.975 * this.legLen, hipDrop = this.sk.bindPos.pelvis.y - L.hip[0].y;
    const c = Math.cos(this.heading), sn = Math.sin(this.heading);
    for (const f of this.feet) {
      if (!f.planted || this.clockOn) continue;
      const lat = (f.side === 0 ? 1 : -1) * Math.abs(L.hip[0].x);
      const dx = pel.x + c * lat - f.ground.x, dz = pel.z - sn * lat - f.ground.z;
      const v = Math.sqrt(Math.max(0, reach * reach - dx * dx - dz * dz));
      h = Math.min(h, f.ground.y + L.ankle[0].y + v + hipDrop);
    }
    return h;
  }
  private supportHeight() {
    let s = 0, n = 0;
    for (const f of this.feet) { if (f.planted) { s += f.ground.y; n++; } }
    if (!n) return this.groundUnder(this.com);
    const lo = Math.min(this.feet[0].planted ? this.feet[0].ground.y : Infinity, this.feet[1].planted ? this.feet[1].ground.y : Infinity);
    return lerp(s / n, lo, 0.6);
  }

  /** Reference pelvis orientation: heading, gait rotation, tilt and the idle hip drop. */
  private pelvisRefRot(out: Q, running: boolean) {
    const spd = Math.hypot(this.vRef.x, this.vRef.z);
    const ph = this.phase * 2 * Math.PI;
    let yaw = this.heading, pitch = 0.03 + this.crouch * 0.35, roll = 0;
    if (this.clockOn) {
      yaw += (running ? 0.12 : 0.07 * Math.min(1, spd)) * Math.cos(ph);
      roll += (running ? 0.03 : 0.045) * Math.sin(2 * ph - 0.4);
      pitch += running ? 0.05 : 0.02 * spd;
    }
    // Lean with acceleration and into turns.
    const accF = this.forwardAccel();
    pitch += clamp(accF * 0.025, -0.08, 0.08);
    roll += clamp(-spd * this.headingRate * 0.06, -0.35, 0.35);
    roll += this.weightSide * 0.06;
    return out.setEulerYXZ(pitch, yaw, roll);
  }
  private lastV = new V3();
  private accel = new V3();
  private forwardAccel() { return this.accel.x * Math.sin(this.heading) + this.accel.z * Math.cos(this.heading); }

  /** Spine, head and arms: posture, gait counter-motion, balance reflexes, reaching and bracing. */
  private composeUpperBody(dt: number) {
    const sk = this.sk;
    const a = _v1.subVectors(this.vRef, this.lastV).scale(1 / Math.max(1e-3, dt));
    this.accel.lerp(a, approach(6, dt));
    this.lastV.copy(this.vRef);
    const spd = Math.hypot(this.vRef.x, this.vRef.z);
    const running = this.running;
    const ph = this.phase * 2 * Math.PI;
    const gait = this.clockOn ? 1 : 0;
    const accF = this.forwardAccel();
    const n = this.noise;
    const breath = this.breath;

    // Pelvis desired (for modes that don't run the leg pose).
    if (this.mode === "fall" || this.mode === "down" || (this.mode === "getup" && this.getupU <= 0.62)) {
      this.des.pelvis.copy(sk.bodies.pelvis.rot);
    }

    // Spine: lumbar and thoracic share lean, twist counters the pelvis; breathing extends the thorax.
    let lean = 0.02 + (running ? 0.09 : 0.03 * spd) + clamp(accF * 0.03, -0.08, 0.1) + this.crouch * 0.25 + this.exertion * 0.06;
    let twist = gait * -(running ? 0.22 : 0.1 * Math.min(1, spd)) * Math.cos(ph);
    let side = -this.weightSide * 0.03;
    if (this.mode === "fall") { lean = 0.35; twist = 0; side = 0; }
    if (this.mode === "down") { lean = 0.1; twist = 0; side = 0; }
    if (this.mode === "air") { lean = this.comVel.y > 0 ? -0.05 : 0.15; }
    if (this.flinch > 0) lean += this.flinch * 0.25;
    this.rel.lumbar.setEulerYXZ(lean * 0.55, twist * 0.4, side);
    this.rel.thoracic.setEulerYXZ(lean * 0.45 - breath * 0.025, twist * 0.6, side * 0.5);

    // Head: stabilise gaze in world space (the head stays level while the body bobs and leans).
    const head = sk.bodies.head.pos;
    const g = _v2.subVectors(this.gaze, head);
    let hy = Math.atan2(g.x, g.z), hp = -Math.atan2(g.y, Math.hypot(g.x, g.z));
    const chestRot = sk.bodies.chest.rot;
    const cf = _v3.set(0, 0, 1).applyQ(chestRot);
    const chestYaw = Math.atan2(cf.x, cf.z);
    hy = chestYaw + clamp(wrapAngle(hy - chestYaw), -1.0, 1.0);
    hp = clamp(hp, -0.5, 0.6) + 0.02 * n[2].fbm(this.time * 0.5);
    if (this.mode === "fall") hp = 0.5; // chin tucked, eyes on the ground
    if (this.mode === "down") hp = 0.1;
    const headDes = _q1.setEulerYXZ(hp, hy + 0.03 * n[3].fbm(this.time * 0.4), 0.02 * n[4].fbm(this.time * 0.3));
    if (this.mode === "down" || this.mode === "getup") this.rel.neck.setEulerYXZ(hp * 0.5, 0, 0);
    else this.rel.neck.copy(_q2.copy(chestRot).conj().mul(headDes));

    // Arms.
    for (const i of [0, 1] as const) {
      const sgn = i === 0 ? 1 : -1;
      const sh = this.rel[i === 0 ? "shoulderL" : "shoulderR"], el = this.rel[i === 0 ? "elbowL" : "elbowR"], wr = this.rel[i === 0 ? "wristL" : "wristR"];
      const armFwd = gait * (i === 0 ? Math.cos(ph) : -Math.cos(ph));
      const amp = running ? 0.65 : 0.32 * Math.min(1.2, spd);
      // Threat: arms lift out to the side and counter-rotate (windmill) to shed angular momentum.
      const thr = clamp(this.threat * 1.4, 0, 1);
      const wind = thr * Math.sin(this.time * 9 + i * 1.7) * 0.5;
      let flex = -armFwd * amp - thr * 0.4 + wind;
      let abd = (0.1 + thr * 0.9 + (running ? 0.05 : 0)) * sgn - 0.2 * sgn;
      let elbow = -(running ? 1.45 : 0.22 + 0.12 * spd) - thr * 0.5 - this.crouch * 0.3;
      let twistA = 0;
      // Breathing lifts the shoulders a touch; idle arms hang with a little life.
      flex += 0.02 * n[2].fbm(this.time * 0.25 + i * 5) - breath * 0.01;
      abd += sgn * (0.015 * breath);
      if (this.mode === "air") { flex = -0.5 - 0.3 * clamp(this.comVel.y, -1, 1); abd = sgn * 0.5; elbow = -0.7; }
      if (this.mode === "down") { flex = -0.1; abd = sgn * 0.1; elbow = -0.3; }
      sh.setEulerYXZ(flex, twistA, abd);
      el.setEulerYXZ(elbow, 0, 0);
      wr.setEulerYXZ(-0.1 - (running ? 0.2 : 0), 0, 0);
      // World-space reaches override the joint-space pose.
      const reachT = this.handGoal(i);
      if (reachT) this.armIK(i, reachT.p, reachT.pole);
    }
    if (this.mode === "getup") this.getupPose();
    if (this.mode === "air") this.airLegs();
    if (this.mode === "fall") this.fallLegs();
    if (this.mode === "down") this.downPose();
  }

  /** World-space hand goal for reaching, bracing and getting up. */
  private handGoal(i: 0 | 1): { p: V3; pole: V3 } | null {
    const sk = this.sk;
    const chest = sk.bodies.chest;
    if (this.mode === "fall") {
      if (this.grip && this.gripHand === i) return { p: this.grip.localB.clone(), pole: new V3(0, -1, 0) };
      if (this.reach && this.reach.hand === i) return { p: this.reach.point.clone().addScaled(this.reach.normal, 0.04), pole: new V3(0, -1, 0) };
      // Protective extension: hands toward the predicted impact on the ground.
      const sh = sk.bodies[i === 0 ? "upperArmL" : "upperArmR"].pos;
      const lat = _v4.set(Math.cos(this.heading), 0, -Math.sin(this.heading)).scale(i === 0 ? 0.18 : -0.18);
      const p = sh.clone().addScaled(this.fallDir, 0.45).add(lat);
      p.y = Math.max(this.groundUnder(sh) + 0.05, sh.y - 0.55);
      return { p, pole: this.fallDir.clone().scale(-1).addScaled(UP, -0.5) };
    }
    if (this.mode === "stand" && this.grip && this.gripHand === i) return { p: this.grip.localB.clone(), pole: new V3(0, -1, 0) };
    if (this.mode === "getup" && this.getupRoll >= 0 && i === (this.rollSign > 0 ? 1 : 0)) {
      // Rolling: the far arm reaches across the body to the ground and pulls the roll through.
      const lat = new V3(1, 0, 0).applyQ(chest.rot).setY(0).normalize().scale(this.rollSign * 0.35);
      const p = chest.pos.clone().add(lat);
      p.y = this.groundUnder(chest.pos) + 0.04;
      return { p, pole: new V3(0, 1, 0) };
    }
    if (this.mode === "getup" && this.getupRoll < 0 && this.getupU < 0.45) {
      // Hands planted under the shoulders, pushing the chest up.
      const fwd = new V3(Math.sin(this.getupYaw), 0, Math.cos(this.getupYaw));
      const lat = new V3(Math.cos(this.getupYaw), 0, -Math.sin(this.getupYaw)).scale(i === 0 ? 0.17 : -0.17);
      const p = chest.pos.clone().add(lat).addScaled(fwd, 0.16 * this.sk.lm.H / 1.8);
      p.y = this.groundUnder(chest.pos) + 0.03;
      return { p, pole: fwd.clone().scale(-1).addScaled(UP, 0.2) };
    }
    return null;
  }

  private armIK(i: 0 | 1, goal: V3, pole: V3) {
    const sk = this.sk, L = sk.lm;
    const chest = sk.bodies.chest;
    const sh = _v1.copy(L.shoulder[i]).sub(sk.bindPos.chest).applyQ(chest.rot).add(chest.pos);
    const mid = new V3(), end = new V3();
    twoBone(sh, L.upperArmLen, L.foreArmLen, goal, pole, mid, end);
    const ua = new Q(), fa = new Q();
    segmentRotation(_v2.subVectors(L.elbow[i], L.shoulder[i]), FWD, _v3.subVectors(mid, sh), _v4.copy(pole).scale(-1), ua);
    segmentRotation(_v2.subVectors(L.wrist[i], L.elbow[i]), FWD, _v3.subVectors(end, mid), _v4.copy(pole).scale(-1), fa);
    this.rel[i === 0 ? "shoulderL" : "shoulderR"].copy(_q1.copy(chest.rot).conj().mul(ua));
    this.rel[i === 0 ? "elbowL" : "elbowR"].copy(ua.conj().mul(fa));
    this.rel[i === 0 ? "wristL" : "wristR"].setEulerYXZ(0.5, 0, 0); // palm extended toward the surface
  }

  private fallLegs() {
    // Knees flex, hips flex a little: the classic protective crumple; slight asymmetry per fall.
    const s = this.severity;
    for (const i of [0, 1] as const) {
      const k = 0.5 + 0.4 * s + (i ? 0.15 : 0);
      this.relLeg(i, -0.4 - 0.2 * s, k, 0.2);
    }
  }
  private airLegs() {
    // Air pose comes from poseLegs (foot planning); nothing extra.
  }
  private downPose() {
    for (const i of [0, 1] as const) this.relLeg(i, -0.15, 0.25 + 0.1 * i, 0.3);
    this.rel.lumbar.setEulerYXZ(0.05, 0, 0); this.rel.thoracic.setEulerYXZ(0.05 - this.breath * 0.03, 0, 0);
  }
  private getupPose() {
    if (this.getupRoll >= 0) {
      // Roll: near leg straight, far leg flexes and crosses to drive the roll.
      const far = this.rollSign > 0 ? 1 : 0;
      this.relLeg(far as 0 | 1, -0.5, 0.8, 0.3);
      this.relLeg((1 - far) as 0 | 1, -0.1, 0.2, 0.2);
      this.rel.lumbar.setEulerYXZ(0.2, this.rollSign * 0.3, 0);
      this.rel.thoracic.setEulerYXZ(0.1, this.rollSign * 0.3, 0);
      return;
    }
    const g = this.getupGuide(this.getupU);
    // Hands and knees → kneel on the right knee with the left foot forward → stand.
    const L = { hip: lerp(lerp(lerp(-0.4, -1.55, g.k1), -1.45, g.k2), -0.04, g.k3), knee: lerp(lerp(lerp(0.6, 1.65, g.k1), 1.45, g.k2), 0.08, g.k3), ank: lerp(lerp(0.5, 0.45, g.k1), 0.05, g.k2) };
    const R = { hip: lerp(lerp(lerp(-0.4, -1.55, g.k1), -0.15, g.k2), -0.04, g.k3), knee: lerp(lerp(lerp(0.6, 1.65, g.k1), 1.5, g.k2), 0.08, g.k3), ank: lerp(lerp(0.5, 0.45, g.k1), 0.55, g.k2) * (1 - g.k3) };
    this.relLeg(0, L.hip, L.knee, L.ank);
    this.relLeg(1, R.hip, R.knee, R.ank);
    this.rel.lumbar.setEulerYXZ(lerp(0.1, 0.05, g.k2), 0, 0);
    this.rel.thoracic.setEulerYXZ(lerp(0.05, 0.03, g.k2), 0, 0);
    if (this.getupU >= 0.45) {
      // Kneeling and rising: hands come off the floor, one onto the front knee.
      for (const i of [0, 1] as const) {
        this.rel[i === 0 ? "shoulderL" : "shoulderR"].setEulerYXZ(i === 0 ? -0.5 * (1 - g.k3) : -0.15, 0, (i === 0 ? 1 : -1) * 0.12);
        this.rel[i === 0 ? "elbowL" : "elbowR"].setEulerYXZ(-0.4, 0, 0);
      }
    }
  }
  private relLeg(i: 0 | 1, hip: number, knee: number, ankle: number) {
    this.rel[i === 0 ? "hipL" : "hipR"].setEulerYXZ(hip, 0, (i === 0 ? 1 : -1) * 0.06);
    this.rel[i === 0 ? "kneeL" : "kneeR"].setEulerYXZ(knee, 0, 0);
    this.rel[i === 0 ? "ankleL" : "ankleR"].setEulerYXZ(ankle - (knee + hip) * 0.0, 0, 0);
    this.legJointSpace[i] = true;
  }
  private legJointSpace = [false, false];

  /** Convert desired orientations into joint drive targets. */
  private writeTargets() {
    const sk = this.sk, d = this.des, r = this.rel;
    for (const i of [0, 1] as const) {
      const s = i === 0 ? "L" : "R";
      if (!this.legJointSpace[i] && (this.mode === "stand" || this.mode === "move" || this.mode === "air" || (this.mode === "getup" && this.getupU > 0.62))) {
        r["hip" + s].copy(_q1.copy(d.pelvis).conj().mul(d[`thigh${s}` as Seg]));
        r["knee" + s].copy(_q1.copy(d[`thigh${s}` as Seg]).conj().mul(d[`shin${s}` as Seg]));
        r["ankle" + s].copy(_q1.copy(d[`shin${s}` as Seg]).conj().mul(d[`foot${s}` as Seg]));
      }
      this.legJointSpace[i] = false;
    }
    for (const j of sk.joints) j.target.copy(r[j.name]);
  }

  // ───────────────────────────────────────────────────────────── balance reserve (virtual forces)
  private applyAssist(h: number) {
    void h;
    this.stanceHipTorque();
    const A = this.authority;
    if (A < 0.01) return;
    const sk = this.sk, M = this.m, pow = this.power;
    const pelvis = sk.bodies.pelvis, chest = sk.bodies.chest;
    // Horizontal: COM toward plan (position and velocity), bounded by what feet can transmit.
    if (this.mode === "getup") { this.getupAssist(); return; }
    const com = this.com, v = this.comVel;
    let fx = M * (25 * (this.comRef.x - com.x) + 9 * (this.vRef.x - v.x));
    let fz = M * (25 * (this.comRef.z - com.z) + 9 * (this.vRef.z - v.z));
    const insideF = clamp(0.5 + this.supportMargin / 0.06, 0, 1);
    const cap = A * M * 9.81 * (0.1 + 0.25 * insideF) * (0.7 + 0.3 * pow);
    const fl = Math.hypot(fx, fz);
    if (fl > cap) { fx *= cap / fl; fz *= cap / fl; }
    // Vertical: carry part of the weight on the reference height (the legs carry the rest).
    const target = this.mode === "air" ? pelvis.pos.y : this.pelvisHeightRef(this.running);
    let fy = M * (90 * (target - pelvis.pos.y) - 14 * pelvis.vel.y);
    fy = clamp(fy, -0.3 * M * 9.81 * A, 0.55 * M * 9.81 * A);
    // Weight support acts along the line from the feet to the hips, as a leg would push: it never props up
    // a body whose centre of mass has left its base (that is what makes toppling and stepping necessary).
    let px = 0, pz = 0, pw = 0;
    for (const f of this.feet) if (f.planted) { const w = 0.2 + f.load; px += f.ground.x * w; pz += f.ground.z * w; pw += w; }
    if (pw > 0) {
      px /= pw; pz /= pw;
      const dx = pelvis.pos.x - px, dz = pelvis.pos.z - pz, dy = Math.max(0.3, pelvis.pos.y - this.supportHeight());
      const k = fy / dy;
      fx += dx * k; fz += dz * k;
    } else fy = 0;
    pelvis.sForce.x += fx * 0.55; pelvis.sForce.z += fz * 0.55; pelvis.sForce.y += fy * 0.7;
    chest.sForce.x += fx * 0.45; chest.sForce.z += fz * 0.45; chest.sForce.y += fy * 0.3;
    // Orientation: pelvis and chest upright toward the reference. The torque the feet can supply about the
    // COM is bounded by how far the centre of pressure can travel.
    const pDes = this.des.pelvis;
    const tq = 9.81 * (0.05 + 0.12 * insideF);
    this.uprightTorque(pelvis, pDes, A * M * tq * (0.6 + 0.4 * pow), M * 16, M * 1.4);
    const cDes = _q3.copy(pDes).mul(this.rel.lumbar).mul(this.rel.thoracic);
    this.uprightTorque(chest, cDes, A * M * tq * 0.5 * (0.6 + 0.4 * pow), M * 8, M * 0.8);
  }
  /**
   * Stance-hip torso control (as in SIMBICON): the pelvis is servoed to its world-space reference by the hip
   * muscles of the loaded leg(s). The reaction goes into the stance thigh, so this is an internal torque: it
   * keeps the trunk upright without adding any momentum to the body; foot placement has to do the balancing.
   */
  private stanceHipTorque() {
    if (this.mode !== "stand" && this.mode !== "move") return;
    const sk = this.sk, M = this.m;
    let wl = 0, wr = 0;
    const fl = this.feet[0], fr = this.feet[1];
    if (fl.planted) wl = 0.15 + fl.load;
    if (fr.planted) wr = 0.15 + fr.load;
    const W = wl + wr;
    if (W <= 0) return;
    const pelvis = sk.bodies.pelvis;
    const err = _q1.mulQ(this.des.pelvis, _q2.copy(pelvis.rot).conj()).toRotVec(_v1);
    // Turning is led by the feet; the hips only follow, so yaw must not starve pitch/roll of torque.
    err.y = clamp(err.y, -0.25, 0.25);
    const str = sk.physique.strength * this.tone;
    const t = _v2.copy(err).scale(M * 22 * str).addScaled(pelvis.angVel, -M * 2.2 * str);
    const cap = M * 3.5 * str;
    const tl = t.len();
    if (tl > cap) t.scale(cap / tl);
    pelvis.sTorque.add(t);
    if (wl > 0) sk.bodies.thighL.sTorque.addScaled(t, -wl / W);
    if (wr > 0) sk.bodies.thighR.sTorque.addScaled(t, -wr / W);
  }
  private uprightTorque(b: Body, des: Q, cap: number, kp: number, kd: number) {
    const err = _q1.mulQ(des, _q2.copy(b.rot).conj()).toRotVec(_v1);
    const t = _v2.copy(err).scale(kp).addScaled(b.angVel, -kd);
    const tl = t.len();
    if (tl > cap) t.scale(cap / tl);
    b.sTorque.add(t);
  }
  /** Bounded guide forces for the rise (see updateGetup). */
  private getupAssist() {
    const sk = this.sk, M = this.m, A = this.authority, pow = this.power;
    const pelvis = sk.bodies.pelvis, chest = sk.bodies.chest;
    if (this.getupRoll >= 0) {
      // Roll torque about the body's long axis, bounded.
      const axis = _v1.set(0, 1, 0).applyQ(chest.rot);
      const t = _v2.copy(axis).scale(-this.rollSign * M * 0.85 * A);
      t.addScaled(chest.angVel, -M * 0.3);
      chest.sTorque.add(t); pelvis.sTorque.addScaled(t, 0.6);
      return;
    }
    const g = this.getupGuide(this.getupU);
    const fwd = _v3.set(Math.sin(this.getupYaw), 0, Math.cos(this.getupYaw));
    const base = this.getupAnchor;
    const pT = _v4.set(base.x + fwd.x * g.d, base.y + g.h, base.z + fwd.z * g.d);
    // Rising: the pelvis comes up over the feet, wherever they ended up.
    const kf = smooth((this.getupU - 0.5) / 0.3);
    if (kf > 0) {
      const fl = sk.bodies.footL.pos, fr = sk.bodies.footR.pos;
      pT.x = lerp(pT.x, (fl.x + fr.x) / 2 + fwd.x * 0.03, kf);
      pT.z = lerp(pT.z, (fl.z + fr.z) / 2 + fwd.z * 0.03, kf);
    }
    const trunk = 0.3 * sk.lm.H / 1.8;
    const cT = _v5.set(pT.x + fwd.x * Math.sin(g.th) * trunk, pT.y + Math.cos(g.th) * trunk, pT.z + fwd.z * Math.sin(g.th) * trunk);
    // Limbs on the ground carry part of the weight; the guide supplies what the pushing arms and legs would.
    const comp = lerp(0.55, 0.9, g.k3);
    const cap = A * M * 9.81 * 0.75 * (0.7 + 0.3 * pow);
    const drive = (b: Body, T: V3, share: number) => {
      const m = M * share;
      const f = _v6.set(
        m * (40 * (T.x - b.pos.x) - 9 * b.vel.x),
        m * (60 * (T.y - b.pos.y) - 11 * b.vel.y + 9.81 * comp),
        m * (40 * (T.z - b.pos.z) - 9 * b.vel.z));
      const l = f.len();
      if (l > cap * share * 1.6) f.scale((cap * share * 1.6) / l);
      b.sForce.add(f);
    };
    drive(pelvis, pT, 0.5);
    drive(chest, cT, 0.5);
    const q = _q2.setEulerYXZ(g.th * 0.85, this.getupYaw, 0);
    this.uprightTorque(pelvis, q, A * M * 11, M * 22, M * 2.2);
    this.uprightTorque(chest, _q3.setEulerYXZ(g.th, this.getupYaw, 0), A * M * 8, M * 16, M * 1.5);
  }

  telemetry(): Telemetry {
    return {
      mode: this.mode, label: this.label, com: this.com, comVel: this.comVel, capture: this.capture, support: this.support,
      authority: this.authority, speed: Math.hypot(this.comVel.x, this.comVel.z), stepCount: this.stepCount,
      threat: this.threat, exertion: this.exertion, grip: !!this.grip, heading: this.heading,
    };
  }
  /** External shove (N·s) at a world point on a segment. */
  push(seg: Seg, impulse: V3, at?: V3) {
    const b = this.sk.bodies[seg];
    b.applyImpulse(impulse, at ?? b.pos);
    this.threat = Math.max(this.threat, clamp(impulse.len() / (this.m * 1.2), 0, 1));
  }
  /** Knock the body unconscious-limp for a moment (heavy hit). */
  knockdown() { this.startFall(1); this.tone = 0.1; }
}

const FWD = new V3(0, 0, 1);


/** 2D convex hull (xz) — Andrew's monotone chain. */
function hull2(pts: V3[]): V3[] {
  if (pts.length < 3) return pts.slice();
  const p = pts.slice().sort((a, b) => a.x - b.x || a.z - b.z);
  const cross = (o: V3, a: V3, b: V3) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  const lo: V3[] = [], up: V3[] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/** Distance by which p lies outside a convex polygon (xz); ≤ 0 inside (negative = depth). */
export function distOutside(p: V3, poly: V3[]) {
  if (poly.length === 0) return 1;
  if (poly.length < 3) { let d = Infinity; for (const q of poly) d = Math.min(d, Math.hypot(p.x - q.x, p.z - q.z)); return d; }
  let inside = true, best = Infinity, maxNeg = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b.x - a.x, ez = b.z - a.z;
    const len = Math.hypot(ex, ez) || 1;
    // Outward normal for counter-clockwise hull is (ez, -ex)/len.
    const side = ((p.x - a.x) * ez - (p.z - a.z) * ex) / len;
    if (side > 0) inside = false;
    maxNeg = Math.max(maxNeg, side);
    const t = clamp(((p.x - a.x) * ex + (p.z - a.z) * ez) / (len * len), 0, 1);
    best = Math.min(best, Math.hypot(p.x - (a.x + ex * t), p.z - (a.z + ez * t)));
  }
  return inside ? maxNeg : best;
}

export { hull2 };
