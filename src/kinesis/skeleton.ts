/**
 * KINESIS — 26-Joint Anatomical Humanoid Skeleton, Forward Kinematics,
 * Center-of-Mass / Capture-Point Telemetry & Analytical 2-Bone IK.
 *
 * Anthropometric proportions follow classic 8-head athletic human canon (1.80 m stature, ~78.4 kg).
 * Coordinate convention: +Y up, +Z forward, +X character-left (right-handed, Three.js native).
 */

import {
  DEG2RAD,
  EulerXYZ,
  JointLimits,
  Quat,
  Vec3,
  clamp,
  euler,
  qConj,
  qFromEulerXYZ,
  qMul,
  qNorm,
  qRotateVec,
  v3,
  v3Add,
  v3Cross,
  v3Dist,
  v3Dot,
  v3Len,
  v3Norm,
  v3Scale,
  v3Sub,
} from "./math";

export type BoneId =
  | "pelvis"
  | "spine_lumbar"
  | "spine_thoracic"
  | "chest"
  | "neck"
  | "head"
  | "clavicle_l"
  | "upper_arm_l"
  | "forearm_l"
  | "hand_l"
  | "clavicle_r"
  | "upper_arm_r"
  | "forearm_r"
  | "hand_r"
  | "thigh_l"
  | "shin_l"
  | "foot_l"
  | "toe_l"
  | "thigh_r"
  | "shin_r"
  | "foot_r"
  | "toe_r";

export interface BoneDef {
  id: BoneId;
  parent: BoneId | null;
  /** Local offset from parent joint in rest pose (meters) */
  offset: Vec3;
  /** Segment length along primary bone axis (meters) */
  length: number;
  /** Direction of segment vector in local rest frame */
  axis: Vec3;
  /** Anthropometric segment mass in kg (at 78.4 kg reference build) */
  mass: number;
  /** Collision capsule radius in meters */
  radius: number;
  /** Anatomical joint angular limits (radians) */
  limits: JointLimits;
  /** Default PD stiffness (kp) and damping (kd) for active-ragdoll servo */
  kp: number;
  kd: number;
}

const d = DEG2RAD;

