// Somatic anatomy: a parametric adult human built from anthropometric tables (segment lengths as fractions of
// stature, segment masses as fractions of body mass, after Winter and de Leva), turned into an articulated
// rigid-body skeleton with anatomical joint ranges and muscle drives.
//
// Conventions: bind pose stands at the origin facing +Z, X is the body's left, Y up. Every segment's bind
// orientation is identity, so a joint target is simply "rotation away from the bind pose".

import { Q, V3 } from "./math";
import { Body, Joint, World } from "./physics/xpbd";

export interface Physique {
  /** Stature (m). */
  height: number;
  /** Body mass (kg). */
  mass: number;
  /** 0 slight … 1 very muscular; shapes the skin and raises available torque. */
  muscle: number;
  /** 0 lean … 1 heavy; shapes the skin and soft-tissue jiggle. */
  fat: number;
  /** Neuromuscular strength multiplier (0.2 frail … 1.6 elite). Scales every muscle and the balance reserve. */
  strength: number;
}

export const DEFAULT_PHYSIQUE: Physique = { height: 1.8, mass: 78, muscle: 0.55, fat: 0.25, strength: 1 };

export type Seg =
  | "pelvis" | "abdomen" | "chest" | "head"
  | "upperArmL" | "foreArmL" | "handL" | "upperArmR" | "foreArmR" | "handR"
  | "thighL" | "shinL" | "footL" | "thighR" | "shinR" | "footR";

export const SEGMENTS: Seg[] = ["pelvis", "abdomen", "chest", "head", "upperArmL", "foreArmL", "handL", "upperArmR", "foreArmR", "handR", "thighL", "shinL", "footL", "thighR", "shinR", "footR"];

/** Bind-pose landmarks (world, metres) for a given physique. Shared by the skeleton, the skin and the IK. */
export interface Landmarks {
  H: number;
  hip: [V3, V3]; knee: [V3, V3]; ankle: [V3, V3]; heel: [V3, V3]; toe: [V3, V3]; ball: [V3, V3];
  shoulder: [V3, V3]; elbow: [V3, V3]; wrist: [V3, V3]; fingertip: [V3, V3];
  lumbar: V3; thoracic: V3; neck: V3; headTop: V3; headCenter: V3; pelvisCenter: V3; chestCenter: V3;
  footHalfWidth: number; soleHeight: number;
  thighLen: number; shinLen: number; upperArmLen: number; foreArmLen: number;
  /** Girth factors from build: 1 average. */
  girth: number; muscleG: number;
}

