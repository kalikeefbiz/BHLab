// Somatic physics: extended position-based rigid body dynamics (after Müller et al. 2020, "Detailed Rigid
// Body Simulation with Extended Position Based Dynamics"). Small substeps with one constraint pass each give
// stiff, unconditionally stable joints, so a muscle is simply a compliance: strength = 1 / compliance.
//
// Everything a character needs and nothing it doesn't: rigid bodies with diagonal inertia, sphere-set
// colliders, ball joints with swing/twist limits, compliant orientation drives (muscles), point attachments
// (grips, grabs) with force limits, static oriented boxes and a ground plane, Coulomb friction.

import { Q, V3, clamp } from "../math";

export interface Sphere { c: V3; r: number; /** Normal Δλ of this sphere's last contact (persistence for friction). */ lam?: number; }

let nextId = 0;
export class Body {
  readonly id = nextId++;
  pos = new V3(); rot = new Q(); vel = new V3(); angVel = new V3();
  prevPos = new V3(); prevRot = new Q();
  invMass = 0; mass = 0;
  inertia = new V3(); invInertia = new V3();
  spheres: Sphere[] = [];
  /** External force / torque accumulators, applied every substep and cleared after the step. */
  force = new V3(); torque = new V3();
  /** Per-substep force / torque (written by World.onSubstep), cleared after every substep. */
  sForce = new V3(); sTorque = new V3();
  friction = 0.7;
  /** Bodies sharing a nonzero group never collide with each other (a character's own segments). */
  group = 0;
  /** Optional finer filter: bit masks; two bodies of one group collide if (a.selfMask & b.selfBits). */
  selfBits = 0; selfMask = 0;
  linDamp = 0.02; angDamp = 0.05;
  gravityScale = 1;
  /** Contact sensing, filled by the solver each step. */
  contactImpulse = 0; contactNormal = new V3(); touching = false;
  /** Net contact impulse vector this step (N·s), normal plus friction. */
  contactJ = new V3();
  /** Peak contact speed this step (for impact sounds, pain reflexes). */
  impactSpeed = 0;
  sleeping = false;
  constructor(public name = "") {}

  setBox(mass: number, hx: number, hy: number, hz: number) {
    this.setMass(mass, (mass / 3) * (hy * hy + hz * hz), (mass / 3) * (hx * hx + hz * hz), (mass / 3) * (hx * hx + hy * hy));
    return this;
  }
  setMass(m: number, ix: number, iy: number, iz: number) {
    this.mass = m; this.invMass = m > 0 ? 1 / m : 0;
    this.inertia.set(ix, iy, iz);
    this.invInertia.set(ix > 0 ? 1 / ix : 0, iy > 0 ? 1 / iy : 0, iz > 0 ? 1 / iz : 0);
    return this;
  }
  /** out = I_world^-1 v */
  invInertiaMul(v: V3, out: V3) {
    out.copy(v).applyQInv(this.rot);
    out.x *= this.invInertia.x; out.y *= this.invInertia.y; out.z *= this.invInertia.z;
    return out.applyQ(this.rot);
  }
  localToWorld(local: V3, out: V3) { return out.copy(local).applyQ(this.rot).add(this.pos); }
  prevLocalToWorld(local: V3, out: V3) { return out.copy(local).applyQ(this.prevRot).add(this.prevPos); }
  worldToLocal(world: V3, out: V3) { return out.subVectors(world, this.pos).applyQInv(this.rot); }
  pointVelocity(world: V3, out: V3) {
    const rx = world.x - this.pos.x, ry = world.y - this.pos.y, rz = world.z - this.pos.z, w = this.angVel;
    return out.set(this.vel.x + w.y * rz - w.z * ry, this.vel.y + w.z * rx - w.x * rz, this.vel.z + w.x * ry - w.y * rx);
  }
  applyImpulse(p: V3, at: V3) {
    if (!this.invMass) return;
    this.vel.addScaled(p, this.invMass);
    const r = _t1.subVectors(at, this.pos), L = _t2.crossVectors(r, p);
    this.angVel.add(this.invInertiaMul(L, _t3));
  }
}