export const BONE_DEFS: readonly BoneDef[] = [
  {
    id: "pelvis",
    parent: null,
    offset: v3(0, 0.96, 0),
    length: 0.16,
    axis: v3(0, 1, 0),
    mass: 13.5,
    radius: 0.135,
    limits: { minX: -180 * d, maxX: 180 * d, minY: -180 * d, maxY: 180 * d, minZ: -180 * d, maxZ: 180 * d },
    kp: 180,
    kd: 22,
  },
  {
    id: "spine_lumbar",
    parent: "pelvis",
    offset: v3(0, 0.11, 0),
    length: 0.15,
    axis: v3(0, 1, 0),
    mass: 8.5,
    radius: 0.125,
    limits: { minX: -28 * d, maxX: 48 * d, minY: -26 * d, maxY: 26 * d, minZ: -25 * d, maxZ: 25 * d },
    kp: 220,
    kd: 26,
  },
  {
    id: "spine_thoracic",
    parent: "spine_lumbar",
    offset: v3(0, 0.15, 0),
    length: 0.16,
    axis: v3(0, 1, 0),
    mass: 11.5,
    radius: 0.135,
    limits: { minX: -24 * d, maxX: 38 * d, minY: -32 * d, maxY: 32 * d, minZ: -22 * d, maxZ: 22 * d },
    kp: 210,
    kd: 25,
  },
  {
    id: "chest",
    parent: "spine_thoracic",
    offset: v3(0, 0.16, 0),
    length: 0.15,
    axis: v3(0, 1, 0),
    mass: 9.5,
    radius: 0.145,
    limits: { minX: -20 * d, maxX: 28 * d, minY: -25 * d, maxY: 25 * d, minZ: -18 * d, maxZ: 18 * d },
    kp: 200,
    kd: 24,
  },
  {
    id: "neck",
    parent: "chest",
    offset: v3(0, 0.15, 0.01),
    length: 0.095,
    axis: v3(0, 1, 0),
    mass: 1.8,
    radius: 0.058,
    limits: { minX: -38 * d, maxX: 45 * d, minY: -55 * d, maxY: 55 * d, minZ: -32 * d, maxZ: 32 * d },
    kp: 170,
    kd: 20,
  },
  {
    id: "head",
    parent: "neck",
    offset: v3(0, 0.095, 0.01),
    length: 0.21,
    axis: v3(0, 1, 0),
    mass: 4.8,
    radius: 0.098,
    limits: { minX: -30 * d, maxX: 35 * d, minY: -45 * d, maxY: 45 * d, minZ: -25 * d, maxZ: 25 * d },
    kp: 165,
    kd: 19,
  },

  // Left Arm (+X is character left)
  {
    id: "clavicle_l",
    parent: "chest",
    offset: v3(0.055, 0.115, 0.01),
    length: 0.145,
    axis: v3(1, 0, 0),
    mass: 0.8,
    radius: 0.048,
    limits: { minX: -20 * d, maxX: 20 * d, minY: -22 * d, maxY: 26 * d, minZ: -14 * d, maxZ: 32 * d },
    kp: 150,
    kd: 18,
  },
  {
    id: "upper_arm_l",
    parent: "clavicle_l",
    offset: v3(0.145, -0.01, 0),
    length: 0.30,
    axis: v3(0, -1, 0),
    mass: 2.2,
    radius: 0.052,
    limits: { minX: -165 * d, maxX: 65 * d, minY: -85 * d, maxY: 90 * d, minZ: -25 * d, maxZ: 155 * d },
    kp: 145,
    kd: 17,
  },
  {
    id: "forearm_l",
    parent: "upper_arm_l",
    offset: v3(0, -0.30, 0),
    length: 0.27,
    axis: v3(0, -1, 0),
    mass: 1.5,
    radius: 0.042,
    limits: { minX: -145 * d, maxX: 4 * d, minY: -75 * d, maxY: 75 * d, minZ: -12 * d, maxZ: 12 * d },
    kp: 130,
    kd: 16,
  },
  {
    id: "hand_l",
    parent: "forearm_l",
    offset: v3(0, -0.27, 0),
    length: 0.17,
    axis: v3(0, -1, 0),
    mass: 0.6,
    radius: 0.042,
    limits: { minX: -70 * d, maxX: 70 * d, minY: -35 * d, maxY: 35 * d, minZ: -35 * d, maxZ: 35 * d },
    kp: 95,
    kd: 12,
  },

  // Right Arm (-X is character right)
  {
    id: "clavicle_r",
    parent: "chest",
    offset: v3(-0.055, 0.115, 0.01),
    length: 0.145,
    axis: v3(-1, 0, 0),
    mass: 0.8,
    radius: 0.048,
    limits: { minX: -20 * d, maxX: 20 * d, minY: -26 * d, maxY: 22 * d, minZ: -32 * d, maxZ: 14 * d },
    kp: 150,
    kd: 18,
  },
  {
    id: "upper_arm_r",
    parent: "clavicle_r",
    offset: v3(-0.145, -0.01, 0),
    length: 0.30,
    axis: v3(0, -1, 0),
    mass: 2.2,
    radius: 0.052,
    limits: { minX: -165 * d, maxX: 65 * d, minY: -90 * d, maxY: 85 * d, minZ: -155 * d, maxZ: 25 * d },
    kp: 145,
    kd: 17,
  },
  {
    id: "forearm_r",
    parent: "upper_arm_r",
    offset: v3(0, -0.30, 0),
    length: 0.27,
    axis: v3(0, -1, 0),
    mass: 1.5,
    radius: 0.042,
    limits: { minX: -145 * d, maxX: 4 * d, minY: -75 * d, maxY: 75 * d, minZ: -12 * d, maxZ: 12 * d },
    kp: 130,
    kd: 16,
  },
  {
    id: "hand_r",
    parent: "forearm_r",
    offset: v3(0, -0.27, 0),
    length: 0.17,
    axis: v3(0, -1, 0),
    mass: 0.6,
    radius: 0.042,
    limits: { minX: -70 * d, maxX: 70 * d, minY: -35 * d, maxY: 35 * d, minZ: -35 * d, maxZ: 35 * d },
    kp: 95,
    kd: 12,
  },

  // Left Leg
  {
    id: "thigh_l",
    parent: "pelvis",
    offset: v3(0.098, -0.045, 0),
    length: 0.435,
    axis: v3(0, -1, 0),
    mass: 8.2,
    radius: 0.078,
    limits: { minX: -125 * d, maxX: 42 * d, minY: -42 * d, maxY: 42 * d, minZ: -25 * d, maxZ: 55 * d },
    kp: 240,
    kd: 28,
  },
  {
    id: "shin_l",
    parent: "thigh_l",
    offset: v3(0, -0.435, 0),
    length: 0.42,
    axis: v3(0, -1, 0),
    mass: 3.8,
    radius: 0.056,
    limits: { minX: -3 * d, maxX: 145 * d, minY: -14 * d, maxY: 14 * d, minZ: -8 * d, maxZ: 8 * d },
    kp: 210,
    kd: 25,
  },
  {
    id: "foot_l",
    parent: "shin_l",
    offset: v3(0, -0.42, 0),
    length: 0.16,
    axis: v3(0, 0, 1),
    mass: 1.2,
    radius: 0.048,
    limits: { minX: -48 * d, maxX: 52 * d, minY: -25 * d, maxY: 25 * d, minZ: -28 * d, maxZ: 28 * d },
    kp: 165,
    kd: 19,
  },
  {
    id: "toe_l",
    parent: "foot_l",
    offset: v3(0, -0.045, 0.145),
    length: 0.08,
    axis: v3(0, 0, 1),
    mass: 0.25,
    radius: 0.028,
    limits: { minX: -55 * d, maxX: 30 * d, minY: -10 * d, maxY: 10 * d, minZ: -10 * d, maxZ: 10 * d },
    kp: 80,
    kd: 10,
  },

  // Right Leg
  {
    id: "thigh_r",
    parent: "pelvis",
    offset: v3(-0.098, -0.045, 0),
    length: 0.435,
    axis: v3(0, -1, 0),
    mass: 8.2,
    radius: 0.078,
    limits: { minX: -125 * d, maxX: 42 * d, minY: -42 * d, maxY: 42 * d, minZ: -55 * d, maxZ: 25 * d },
    kp: 240,
    kd: 28,
  },
  {
    id: "shin_r",
    parent: "thigh_r",
    offset: v3(0, -0.435, 0),
    length: 0.42,
    axis: v3(0, -1, 0),
    mass: 3.8,
    radius: 0.056,
    limits: { minX: -3 * d, maxX: 145 * d, minY: -14 * d, maxY: 14 * d, minZ: -8 * d, maxZ: 8 * d },
    kp: 210,
    kd: 25,
  },
  {
    id: "foot_r",
    parent: "shin_r",
    offset: v3(0, -0.42, 0),
    length: 0.16,
    axis: v3(0, 0, 1),
    mass: 1.2,
    radius: 0.048,
    limits: { minX: -48 * d, maxX: 52 * d, minY: -25 * d, maxY: 25 * d, minZ: -28 * d, maxZ: 28 * d },
    kp: 165,
    kd: 19,
  },
  {
    id: "toe_r",
    parent: "foot_r",
    offset: v3(0, -0.045, 0.145),
    length: 0.08,
    axis: v3(0, 0, 1),
    mass: 0.25,
    radius: 0.028,
    limits: { minX: -55 * d, maxX: 30 * d, minY: -10 * d, maxY: 10 * d, minZ: -10 * d, maxZ: 10 * d },
    kp: 80,
    kd: 10,
  },
] as const;