export function landmarks(p: Physique): Landmarks {
  const H = p.height;
  // Body mass index relative to an average adult drives girth; muscle and fat redistribute it.
  const bmi = p.mass / (H * H);
  const girth = Math.sqrt(bmi / 23);
  const muscleG = 0.85 + p.muscle * 0.35;
  const side = (s: number, x: number, y: number, z: number) => new V3(s * x, y, z);
  const pair = (x: number, y: number, z: number): [V3, V3] => [side(1, x, y, z), side(-1, x, y, z)];
  const soleHeight = 0.012 * H;
  const hipX = 0.052 * H * Math.min(1.15, girth), ankleX = hipX + 0.022 * H;
  const ankleY = 0.039 * H + soleHeight * 0.5;
  const footLen = 0.152 * H;
  const shX = 0.116 * H * (0.94 + 0.1 * muscleG), shY = 0.815 * H;
  const up = 0.186 * H, fo = 0.146 * H, ha = 0.108 * H;
  const ab1 = 0.2, ab2 = 0.26; // bind abduction of upper arm and forearm (rad)
  const elX = shX + up * Math.sin(ab1), elY = shY - up * Math.cos(ab1);
  const wrX = elX + fo * Math.sin(ab2), wrY = elY - fo * Math.cos(ab2);
  const ftX = wrX + ha * Math.sin(ab2 * 0.9), ftY = wrY - ha * Math.cos(ab2 * 0.9);
  const hipY = 0.51 * H, kneeY = 0.285 * H;
  const kneeX = hipX + (ankleX - hipX) * ((hipY - kneeY) / (hipY - ankleY));
  return {
    H,
    hip: pair(hipX, hipY, 0.0), knee: pair(kneeX, kneeY, 0.012 * H), ankle: pair(ankleX, ankleY, 0),
    heel: pair(ankleX, soleHeight * 0.5, -0.26 * footLen), toe: pair(ankleX + 0.012 * H, soleHeight * 0.5, 0.74 * footLen),
    ball: pair(ankleX + 0.008 * H, soleHeight * 0.5, 0.5 * footLen),
    shoulder: pair(shX, shY, -0.01 * H), elbow: pair(elX, elY, -0.016 * H), wrist: pair(wrX, wrY, -0.004 * H), fingertip: pair(ftX, ftY, 0.006 * H),
    lumbar: new V3(0, 0.585 * H, -0.012 * H), thoracic: new V3(0, 0.665 * H, -0.016 * H), neck: new V3(0, 0.83 * H, -0.02 * H),
    headTop: new V3(0, H, 0), headCenter: new V3(0, 0.925 * H, 0.004 * H),
    pelvisCenter: new V3(0, 0.545 * H, -0.006 * H), chestCenter: new V3(0, 0.745 * H, 0.0),
    footHalfWidth: 0.026 * H * Math.min(1.2, girth), soleHeight,
    thighLen: hipY - kneeY, shinLen: kneeY - ankleY, upperArmLen: up, foreArmLen: fo,
    girth, muscleG,
  };
}

/** Mass fractions (de Leva 1996, adult male, rounded). */
const MASS: Record<Seg, number> = {
  pelvis: 0.1117, abdomen: 0.1633, chest: 0.1596, head: 0.0694,
  upperArmL: 0.0271, foreArmL: 0.0162, handL: 0.0061, upperArmR: 0.0271, foreArmR: 0.0162, handR: 0.0061,
  thighL: 0.1416, shinL: 0.0433, footL: 0.0137, thighR: 0.1416, shinR: 0.0433, footR: 0.0137,
};

export interface JointSpec {
  name: string; parent: Seg; child: Seg; at: V3;
  k: number; d: number;
  /** Peak muscle torque (N·m) for a 75 kg, strength-1 body. */
  T: number;
  twist: [number, number]; swingX: [number, number]; swingZ: [number, number];
}

export class Skeleton {
  bodies = {} as Record<Seg, Body>;
  joints: Joint[] = [];
  jointBy = {} as Record<string, Joint>;
  /** Bind pose segment origins (centre of mass) in world. */
  bindPos = {} as Record<Seg, V3>;
  /** Base stiffness/damping per joint, before strength and tone scaling. */
  base = {} as Record<string, { k: number; d: number; T: number }>;
  totalMass = 0;
  /** Global muscle gains (tuning). */
  stiffnessGain = 3; dampingGain = 1.8;
  lm: Landmarks;
  readonly group: number;
  private static nextGroup = 1;

  constructor(public world: World, public physique: Physique) {
    this.group = Skeleton.nextGroup++;
    this.lm = landmarks(physique);
    this.build();
  }