/** Static oriented box (walls, crates, rails, steps). */
export class StaticBox {
  inv = new Q();
  constructor(public center: V3, public half: V3, public rot = new Q(), public friction = 0.8, public tag = "") { this.inv.copy(rot).conj(); }
  /** Top surface height at a world xz if inside the footprint, else -Infinity. Assumes yaw-only rotation. */
  topAt(x: number, z: number) {
    const p = _t4.set(x - this.center.x, 0, z - this.center.z).applyQInv(this.rot);
    if (Math.abs(p.x) <= this.half.x && Math.abs(p.z) <= this.half.z) return this.center.y + this.half.y;
    return -Infinity;
  }
  /** Closest point on the box surface to p, with outward normal and signed distance. */
  closest(p: V3, outPoint: V3, outNormal: V3) {
    const l = _t4.subVectors(p, this.center).applyQInv(this.rot);
    const h = this.half;
    const cx = clamp(l.x, -h.x, h.x), cy = clamp(l.y, -h.y, h.y), cz = clamp(l.z, -h.z, h.z);
    let dist: number;
    if (cx === l.x && cy === l.y && cz === l.z) {
      // Inside: push out through the nearest face.
      const dx = h.x - Math.abs(l.x), dy = h.y - Math.abs(l.y), dz = h.z - Math.abs(l.z);
      if (dx <= dy && dx <= dz) { outPoint.set(Math.sign(l.x) * h.x, l.y, l.z); outNormal.set(Math.sign(l.x) || 1, 0, 0); dist = -dx; }
      else if (dy <= dz) { outPoint.set(l.x, Math.sign(l.y) * h.y, l.z); outNormal.set(0, Math.sign(l.y) || 1, 0); dist = -dy; }
      else { outPoint.set(l.x, l.y, Math.sign(l.z) * h.z); outNormal.set(0, 0, Math.sign(l.z) || 1); dist = -dz; }
    } else {
      outPoint.set(cx, cy, cz);
      outNormal.set(l.x - cx, l.y - cy, l.z - cz);
      dist = outNormal.len();
      outNormal.scale(1 / dist);
    }
    outPoint.applyQ(this.rot).add(this.center);
    outNormal.applyQ(this.rot);
    return dist;
  }
}

/** Ball joint between parent and child, with an optional muscle drive and swing/twist limits. */
export class Joint {
  /** Joint frame in the parent's local space and in the child's local space (orientation of limit axes). */
  frameP = new Q(); frameC = new Q();
  /** Target child orientation relative to the parent, expressed as q_parent^-1 * q_child. */
  target = new Q();
  /** Drive stiffness (N·m/rad); 0 disables the drive. */
  stiffness = 0;
  /** Peak drive torque (N·m): a muscle can only pull so hard, however far its target is. */
  maxTorque = Infinity;
  /** Relative angular velocity damping (N·m·s/rad). */
  damping = 0;
  /** Twist about the frame's Y axis, swing about X and Z; radians. */
  twist: [number, number] | null = null;
  swingX: [number, number] | null = null;
  swingZ: [number, number] | null = null;
  /** Target angular velocity relative to the parent, in the parent's frame (derived from target motion). */
  targetVel = new V3();
  private prevTarget = new Q();
  private hasPrev = false;
  /** Called by the world once per step: differentiate the target so damping follows intended motion. */
  updateTargetVel(dt: number) {
    if (this.hasPrev) {
      const d = _jq.mulQ(this.target, _jq2.copy(this.prevTarget).conj());
      d.toRotVec(this.targetVel).scale(1 / dt);
      const l = this.targetVel.len();
      if (l > 15) this.targetVel.scale(15 / l);
    }
    this.prevTarget.copy(this.target); this.hasPrev = true;
  }
  /** Torque the drive applied last step (N·m), for muscle activation and fatigue. */
  effort = 0;
  private effortAcc = 0;
  constructor(public parent: Body, public child: Body, public anchorP: V3, public anchorC: V3, public name = "") {}
  beginStep() { this.effortAcc = 0; }
  endStep(dt: number) { this.effort = this.effortAcc / dt; }
  addEffort(lambda: number, h: number) { this.effortAcc += Math.abs(lambda) / h; }
}