export const BONE_MAP: Record<BoneId, BoneDef> = Object.fromEntries(
  BONE_DEFS.map((b) => [b.id, b]),
) as Record<BoneId, BoneDef>;

export const TOTAL_REFERENCE_MASS = BONE_DEFS.reduce((acc, b) => acc + b.mass, 0);

export interface JointPose {
  rot: EulerXYZ;
  vel: EulerXYZ;
}

export interface WorldBoneTransform {
  id: BoneId;
  pos: Vec3;
  rot: Quat;
  endPos: Vec3;
  comPos: Vec3;
}

export type SkeletonPose = Record<BoneId, EulerXYZ>;

export function createZeroPose(): SkeletonPose {
  const pose = {} as SkeletonPose;
  for (const b of BONE_DEFS) {
    pose[b.id] = euler(0, 0, 0);
  }
  return pose;
}

export function clonePose(src: SkeletonPose): SkeletonPose {
  const out = {} as SkeletonPose;
  for (const b of BONE_DEFS) {
    const e = src[b.id];
    out[b.id] = euler(e.x, e.y, e.z);
  }
  return out;
}

/**
 * Compute world transforms for all 22 primary articulated bones from root world pos/quat + local joint Eulers.
 */
export function computeWorldTransforms(
  rootPos: Vec3,
  rootQuat: Quat,
  localPose: SkeletonPose,
  scale = 1.0,
): Record<BoneId, WorldBoneTransform> {
  const out = {} as Record<BoneId, WorldBoneTransform>;

  for (const def of BONE_DEFS) {
    if (def.parent === null) {
      const localQ = qFromEulerXYZ(localPose[def.id]);
      const rot = qNorm(qMul(rootQuat, localQ));
      const pos = { x: rootPos.x, y: rootPos.y, z: rootPos.z };
      const segVec = qRotateVec(rot, v3Scale(def.axis, def.length * scale));
      out[def.id] = {
        id: def.id,
        pos,
        rot,
        endPos: v3Add(pos, segVec),
        comPos: v3Add(pos, v3Scale(segVec, 0.45)),
      };
    } else {
      const p = out[def.parent];
      const worldOffset = qRotateVec(p.rot, v3Scale(def.offset, scale));
      const pos = v3Add(p.pos, worldOffset);
      const localQ = qFromEulerXYZ(localPose[def.id]);
      const rot = qNorm(qMul(p.rot, localQ));
      const segVec = qRotateVec(rot, v3Scale(def.axis, def.length * scale));
      out[def.id] = {
        id: def.id,
        pos,
        rot,
        endPos: v3Add(pos, segVec),
        comPos: v3Add(pos, v3Scale(segVec, 0.45)),
      };
    }
  }

  return out;
}