  private build() {
    const L = this.lm, p = this.physique, H = L.H, M = p.mass, g = L.girth, mg = L.muscleG;
    const mk = (seg: Seg, com: V3, half: V3, spheres: { c: V3; r: number }[], friction = 0.6) => {
      const b = new Body(seg);
      const m = MASS[seg] * M;
      b.setBox(m, half.x, half.y, half.z);
      // Distal segments get extra rotational inertia (a standard articulated-solver conditioning step): a
      // 1 kg foot under a 78 kg body otherwise makes the joint chain converge slowly and feel soft.
      if (seg.startsWith("foot") || seg.startsWith("hand")) b.setMass(m, b.inertia.x * 4, b.inertia.y * 4, b.inertia.z * 4);
      b.pos.copy(com); b.prevPos.copy(com);
      b.spheres = spheres.map((s) => ({ c: s.c.clone().sub(com), r: s.r }));
      b.group = this.group; b.friction = friction;
      b.linDamp = 0.05; b.angDamp = 0.3;
      this.bodies[seg] = b; this.bindPos[seg] = com.clone();
      this.world.add(b);
      this.totalMass += m;
    };
    const mid = (a: V3, b: V3, t = 0.5) => a.clone().lerp(b, t);
    const tw = 0.13 * H * g; // torso half width-ish
    // Trunk.
    mk("pelvis", L.pelvisCenter.clone(), new V3(tw * 0.9, 0.05 * H, 0.06 * H * g), [
      { c: new V3(0.05 * H, 0.53 * H, -0.01 * H), r: 0.06 * H * Math.sqrt(g) },
      { c: new V3(-0.05 * H, 0.53 * H, -0.01 * H), r: 0.06 * H * Math.sqrt(g) },
    ]);
    mk("abdomen", mid(L.lumbar, L.thoracic), new V3(tw * 0.85, 0.04 * H, 0.06 * H * g), [
      { c: new V3(0, 0.625 * H, 0.0), r: 0.075 * H * Math.sqrt(g) },
    ]);
    mk("chest", L.chestCenter.clone(), new V3(tw, 0.08 * H, 0.065 * H * g), [
      { c: new V3(0.045 * H, 0.735 * H, 0.0), r: 0.068 * H * Math.sqrt(g) },
      { c: new V3(-0.045 * H, 0.735 * H, 0.0), r: 0.068 * H * Math.sqrt(g) },
      { c: new V3(0, 0.79 * H, -0.01 * H), r: 0.06 * H },
    ]);
    mk("head", L.headCenter.clone(), new V3(0.045 * H, 0.07 * H, 0.055 * H), [
      { c: new V3(0, 0.93 * H, 0.004 * H), r: 0.058 * H },
      { c: new V3(0, 0.87 * H, -0.004 * H), r: 0.03 * H },
    ], 0.5);
    for (const [i, s] of [[0, "L"], [1, "R"]] as const) {
      const ua = `upperArm${s}` as Seg, fa = `foreArm${s}` as Seg, ha = `hand${s}` as Seg;
      const th = `thigh${s}` as Seg, sh = `shin${s}` as Seg, ft = `foot${s}` as Seg;
      const rA = 0.026 * H * mg * Math.sqrt(g);
      mk(ua, mid(L.shoulder[i], L.elbow[i], 0.44), new V3(rA, L.upperArmLen / 2, rA), [
        { c: mid(L.shoulder[i], L.elbow[i], 0.3), r: rA }, { c: mid(L.shoulder[i], L.elbow[i], 0.8), r: rA * 0.9 },
      ]);
      mk(fa, mid(L.elbow[i], L.wrist[i], 0.42), new V3(rA * 0.8, L.foreArmLen / 2, rA * 0.8), [
        { c: mid(L.elbow[i], L.wrist[i], 0.2), r: rA * 0.85 }, { c: mid(L.elbow[i], L.wrist[i], 0.75), r: rA * 0.65 },
      ]);
      mk(ha, mid(L.wrist[i], L.fingertip[i], 0.4), new V3(0.012 * H, 0.05 * H, 0.025 * H), [
        { c: mid(L.wrist[i], L.fingertip[i], 0.35), r: 0.024 * H }, { c: mid(L.wrist[i], L.fingertip[i], 0.8), r: 0.016 * H },
      ], 0.9);
      const rT = 0.045 * H * Math.sqrt(g) * (0.9 + 0.1 * mg);
      mk(th, mid(L.hip[i], L.knee[i], 0.43), new V3(rT, L.thighLen / 2, rT), [
        { c: mid(L.hip[i], L.knee[i], 0.3), r: rT }, { c: mid(L.hip[i], L.knee[i], 0.75), r: rT * 0.8 },
      ]);
      const rS = 0.03 * H * Math.sqrt(g);
      mk(sh, mid(L.knee[i], L.ankle[i], 0.42), new V3(rS, L.shinLen / 2, rS), [
        { c: mid(L.knee[i], L.ankle[i], 0.15), r: rS * 1.05 }, { c: mid(L.knee[i], L.ankle[i], 0.55), r: rS * 0.95 },
        { c: mid(L.knee[i], L.ankle[i], 0.88), r: rS * 0.7 },
      ]);
      // Foot: a sole of contact spheres at heel, outer/inner ball and toe; flat when the ankle is neutral.
      const fr = L.soleHeight * 0.5 + 0.004;
      const fw = L.footHalfWidth;
      const heel = L.heel[i], toe = L.toe[i], ball = L.ball[i];
      const yC = fr;
      mk(ft, new V3(heel.x * 0.5 + toe.x * 0.5, 0.035 * H, (heel.z + toe.z) * 0.45), new V3(fw, 0.025 * H, (toe.z - heel.z) / 2), [
        { c: new V3(heel.x, yC, heel.z + fr * 0.6), r: fr },
        { c: new V3(ball.x + fw * 0.8, yC, ball.z), r: fr }, { c: new V3(ball.x - fw * 0.8, yC, ball.z), r: fr },
        { c: new V3(toe.x, yC, toe.z - fr), r: fr },
        { c: new V3(heel.x, 0.045 * H, heel.z * 0.3), r: 0.03 * H },
      ], 1.0);
    }
    // Self-collision: legs against each other, arms against trunk and legs. Bit i = segment class.
    const B = this.bodies, bit = (b: Body, bits: number, mask: number) => { b.selfBits = bits; b.selfMask = mask; };
    const LEGL = 1, LEGR = 2, TRUNK = 4, ARML = 8, ARMR = 16;
    for (const s of ["thighL", "shinL", "footL"] as Seg[]) bit(B[s], LEGL, LEGR | ARML | ARMR);
    for (const s of ["thighR", "shinR", "footR"] as Seg[]) bit(B[s], LEGR, LEGL | ARML | ARMR);
    for (const s of ["pelvis", "abdomen", "chest", "head"] as Seg[]) bit(B[s], TRUNK, 0);
    for (const s of ["foreArmL", "handL"] as Seg[]) bit(B[s], ARML, TRUNK | LEGL | LEGR | ARMR);
    for (const s of ["foreArmR", "handR"] as Seg[]) bit(B[s], ARMR, TRUNK | LEGL | LEGR);
    bit(B.upperArmL, 0, 0); bit(B.upperArmR, 0, 0);
    bit(B.thighL, LEGL, LEGR | ARML | ARMR);

    const specs: JointSpec[] = [
      { name: "lumbar", parent: "pelvis", child: "abdomen", at: L.lumbar, k: 900, d: 70, T: 420, twist: [-0.45, 0.45], swingX: [-0.45, 0.8], swingZ: [-0.45, 0.45] },
      { name: "thoracic", parent: "abdomen", child: "chest", at: L.thoracic, k: 800, d: 60, T: 360, twist: [-0.5, 0.5], swingX: [-0.35, 0.55], swingZ: [-0.4, 0.4] },
      { name: "neck", parent: "chest", child: "head", at: L.neck, k: 160, d: 7, T: 90, twist: [-1.25, 1.25], swingX: [-0.75, 0.85], swingZ: [-0.6, 0.6] },
    ];
    for (const [i, s, m] of [[0, "L", 1], [1, "R", -1]] as const) {
      const mz = (a: number, b: number): [number, number] => (m > 0 ? [a, b] : [-b, -a]);
      specs.push(
        { name: `hip${s}`, parent: "pelvis", child: `thigh${s}` as Seg, at: L.hip[i], k: 1100, d: 60, T: 480, twist: [-0.7, 0.7], swingX: [-2.2, 0.55], swingZ: mz(-0.45, 0.9) },
        { name: `knee${s}`, parent: `thigh${s}` as Seg, child: `shin${s}` as Seg, at: L.knee[i], k: 1000, d: 35, T: 440, twist: [-0.2, 0.2], swingX: [-0.02, 2.5], swingZ: [-0.06, 0.06] },
        { name: `ankle${s}`, parent: `shin${s}` as Seg, child: `foot${s}` as Seg, at: L.ankle[i], k: 500, d: 8, T: 320, twist: [-0.35, 0.35], swingX: [-0.5, 0.9], swingZ: [-0.4, 0.4] },
        { name: `shoulder${s}`, parent: "chest", child: `upperArm${s}` as Seg, at: L.shoulder[i], k: 260, d: 14, T: 170, twist: [-1.4, 1.4], swingX: [-3.0, 1.0], swingZ: mz(-0.9, 2.8) },
        { name: `elbow${s}`, parent: `upperArm${s}` as Seg, child: `foreArm${s}` as Seg, at: L.elbow[i], k: 160, d: 5, T: 120, twist: [-1.3, 1.3], swingX: [-2.6, 0.05], swingZ: [-0.08, 0.08] },
        { name: `wrist${s}`, parent: `foreArm${s}` as Seg, child: `hand${s}` as Seg, at: L.wrist[i], k: 45, d: 0.7, T: 35, twist: [-0.25, 0.25], swingX: [-1.2, 1.2], swingZ: [-0.5, 0.5] },
      );
    }
    for (const sp of specs) {
      const pb = this.bodies[sp.parent], cb = this.bodies[sp.child];
      const j = new Joint(pb, cb, sp.at.clone().sub(pb.pos), sp.at.clone().sub(cb.pos), sp.name);
      j.twist = sp.twist; j.swingX = sp.swingX; j.swingZ = sp.swingZ;
      this.base[sp.name] = { k: sp.k, d: sp.d, T: sp.T };
      this.joints.push(j); this.jointBy[sp.name] = j;
      this.world.joints.push(j);
    }
    this.applyTone(1);
  }