const _jq = new Q(), _jq2 = new Q();

/** Point-to-point attachment: hand grip, touch grab, ball-and-socket to the world. */
export class Attachment {
  /** Max sustained force (N) before it slips/breaks; Infinity for a weld. */
  maxForce = Infinity;
  compliance = 0;
  broken = false;
  force = 0;
  constructor(public a: Body, public localA: V3, public b: Body | null, public localB: V3) {}
}

interface Contact { body: Body; other: Body | null; local: V3; otherLocal: V3; n: V3; depth: number; mu: number; lambdaN: number; sphere: Sphere | null; }

const SKIN = 0.002;
const _t1 = new V3(), _t2 = new V3(), _t3 = new V3(), _t4 = new V3(), _t5 = new V3(), _t6 = new V3(), _t7 = new V3();
const _q1 = new Q(), _q2 = new Q(), _q3 = new Q();
const _pa = new V3(), _pb = new V3(), _n = new V3(), _ra = new V3(), _rb = new V3();

export class World {
  bodies: Body[] = [];
  joints: Joint[] = [];
  attachments: Attachment[] = [];
  boxes: StaticBox[] = [];
  gravity = new V3(0, -9.81, 0);
  groundY = 0; groundFriction = 0.9;
  substeps = 8;
  /** Called at the start of every substep with the substep length: apply forces here. */
  onSubstep: ((h: number) => void) | null = null;
  private contacts: Contact[] = [];
  private contactPool: Contact[] = [];
  time = 0;

  add(b: Body) { this.bodies.push(b); return b; }
  remove(b: Body) { this.bodies = this.bodies.filter((x) => x !== b); }

  /** Ground height under a point, including the tops of static boxes. */
  heightAt(x: number, z: number, below = Infinity) {
    let h = this.groundY;
    for (const b of this.boxes) { const t = b.topAt(x, z); if (t > h && t <= below) h = t; }
    return h;
  }

  step(dt: number) {
    const n = this.substeps, h = dt / n;
    for (const b of this.bodies) { b.contactImpulse = 0; b.touching = false; b.impactSpeed = 0; b.contactJ.set(0, 0, 0); }
    for (const j of this.joints) { j.beginStep(); j.updateTargetVel(dt); }
    for (const a of this.attachments) a.force = 0;
    for (let s = 0; s < n; s++) {
      this.onSubstep?.(h);
      this.integrate(h);
      this.collide();
      this.solvePositions(h);
      this.updateVelocities(h);
      this.solveVelocities(h);
    }
    for (const j of this.joints) j.endStep(dt);
    for (const a of this.attachments) { a.force /= n; if (a.force > a.maxForce) a.broken = true; }
    this.attachments = this.attachments.filter((a) => !a.broken);
    for (const b of this.bodies) { b.force.set(0, 0, 0); b.torque.set(0, 0, 0); }
    this.time += dt;
  }

  private integrate(h: number) {
    for (const b of this.bodies) {
      if (!b.invMass) continue;
      b.prevPos.copy(b.pos); b.prevRot.copy(b.rot);
      b.vel.addScaled(this.gravity, h * b.gravityScale).addScaled(b.force, h * b.invMass).addScaled(b.sForce, h * b.invMass);
      b.pos.addScaled(b.vel, h);
      // Torque and gyroscopic term (explicit; tiny for limb segments).
      const w = b.angVel;
      const Iw = _t1.copy(w).applyQInv(b.rot); Iw.x *= b.inertia.x; Iw.y *= b.inertia.y; Iw.z *= b.inertia.z; Iw.applyQ(b.rot);
      const tau = _t2.copy(b.torque).add(b.sTorque).sub(_t3.crossVectors(w, Iw));
      b.sForce.set(0, 0, 0); b.sTorque.set(0, 0, 0);
      w.add(b.invInertiaMul(tau, _t3).scale(h));
      const q = b.rot;
      const dx = 0.5 * h * w.x, dy = 0.5 * h * w.y, dz = 0.5 * h * w.z;
      const x = q.x, y = q.y, z = q.z, ww = q.w;
      q.x += dx * ww + dy * z - dz * y; q.y += dy * ww + dz * x - dx * z; q.z += dz * ww + dx * y - dy * x; q.w += -dx * x - dy * y - dz * z;
      q.normalize();
    }
  }