/**
 * Compute mass-weighted whole-body Center of Mass (CoM).
 */
export function computeCenterOfMass(
  transforms: Record<BoneId, WorldBoneTransform>,
): Vec3 {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let totalM = 0;
  for (const def of BONE_DEFS) {
    const c = transforms[def.id].comPos;
    sx += c.x * def.mass;
    sy += c.y * def.mass;
    sz += c.z * def.mass;
    totalM += def.mass;
  }
  return { x: sx / totalM, y: sy / totalM, z: sz / totalM };
}

/**
 * Compute Extrapolated Center of Mass (XCoM / Capture Point) in XZ plane:
 *   XCoM = CoM + v_CoM / omega_0,  where omega_0 = sqrt(g / l_pendulum)
 * Fundamental to Hof (2005) & Euphoria balance recovery.
 */
export function computeCapturePoint(
  com: Vec3,
  comVel: Vec3,
  groundY: number,
  gravity = 9.81,
): Vec3 {
  const l = Math.max(0.45, com.y - groundY);
  const omega0 = Math.sqrt(Math.max(0.5, gravity) / l);
  return {
    x: com.x + comVel.x / omega0,
    y: groundY,
    z: com.z + comVel.z / omega0,
  };
}

export interface TwoBoneIKResult {
  upperLocal: EulerXYZ;
  lowerFlex: number; // positive = knee bend backward (+X) or elbow bend forward (-X)
  reached: boolean;
}

/**
 * Analytical 2-Bone IK solver in parent-local space with soft-reach damping (eliminates knee/elbow pop).
 * Works cleanly for both legs (pole forward +Z, knee bends +X) and arms (pole backward/outward, elbow bends -X).
 */
export function solveTwoBoneIK(
  rootWorld: Vec3,
  parentWorldRot: Quat,
  targetWorld: Vec3,
  poleWorldDir: Vec3,
  upperLen: number,
  lowerLen: number,
  isArm: boolean,
): TwoBoneIKResult {
  const invParent = qConj(parentWorldRot);
  const targetLocal = qRotateVec(invParent, v3Sub(targetWorld, rootWorld));
  const poleLocal = v3Norm(qRotateVec(invParent, poleWorldDir));

  const rawDist = v3Len(targetLocal);
  const maxReach = (upperLen + lowerLen) * 0.992;
  const minReach = Math.abs(upperLen - lowerLen) + 0.04;

  // Soft-extension compression near full reach to avoid snapping
  let dist = rawDist;
  const softZone = maxReach * 0.94;
  if (dist > softZone) {
    const excess = dist - softZone;
    const span = maxReach - softZone;
    dist = softZone + span * Math.tanh(excess / Math.max(1e-4, span));
  }
  dist = clamp(dist, minReach, maxReach);

  // Law of cosines for upper & lower angles
  const cosUpper = clamp(
    (upperLen * upperLen + dist * dist - lowerLen * lowerLen) / (2 * upperLen * dist),
    -1,
    1,
  );
  const cosKnee = clamp(
    (upperLen * upperLen + lowerLen * lowerLen - dist * dist) / (2 * upperLen * lowerLen),
    -1,
    1,
  );

  const upperAngle = Math.acos(cosUpper);
  const hingeBend = Math.PI - Math.acos(cosKnee); // 0 = straight, PI = folded

  const toTarget = v3Norm(targetLocal);
  // Build orthonormal bend plane using pole vector
  const poleProj = v3Sub(poleLocal, v3Scale(toTarget, v3Dot(poleLocal, toTarget)));
  const bendDir = v3Len(poleProj) > 1e-4 ? v3Norm(poleProj) : v3(0, 0, isArm ? -1 : 1);

  // Upper limb direction in parent local frame
  const upperDir = v3Norm(
    v3Add(v3Scale(toTarget, Math.cos(upperAngle)), v3Scale(bendDir, Math.sin(upperAngle))),
  );

  // Convert upperDir (rest axis is -Y) to local XYZ Euler (pitch X, yaw Y, roll Z)
  // Rest vector is (0, -1, 0).
  // Rotating (0, -1, 0) by Rx(px) -> (0, -cos(px), -sin(px)); then Rz(rz) tilts in X.
  const pitchX = Math.atan2(-upperDir.z, -upperDir.y);
  const horizLen = Math.hypot(upperDir.y, upperDir.z);
  const rollZ = Math.atan2(upperDir.x, Math.max(1e-4, horizLen));

  // Subtle yaw alignment toward pole plane
  const rightAxis = v3Cross(upperDir, bendDir);
  const yawY = clamp(Math.atan2(rightAxis.z, Math.max(0.25, Math.abs(rightAxis.x))) * 0.25, -0.5, 0.5);

  return {
    upperLocal: euler(pitchX, yawY, rollZ),
    lowerFlex: isArm ? -hingeBend : hingeBend,
    reached: rawDist <= maxReach * 1.02,
  };
}