  /** Muscle tone: 1 = fully active, 0 = unconscious. Scales with mass and strength. */
  applyTone(tone: number, overrides?: Partial<Record<string, number>>) {
    const mScale = this.physique.mass / 75, s = this.physique.strength * (0.85 + 0.3 * this.physique.muscle);
    for (const j of this.joints) {
      const b = this.base[j.name];
      const t = overrides?.[j.name] ?? tone;
      j.stiffness = b.k * this.stiffnessGain * mScale * s * t;
      // Muscles saturate: peak torque grows with cross-section (mass^(2/3)) and strength, not with tone.
      j.maxTorque = b.T * Math.pow(mScale, 2 / 3) * s;
      // Passive damping never fully disappears (tissue viscosity).
      j.damping = b.d * this.dampingGain * mScale * (0.25 + 0.75 * Math.sqrt(Math.max(0, t * s)));
    }
  }

  com(out: V3) {
    out.set(0, 0, 0);
    for (const s of SEGMENTS) out.addScaled(this.bodies[s].pos, this.bodies[s].mass);
    return out.scale(1 / this.totalMass);
  }
  comVel(out: V3) {
    out.set(0, 0, 0);
    for (const s of SEGMENTS) out.addScaled(this.bodies[s].vel, this.bodies[s].mass);
    return out.scale(1 / this.totalMass);
  }
  /** Teleport the whole skeleton to its bind pose transformed by (pos, yaw). */
  reset(x: number, z: number, yaw: number) {
    const q = new Q().setAxisAngle(0, 1, 0, yaw);
    for (const s of SEGMENTS) {
      const b = this.bodies[s];
      b.pos.copy(this.bindPos[s]).applyQ(q).add(new V3(x, 0, z));
      b.rot.copy(q); b.prevPos.copy(b.pos); b.prevRot.copy(b.rot);
      b.vel.set(0, 0, 0); b.angVel.set(0, 0, 0);
    }
  }
  dispose() {
    const set = new Set(Object.values(this.bodies));
    this.world.bodies = this.world.bodies.filter((b) => !set.has(b));
    this.world.joints = this.world.joints.filter((j) => !this.joints.includes(j));
    this.world.attachments = this.world.attachments.filter((a) => !set.has(a.a));
  }
}