  private getContact(): Contact {
    return this.contactPool.pop() ?? { body: null as unknown as Body, other: null, local: new V3(), otherLocal: new V3(), n: new V3(), depth: 0, mu: 0, lambdaN: 0, sphere: null };
  }

  private collide() {
    for (const c of this.contacts) this.contactPool.push(c);
    this.contacts.length = 0;
    const bodies = this.bodies;
    const wc = _t5, cp = _t6, nn = _t7;
    for (const b of bodies) {
      if (!b.invMass || b.sleeping) continue;
      for (const s of b.spheres) {
        b.localToWorld(s.c, wc);
        // Ground plane.
        const d = wc.y - s.r - this.groundY;
        if (d < SKIN) {
          const c = this.getContact();
          c.body = b; c.other = null; c.n.set(0, 1, 0); c.depth = -d; c.mu = Math.min(b.friction, this.groundFriction) * 1.15; c.lambdaN = 0; c.sphere = s;
          b.worldToLocal(_t4.set(wc.x, wc.y - s.r, wc.z), c.local); c.otherLocal.set(wc.x, this.groundY, wc.z);
          this.contacts.push(c);
        }
        for (const box of this.boxes) {
          const dist = box.closest(wc, cp, nn);
          if (dist < s.r + SKIN) {
            const c = this.getContact();
            c.body = b; c.other = null; c.n.copy(nn); c.depth = s.r - dist; c.mu = Math.min(b.friction, box.friction) * 1.15; c.lambdaN = 0; c.sphere = s;
            b.worldToLocal(_t4.copy(wc).addScaled(nn, -s.r), c.local); c.otherLocal.copy(cp);
            this.contacts.push(c);
          }
        }
      }
    }
    // Dynamic pairs (sphere sets). O(n²) over a few dozen bodies is cheaper than any broad phase here.
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        if (!a.invMass && !b.invMass) continue;
        if (a.group && a.group === b.group && !((a.selfMask & b.selfBits) || (b.selfMask & a.selfBits))) continue;
        for (const sa of a.spheres) {
          a.localToWorld(sa.c, _pa);
          for (const sb of b.spheres) {
            b.localToWorld(sb.c, _pb);
            const dx = _pa.x - _pb.x, dy = _pa.y - _pb.y, dz = _pa.z - _pb.z, rr = sa.r + sb.r;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= rr * rr || d2 < 1e-12) continue;
            const d = Math.sqrt(d2);
            const c = this.getContact();
            c.body = a; c.other = b; c.n.set(dx / d, dy / d, dz / d); c.depth = rr - d; c.mu = Math.min(a.friction, b.friction); c.lambdaN = 0; c.sphere = null;
            a.worldToLocal(_t4.copy(_pa).addScaled(c.n, -sa.r), c.local);
            b.worldToLocal(_t4.copy(_pb).addScaled(c.n, sb.r), c.otherLocal);
            this.contacts.push(c);
          }
        }
      }
    }
  }

  /** Generalised inverse mass of a body for a correction along n at world offset r. */
  private static wPos(b: Body | null, r: V3, n: V3) {
    if (!b || !b.invMass) return 0;
    const rn = _t1.crossVectors(r, n);
    return b.invMass + rn.dot(b.invInertiaMul(rn, _t2));
  }
  private static applyPos(b: Body | null, r: V3, p: V3, sign: number) {
    if (!b || !b.invMass) return;
    b.pos.addScaled(p, sign * b.invMass);
    const dth = b.invInertiaMul(_t1.crossVectors(r, p), _t2).scale(sign);
    const q = b.rot, dx = 0.5 * dth.x, dy = 0.5 * dth.y, dz = 0.5 * dth.z;
    const x = q.x, y = q.y, z = q.z, w = q.w;
    q.x += dx * w + dy * z - dz * y; q.y += dy * w + dz * x - dx * z; q.z += dz * w + dx * y - dy * x; q.w += -dx * x - dy * y - dz * z;
    q.normalize();
  }
  /** Move world point pa (on a) toward pb (on b, or fixed if b null) by the full gap. Returns Δλ. */
  positional(a: Body, pa: V3, b: Body | null, pb: V3, compliance: number, h: number, maxLambda = Infinity) {
    const gap = _n.subVectors(pb, pa);
    const c = gap.len();
    if (c < 1e-9) return 0;
    gap.scale(1 / c);
    _ra.subVectors(pa, a.pos);
    if (b) _rb.subVectors(pb, b.pos);
    const w = World.wPos(a, _ra, gap) + World.wPos(b, _rb, gap);
    if (w === 0) return 0;
    let dl = c / (w + compliance / (h * h));
    if (dl > maxLambda) dl = maxLambda;
    const p = _t3.copy(gap).scale(dl);
    World.applyPos(a, _ra, p, 1);
    World.applyPos(b, _rb, p, -1);
    return dl;
  }
  /** Rotate a by +rotVec and b by -rotVec, weighted by inverse inertia. Returns Δλ. */
  angular(a: Body, b: Body | null, rotVec: V3, compliance: number, h: number, maxLambda = Infinity) {
    const ang = rotVec.len();
    if (ang < 1e-9) return 0;
    const n = _t4.copy(rotVec).scale(1 / ang);
    const wa = a.invMass ? n.dot(a.invInertiaMul(n, _t5)) : 0;
    const wb = b && b.invMass ? n.dot(b.invInertiaMul(n, _t5)) : 0;
    if (wa + wb === 0) return 0;
    let dl = ang / (wa + wb + compliance / (h * h));
    if (dl > maxLambda) dl = maxLambda;
    const p = _t6.copy(n).scale(dl);
    for (const [body, sign] of [[a, 1], [b, -1]] as const) {
      if (!body || !body.invMass) continue;
      const dth = body.invInertiaMul(p, _t5).scale(sign);
      const q = body.rot, dx = 0.5 * dth.x, dy = 0.5 * dth.y, dz = 0.5 * dth.z;
      const x = q.x, y = q.y, z = q.z, w = q.w;
      q.x += dx * w + dy * z - dz * y; q.y += dy * w + dz * x - dx * z; q.z += dz * w + dx * y - dy * x; q.w += -dx * x - dy * y - dz * z;
      q.normalize();
    }
    return dl;
  }

  private solvePositions(h: number) {
    // Joints: attachment, drive, limits.
    for (const j of this.joints) {
      const a = j.parent, b = j.child;
      a.localToWorld(j.anchorP, _pa); b.localToWorld(j.anchorC, _pb);
      this.positional(b, _pb, a, _pa, 0, h);
      if (j.stiffness > 0) {
        // Desired child orientation = parent * target; correction rotates the child toward it.
        const des = _q1.mulQ(a.rot, j.target);
        const err = _q2.mulQ(des, _q3.copy(b.rot).conj());
        const rv = err.toRotVec(_t7);
        const dl = this.angular(b, a, rv, 1 / j.stiffness, h, j.maxTorque * h * h);
        j.addEffort(dl, h);
      }
      if (j.twist || j.swingX || j.swingZ) this.solveLimit(j, h);
    }
    for (const at of this.attachments) {
      at.a.localToWorld(at.localA, _pa);
      if (at.b) at.b.localToWorld(at.localB, _pb); else _pb.copy(at.localB);
      const dl = this.positional(at.a, _pa, at.b, _pb, at.compliance, h);
      at.force += dl / (h * h);
    }
    // Contacts with positional Coulomb friction.
    for (const c of this.contacts) {
      const a = c.body;
      a.localToWorld(c.local, _pa);
      if (c.other) c.other.localToWorld(c.otherLocal, _pb); else _pb.copy(c.otherLocal);
      const depth = _t1.subVectors(_pb, _pa).dot(c.n);
      if (depth < -SKIN) continue;
      let dl = 0;
      if (depth > 0) {
        const target = _t7.copy(_pa).addScaled(c.n, depth);
        dl = this.positional(a, _pa, c.other, target, 0, h);
      }
      // Resting contacts alternate between tiny corrections and none; keep a decaying memory of the load so
      // static friction doesn't vanish on the substeps where the joints happened to lift the sole clear.
      const mem = c.sphere ? (c.sphere.lam ?? 0) : 0;
      if (c.sphere) c.sphere.lam = Math.max(dl, mem * 0.85);
      c.lambdaN += Math.max(dl, depth > -SKIN * 0.5 ? mem * 0.85 : 0) - dl;
      if (c.lambdaN <= 0 && dl <= 0) continue;
      c.lambdaN += dl;
      a.contactJ.addScaled(c.n, dl / h); if (c.other) c.other.contactJ.addScaled(c.n, -dl / h);
      a.contactImpulse += dl / h; a.touching = true; a.contactNormal.copy(c.n);
      if (c.other) { c.other.contactImpulse += dl / h; c.other.touching = true; c.other.contactNormal.copy(c.n).scale(-1); }
      // Static friction: undo tangential slip of the contact point this substep, up to mu * normal impulse.
      a.localToWorld(c.local, _pa);
      const prevA = a.prevLocalToWorld(c.local, _t2);
      const slip = _t3.subVectors(_pa, prevA);
      if (c.other) {
        const ob = c.other;
        const cur = ob.localToWorld(c.otherLocal, _t5), prv = ob.prevLocalToWorld(c.otherLocal, _t6);
        slip.sub(_t7.subVectors(cur, prv));
      }
      slip.addScaled(c.n, -slip.dot(c.n));
      const sl = slip.len();
      if (sl > 1e-9) {
        const tgt = _pb.copy(_pa).addScaled(slip, -1);
        const fdir = _t4.copy(slip).scale(-1 / sl);
        const fl = this.positional(a, _pa, c.other, tgt, 0, h, c.mu * c.lambdaN);
        a.contactJ.addScaled(fdir, fl / h); if (c.other) c.other.contactJ.addScaled(fdir, -fl / h);
      }
    }
  }

  private solveLimit(j: Joint, h: number) {
    // Relative rotation in the joint frame: r = frameP^-1 * (qp^-1 qc) * frameC.
    const rel = _q1.copy(j.parent.rot).conj().mul(j.child.rot);
    const r = _q2.copy(j.frameP).conj().mul(rel).mul(j.frameC);
    if (r.w < 0) r.set(-r.x, -r.y, -r.z, -r.w);
    // Swing-twist about Y.
    const tl = Math.hypot(r.y, r.w) || 1;
    const twist = _q3.set(0, r.y / tl, 0, r.w / tl);
    let tAng = 2 * Math.atan2(twist.y, twist.w);
    const swing = new Q().mulQ(r, twist.clone().conj());
    const sv = swing.toRotVec(_t1); // y component ~0
    let sx = sv.x, sz = sv.z, changed = false;
    if (j.twist) { const c = clamp(tAng, j.twist[0], j.twist[1]); if (c !== tAng) { tAng = c; changed = true; } }
    if (j.swingX) { const c = clamp(sx, j.swingX[0], j.swingX[1]); if (c !== sx) { sx = c; changed = true; } }
    if (j.swingZ) { const c = clamp(sz, j.swingZ[0], j.swingZ[1]); if (c !== sz) { sz = c; changed = true; } }
    if (!changed) return;
    const clamped = new Q().setRotVec(sx, 0, sz).mul(new Q().setAxisAngle(0, 1, 0, tAng));
    // Desired child world rotation = qp * frameP * clamped * frameC^-1.
    const des = new Q().mulQ(j.parent.rot, j.frameP).mul(clamped).mul(new Q().copy(j.frameC).conj());
    const err = new Q().mulQ(des, new Q().copy(j.child.rot).conj());
    const rv = err.toRotVec(new V3());
    this.angular(j.child, j.parent, rv, 0, h);
  }

  private updateVelocities(h: number) {
    for (const b of this.bodies) {
      if (!b.invMass) continue;
      b.vel.subVectors(b.pos, b.prevPos).scale(1 / h);
      const dq = _q1.mulQ(b.rot, _q2.copy(b.prevRot).conj());
      const s = dq.w >= 0 ? 2 / h : -2 / h;
      b.angVel.set(dq.x * s, dq.y * s, dq.z * s);
    }
  }

  private solveVelocities(h: number) {
    for (const b of this.bodies) {
      if (!b.invMass) continue;
      b.vel.scale(Math.max(0, 1 - b.linDamp * h));
      b.angVel.scale(Math.max(0, 1 - b.angDamp * h));
    }
    // Joint damping: viscous coupling of relative angular velocity (the passive part of muscle tone).
    for (const j of this.joints) {
      if (j.damping <= 0) continue;
      const a = j.parent, b = j.child;
      // Relative spin error against the intended relative spin (feed-forward): damping must not resist the
      // motion the muscles are asked to make, only deviations from it.
      const want = _t6.copy(j.targetVel).applyQ(a.rot);
      const dw = _t1.subVectors(a.angVel, b.angVel).add(want);
      const mag = dw.len();
      if (mag < 1e-9) continue;
      const n = _t2.copy(dw).scale(1 / mag);
      const wa = n.dot(a.invInertiaMul(n, _t3)), wb = n.dot(b.invInertiaMul(n, _t3));
      // Impulse that removes a fraction of the relative spin; implicit, so stable for any damping.
      const imp = (mag * (j.damping * h)) / (1 + j.damping * h * (wa + wb)) ;
      const p = _t4.copy(n).scale(imp);
      b.angVel.add(b.invInertiaMul(p, _t3));
      a.angVel.sub(a.invInertiaMul(p, _t3));
    }
    // Contacts: restitution-free normal velocity, record impact speeds.
    for (const c of this.contacts) {
      if (c.lambdaN <= 0) continue;
      const a = c.body;
      a.localToWorld(c.local, _pa);
      const va = a.pointVelocity(_pa, _t1);
      if (c.other) va.sub(c.other.pointVelocity(_pa, _t2));
      const vn = va.dot(c.n);
      if (-vn > a.impactSpeed) a.impactSpeed = -vn;
      if (c.other && -vn > c.other.impactSpeed) c.other.impactSpeed = -vn;
      // Dynamic friction (velocity level): remove tangential contact velocity up to mu * normal impulse.
      const vt = _t2.copy(va).addScaled(c.n, -vn);
      const vtl = vt.len();
      if (vtl < 1e-6) continue;
      const fn = c.lambdaN / h; // normal impulse this substep
      _ra.subVectors(_pa, a.pos);
      const dir = _t3.copy(vt).scale(-1 / vtl);
      const wa = World.wPos(a, _ra, dir);
      let wb = 0;
      if (c.other) { _rb.subVectors(_pa, c.other.pos); wb = World.wPos(c.other, _rb, dir); }
      const jt = Math.min(vtl / (wa + wb), c.mu * fn);
      const imp = _t5.copy(dir).scale(jt);
      a.applyImpulse(imp, _pa);
      if (c.other) c.other.applyImpulse(imp.scale(-1), _pa);
    }
  }
}