/** Helper to compute world foot heel/ball contact positions from foot transform. */
export function getFootContactPoints(foot: WorldBoneTransform): { heel: Vec3; ball: Vec3 } {
  const heel = v3Add(foot.pos, qRotateVec(foot.rot, v3(0, -0.055, -0.03)));
  const ball = v3Add(foot.pos, qRotateVec(foot.rot, v3(0, -0.055, 0.145)));
  return { heel, ball };
}

/** Distance from a point in XZ to the convex hull/segment of foot contacts (Support Polygon). */
export function computeStabilityMargin(
  xcom: Vec3,
  leftFoot: Vec3,
  rightFoot: Vec3,
  leftGrounded: boolean,
  rightGrounded: boolean,
): { margin: number; supportCenter: Vec3; outDir: Vec3 } {
  if (!leftGrounded && !rightGrounded) {
    const mid = v3Scale(v3Add(leftFoot, rightFoot), 0.5);
    const diff = v3(xcom.x - mid.x, 0, xcom.z - mid.z);
    return { margin: -v3Len(diff), supportCenter: mid, outDir: v3Norm(diff) };
  }
  if (leftGrounded && !rightGrounded) {
    const diff = v3(xcom.x - leftFoot.x, 0, xcom.z - leftFoot.z);
    const d = v3Len(diff);
    return { margin: 0.13 - d, supportCenter: leftFoot, outDir: d > 1e-4 ? v3Norm(diff) : v3(0, 0, 1) };
  }
  if (!leftGrounded && rightGrounded) {
    const diff = v3(xcom.x - rightFoot.x, 0, xcom.z - rightFoot.z);
    const d = v3Len(diff);
    return { margin: 0.13 - d, supportCenter: rightFoot, outDir: d > 1e-4 ? v3Norm(diff) : v3(0, 0, 1) };
  }

  // Both feet grounded: distance from XCoM to capsule segment between feet (with anatomical foot length/width)
  const ax = leftFoot.x;
  const az = leftFoot.z;
  const bx = rightFoot.x;
  const bz = rightFoot.z;
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  let t = 0.5;
  if (lenSq > 1e-5) {
    t = clamp(((xcom.x - ax) * abx + (xcom.z - az) * abz) / lenSq, 0, 1);
  }
  const cx = ax + abx * t;
  const cz = az + abz * t;
  const dx = xcom.x - cx;
  const dz = xcom.z - cz;
  const dist = Math.hypot(dx, dz);
  const footRadius = 0.16; // effective BoS half-depth
  const supportCenter = v3((ax + bx) * 0.5, (leftFoot.y + rightFoot.y) * 0.5, (az + bz) * 0.5);
  return {
    margin: footRadius - dist,
    supportCenter,
    outDir: dist > 1e-4 ? v3(dx / dist, 0, dz / dist) : v3(0, 0, 1),
  };
}

export function getStature(transforms: Record<BoneId, WorldBoneTransform>): number {
  const headTop = transforms.head.endPos.y;
  const lowFoot = Math.min(transforms.foot_l.pos.y, transforms.foot_r.pos.y) - 0.055;
  return Math.max(0, headTop - lowFoot);
}

export function boneSegmentDistance(a: WorldBoneTransform, b: WorldBoneTransform): number {
  return v3Dist(a.comPos, b.comPos);
}
