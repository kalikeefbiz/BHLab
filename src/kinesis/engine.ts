/**
 * KINESIS — Active-Ragdoll, Dynamic Motion Synthesis (DMS) & Biomechanical Character Engine
 *
 * Pure TypeScript simulation core (zero DOM/WebGL dependencies, deterministic 120Hz substepping).
 * Synthesizes:
 *  - Living idle (diaphragmatic breathing, autonomic sway, periodic weight shifting, gaze tracking)
 *  - Grounded locomotion (walk, jog, sprint, crouch, acceleration/braking lean, turn banking, 2-bone terrain leg IK)
 *  - Euphoria-inspired active balance & reflex synthesis:
 *      * Ankle/hip counter-torque & arm windmilling
 *      * Capture-Point (XCoM) protective stumble stepping
 *      * Environmental hand-brace IK against walls, barriers & crates
 *      * Compliant active-ragdoll fall with head protection & autonomous get-up
 *  - Environmental interactions: Vault, Climb/Mantle, Take Cover, Vehicle Entry/Exit, Kinetic Combat
 *  - Real-time physiological muscle activation & Verlet secondary cloth/hair dynamics
 */

import {
  ContextActionCandidate,
  KinesisEnvironment,
  BraceSurfaceHit,
} from "./environment";
import {
  Quat,
  Vec3,
  clamp,
  euler,
  expDamp,
  expDampAngle,
  expDampV3,
  lerp,
  qFromEulerXYZ,
  qNorm,
  qRotateVec,
  smoothstep,
  stepJointPD,
  v3,
  v3Add,
  v3Dist,
  v3DistXZ,
  v3Dot,
  v3Len,
  v3Norm,
  v3Scale,
  v3Sub,
  wrapAngle,
} from "./math";
import { MuscleState, createMuscleState, updateMuscles } from "./muscles";
import { VerletChain, createVerletChain, stepVerletChain } from "./secondary";
import {
  BONE_DEFS,
  BoneId,
  SkeletonPose,
  TOTAL_REFERENCE_MASS,
  WorldBoneTransform,
  computeCapturePoint,
  computeCenterOfMass,
  computeStabilityMargin,
  computeWorldTransforms,
  createZeroPose,
  solveTwoBoneIK,
} from "./skeleton";

export type CharacterState =
  | "BALANCED"
  | "AIRBORNE"
  | "STUMBLING"
  | "RAGDOLL"
  | "GETTING_UP"
  | "VAULTING"
  | "CLIMBING"
  | "COVER"
  | "IN_VEHICLE"
  | "STRIKING";

export interface ControlInput {
  /** Desired movement direction in world XZ plane (magnitude 0..1: 0.35 walk, 0.7 jog, 1.0 sprint) */
  moveX: number;
  moveZ: number;
  sprint: boolean;
  crouch: boolean;
  jumpPressed: boolean;
  actionPressed: boolean;
  strikePressed: boolean;
  /** Optional world position the character's head/eyes should track */
  lookTarget?: Vec3 | null;
}

export interface SimulationConfig {
  gravity: number; // default 9.81 m/s^2
  muscleTone: number; // default 1.0 (0.25 .. 1.5)
  massKg: number; // default 78.4 kg (55 .. 110)
  timeScale: number; // default 1.0 (0.15 .. 1.0)
}

export interface ImpulseEvent {
  boneId: BoneId;
  point: Vec3;
  impulse: Vec3;
  age: number;
}

export interface TelemetrySnapshot {
  state: CharacterState;
  speed: number;
  com: Vec3;
  xcom: Vec3;
  supportCenter: Vec3;
  stabilityMargin: number;
  leftFootPos: Vec3;
  rightFootPos: Vec3;
  leftGrounded: boolean;
  rightGrounded: boolean;
  braceHit: BraceSurfaceHit | null;
  braceSide: "left" | "right" | null;
  lastImpulse: ImpulseEvent | null;
  groundReactionForce: number;
  peakMuscleLoad: number;
  contextAction: ContextActionCandidate;
  stumbleSteps: number;
}

interface FootStepState {
  worldPos: Vec3;
  startPos: Vec3;
  targetPos: Vec3;
  swingT: number; // 1 = planted, 0..1 = swinging
  grounded: boolean;
  surfaceNormal: Vec3;
}

export class KinesisEngine {
  readonly env: KinesisEnvironment;
  readonly config: SimulationConfig = {
    gravity: 9.81,
    muscleTone: 1.0,
    massKg: TOTAL_REFERENCE_MASS,
    timeScale: 1.0,
  };

  // Root physical state (pelvis world coordinates)
  rootPos: Vec3 = v3(0, 0.96, 0);
  rootVel: Vec3 = v3(0, 0, 0);
  facingYaw = 0; // radians, 0 = +Z
  facingYawVel = 0;
  rootPitch = 0;
  rootPitchVel = 0;
  rootRoll = 0;
  rootRollVel = 0;

  // Behavioral state
  state: CharacterState = "BALANCED";
  stateTime = 0;
  simTime = 0;

  // Active-ragdoll PD joint states
  readonly jointPos: SkeletonPose = createZeroPose();
  readonly jointVel: SkeletonPose = createZeroPose();
  readonly targetPose: SkeletonPose = createZeroPose();
  readonly extTorque: SkeletonPose = createZeroPose();

  // Cached FK transforms
  worldTransforms: Record<BoneId, WorldBoneTransform>;

  // Biomechanics telemetry
  com: Vec3 = v3(0, 1.02, 0);
  prevCom: Vec3 = v3(0, 1.02, 0);
  comVel: Vec3 = v3(0, 0, 0);
  xcom: Vec3 = v3(0, 0, 0);
  stabilityMargin = 0.16;
  supportCenter: Vec3 = v3(0, 0, 0);
  groundReactionForce = 770;
  peakMuscleLoad = 0.15;

  // Physiological muscles
  readonly muscles: MuscleState = createMuscleState();

  // Verlet secondary chains (hair tuft + 2 tactical waist straps)
  readonly secondaryChains: VerletChain[] = [];

  // Locomotion & living idle internals
  private breathPhase = 0;
  private idleShiftTimer = 3.5;
  private idleWeightBias = 0.0; // -1 right, +1 left
  private idleWeightTarget = 0.25;
  private gaitPhase = 0;
  private crouchAmount = 0;
  private landingImpact = 0;
  private jumpAnticipation = 0;
  private prevHorizVel: Vec3 = v3();
  private smoothAccelLocal: Vec3 = v3();

  // Foot IK & protective stepping
  private leftFoot: FootStepState;
  private rightFoot: FootStepState;
  private activeSwingFoot: "left" | "right" | null = null;
  private stumbleSteps = 0;
  private stumbleEnergy = 0;
  private braceHit: BraceSurfaceHit | null = null;
  private braceSide: "left" | "right" | null = null;

  // Action choreography parameters
  private actionStartPos: Vec3 = v3();
  private actionEndPos: Vec3 = v3();
  private actionMidPos: Vec3 = v3();
  private actionDuration = 0.7;
  private actionYaw = 0;
  private coverNormal: Vec3 = v3(0, 0, 1);
  private strikeCombo = 0;
  private lastImpulse: ImpulseEvent | null = null;
  private pendulumCooldown = 0;

  // Fixed-timestep accumulator (120Hz physics)
  private accumulator = 0;
  private readonly fixedDt = 1 / 120;

  // Context action cache
  private contextAction: ContextActionCandidate;

  constructor(env?: KinesisEnvironment) {
    this.env = env ?? new KinesisEnvironment();

    this.leftFoot = {
      worldPos: v3(0.11, 0, 0.02),
      startPos: v3(0.11, 0, 0.02),
      targetPos: v3(0.11, 0, 0.02),
      swingT: 1,
      grounded: true,
      surfaceNormal: v3(0, 1, 0),
    };
    this.rightFoot = {
      worldPos: v3(-0.11, 0, -0.02),
      startPos: v3(-0.11, 0, -0.02),
      targetPos: v3(-0.11, 0, -0.02),
      swingT: 1,
      grounded: true,
      surfaceNormal: v3(0, 1, 0),
    };

    this.worldTransforms = computeWorldTransforms(
      this.rootPos,
      this.getRootQuat(),
      this.jointPos,
    );
    this.com = computeCenterOfMass(this.worldTransforms);
    this.prevCom = { ...this.com };
    this.xcom = { x: this.com.x, y: 0, z: this.com.z };

    // Initialize secondary Verlet chains
    const headPos = this.worldTransforms.head.endPos;
    const pelvPos = this.worldTransforms.pelvis.pos;
    this.secondaryChains.push(
      createVerletChain("hair_tail", v3Add(headPos, v3(0, -0.04, -0.09)), v3(0, -1, -0.3), 5, 0.048, 0.92, 0.85),
      createVerletChain("strap_l", v3Add(pelvPos, v3(0.13, -0.02, -0.06)), v3(0.15, -1, -0.1), 5, 0.068, 0.94, 1.0),
      createVerletChain("strap_r", v3Add(pelvPos, v3(-0.13, -0.02, -0.06)), v3(-0.15, -1, -0.1), 5, 0.068, 0.94, 1.0),
    );

    this.contextAction = this.env.detectContextAction(
      v3(this.rootPos.x, 0, this.rootPos.z),
      this.getForwardDir(),
      false,
    );
  }

  getRootQuat(): Quat {
    return qNorm(qFromEulerXYZ(euler(this.rootPitch, this.facingYaw, this.rootRoll)));
  }

  getForwardDir(): Vec3 {
    return v3(Math.sin(this.facingYaw), 0, Math.cos(this.facingYaw));
  }

  getRightDir(): Vec3 {
    // Character right is -X in local frame -> (-cos(yaw), 0, sin(yaw))
    return v3(-Math.cos(this.facingYaw), 0, Math.sin(this.facingYaw));
  }

  /** Reset character cleanly to upright standing pose at optional position. */
  reset(pos = v3(0, 0.96, 0), yaw = 0): void {
    this.rootPos = { ...pos };
    this.rootVel = v3();
    this.facingYaw = yaw;
    this.facingYawVel = 0;
    this.rootPitch = 0;
    this.rootPitchVel = 0;
    this.rootRoll = 0;
    this.rootRollVel = 0;
    this.state = "BALANCED";
    this.stateTime = 0;
    this.crouchAmount = 0;
    this.landingImpact = 0;
    this.stumbleSteps = 0;
    this.stumbleEnergy = 0;
    this.braceHit = null;
    this.braceSide = null;
    this.lastImpulse = null;
    this.activeSwingFoot = null;

    for (const b of BONE_DEFS) {
      this.jointPos[b.id] = euler();
      this.jointVel[b.id] = euler();
      this.targetPose[b.id] = euler();
      this.extTorque[b.id] = euler();
    }

    const ground = this.env.sampleGround(pos.x, pos.z, pos.y, 0.5);
    this.rootPos.y = ground.y + 0.96;
    const fwd = this.getForwardDir();
    const right = this.getRightDir();
    const lf = v3Add(v3(pos.x, ground.y, pos.z), v3Add(v3Scale(right, -0.11), v3Scale(fwd, 0.02)));
    const rf = v3Add(v3(pos.x, ground.y, pos.z), v3Add(v3Scale(right, 0.11), v3Scale(fwd, -0.02)));
    this.leftFoot = { worldPos: lf, startPos: { ...lf }, targetPos: { ...lf }, swingT: 1, grounded: true, surfaceNormal: ground.normal };
    this.rightFoot = { worldPos: rf, startPos: { ...rf }, targetPos: { ...rf }, swingT: 1, grounded: true, surfaceNormal: ground.normal };

    this.worldTransforms = computeWorldTransforms(this.rootPos, this.getRootQuat(), this.jointPos);
    this.com = computeCenterOfMass(this.worldTransforms);
    this.prevCom = { ...this.com };
  }

  /**
   * Inject a real physical impulse (N·s) onto any anatomical bone at a world point.
   * Propagates linear momentum, rotational torque, local joint shockwaves, and
   * automatically triggers context-sensitive Euphoria stumble / wall-brace / active-ragdoll responses!
   */
  applyImpulse(boneId: BoneId, impulseVec: Vec3, worldPoint?: Vec3): void {
    if (this.state === "IN_VEHICLE") {
      // Exit vehicle on heavy hit
      if (v3Len(impulseVec) > 220) {
        this.state = "RAGDOLL";
        this.stateTime = 0;
      } else {
        return;
      }
    }

    const boneTf = this.worldTransforms[boneId] ?? this.worldTransforms.chest;
    const hitPt = worldPoint ?? boneTf.comPos;
    const mag = v3Len(impulseVec);
    if (mag < 1e-3) return;

    // Linear momentum transfer scaled by character mass
    const invMass = 1 / Math.max(40, this.config.massKg);
    const deltaV = v3Scale(impulseVec, invMass);
    this.rootVel.x += deltaV.x;
    this.rootVel.y += deltaV.y * 0.65;
    this.rootVel.z += deltaV.z;

    // Lever arm torque around pelvis -> induces realistic pitch/roll/yaw tumble!
    const lever = v3Sub(hitPt, this.rootPos);
    const localFwd = this.getForwardDir();
    const localRight = this.getRightDir();
    const impFwd = v3Dot(impulseVec, localFwd);
    const impRight = v3Dot(impulseVec, localRight);

    // High hit pitches torso in direction of push; low leg-sweep pitches opposite (legs kicked out!)
    const leverY = lever.y;
    this.rootPitchVel += (impFwd * leverY * 0.045) * (78.4 * invMass);
    this.rootRollVel += (-impRight * leverY * 0.045) * (78.4 * invMass);

    // Asymmetric left/right offset spins yaw
    const leverRight = v3Dot(lever, localRight);
    this.facingYawVel += (-impFwd * leverRight * 0.09) * (78.4 * invMass);

    // Inject localized anatomical shockwave into struck bone & spine chain
    const shock = clamp(mag / 260, 0.25, 2.2);
    const dirFwdSign = impFwd >= 0 ? 1 : -1;
    const dirSideSign = impRight >= 0 ? 1 : -1;

    this.jointVel.spine_lumbar.x += dirFwdSign * shock * 4.5;
    this.jointVel.spine_thoracic.x += dirFwdSign * shock * 5.8;
    this.jointVel.chest.z += -dirSideSign * shock * 4.2;
    this.jointVel.neck.x += -dirFwdSign * shock * 6.5; // realistic head whiplash lag!
    this.jointVel.head.x += -dirFwdSign * shock * 5.0;

    if (boneId.includes("_l")) {
      this.jointVel.upper_arm_l.x += dirFwdSign * shock * 6.0;
      this.jointVel.upper_arm_l.z += shock * 5.0;
    } else if (boneId.includes("_r")) {
      this.jointVel.upper_arm_r.x += dirFwdSign * shock * 6.0;
      this.jointVel.upper_arm_r.z -= shock * 5.0;
    } else if (boneId.includes("thigh") || boneId.includes("shin")) {
      // Leg sweep! Kick legs out and trigger immediate fall/stumble
      this.jointVel.thigh_l.x -= shock * 7.5;
      this.jointVel.thigh_r.x -= shock * 7.5;
      this.rootVel.y += 1.4 * shock;
      this.rootPitchVel -= shock * 5.2;
    }

    this.lastImpulse = {
      boneId,
      point: { ...hitPt },
      impulse: { ...impulseVec },
      age: 0,
    };

    // State transition based on physical disturbance severity & muscle tone
    const effectiveImpact = (mag * invMass) / Math.max(0.45, this.config.muscleTone);
    this.stumbleEnergy = Math.max(this.stumbleEnergy, effectiveImpact);

    if (effectiveImpact > 4.6 || (boneId.includes("shin") && effectiveImpact > 2.6)) {
      this.state = "RAGDOLL";
      this.stateTime = 0;
      this.leftFoot.grounded = false;
      this.rightFoot.grounded = false;
    } else if (effectiveImpact > 1.35 && this.state !== "RAGDOLL") {
      this.state = "STUMBLING";
      this.stateTime = 0;
      this.stumbleSteps = 0;
    }
  }

  /** Step the simulation forward by real frame dt (seconds). */
  update(frameDt: number, input: ControlInput): void {
    const clampedDt = Math.min(frameDt, 0.05) * clamp(this.config.timeScale, 0.1, 1.5);
    this.accumulator += clampedDt;

    // Consume edge-triggered inputs on first substep only
    let pendingInput = { ...input };
    let steps = 0;
    while (this.accumulator >= this.fixedDt && steps < 6) {
      this.fixedStep(this.fixedDt, pendingInput);
      pendingInput.jumpPressed = false;
      pendingInput.actionPressed = false;
      pendingInput.strikePressed = false;
      this.accumulator -= this.fixedDt;
      steps++;
    }
  }

  private fixedStep(dt: number, input: ControlInput): void {
    this.simTime += dt;
    this.stateTime += dt;
    this.breathPhase += dt * (1.55 + v3Len(this.rootVel) * 0.25);
    this.landingImpact = Math.max(0, this.landingImpact - dt * 2.8);
    this.pendulumCooldown = Math.max(0, this.pendulumCooldown - dt);
    if (this.lastImpulse) {
      this.lastImpulse.age += dt;
      if (this.lastImpulse.age > 0.75) this.lastImpulse = null;
    }

    // 1. Step environment dynamics (crates + pendulum)
    this.env.step(dt, this.config.gravity);

    // Check pendulum collision against character chest/pelvis
    if (this.env.pendulum.active && this.pendulumCooldown <= 0 && this.state !== "IN_VEHICLE") {
      const chestPos = this.worldTransforms.chest.comPos;
      const dist = v3Dist(chestPos, this.env.pendulum.bobPos);
      if (dist < this.env.pendulum.radius + 0.24) {
        const hitDir = v3Norm(v3Sub(chestPos, this.env.pendulum.bobPos));
        const bobSpeed = v3Len(this.env.pendulum.bobVel);
        const impMag = Math.max(240, bobSpeed * 85);
        this.applyImpulse("chest", v3Scale(hitDir, impMag), chestPos);
        // Reaction slows pendulum slightly
        this.env.pendulum.angVel *= 0.55;
        this.pendulumCooldown = 0.55;
      }
    }

    // 2. Refresh context action candidate
    const groundAtRoot = this.env.sampleGround(this.rootPos.x, this.rootPos.z, this.rootPos.y - 0.35, 0.5);
    this.contextAction = this.env.detectContextAction(
      v3(this.rootPos.x, groundAtRoot.y, this.rootPos.z),
      this.getForwardDir(),
      this.state === "IN_VEHICLE",
    );

    // 3. Handle triggered actions
    if (input.actionPressed) {
      this.triggerContextAction();
    } else if (input.strikePressed && (this.state === "BALANCED" || this.state === "COVER")) {
      this.startStrike();
    }

    // 4. Clear target pose & external torques before behavioral synthesis
    for (const b of BONE_DEFS) {
      this.targetPose[b.id] = euler();
      this.extTorque[b.id] = euler();
    }

    // 5. Run state-specific physics + behavioral target synthesis
    switch (this.state) {
      case "BALANCED":
        this.stepBalanced(dt, input, groundAtRoot.y);
        break;
      case "AIRBORNE":
        this.stepAirborne(dt, input);
        break;
      case "STUMBLING":
        this.stepStumbling(dt, input);
        break;
      case "RAGDOLL":
        this.stepRagdoll(dt);
        break;
      case "GETTING_UP":
        this.stepGettingUp(dt);
        break;
      case "VAULTING":
        this.stepVaulting(dt);
        break;
      case "CLIMBING":
        this.stepClimbing(dt);
        break;
      case "COVER":
        this.stepCover(dt, input);
        break;
      case "IN_VEHICLE":
        this.stepInVehicle(dt, input);
        break;
      case "STRIKING":
        this.stepStriking(dt, input, groundAtRoot.y);
        break;
    }

    // 6. Step PD Torque Servos on all 22 anatomical joints
    const compliance = this.getStateCompliance();
    const tone = clamp(this.config.muscleTone, 0.25, 1.5) * compliance;
    for (const b of BONE_DEFS) {
      if (b.id === "pelvis") continue;
      const pos = this.jointPos[b.id];
      const vel = this.jointVel[b.id];
      const tgt = this.targetPose[b.id];
      const ext = this.extTorque[b.id];
      const kp = b.kp * tone;
      const kd = b.kd * Math.sqrt(Math.max(0.2, tone));

      const [nx, nvx] = stepJointPD(pos.x, vel.x, tgt.x, kp, kd, b.limits.minX, b.limits.maxX, ext.x, dt);
      const [ny, nvy] = stepJointPD(pos.y, vel.y, tgt.y, kp, kd, b.limits.minY, b.limits.maxY, ext.y, dt);
      const [nz, nvz] = stepJointPD(pos.z, vel.z, tgt.z, kp, kd, b.limits.minZ, b.limits.maxZ, ext.z, dt);
      pos.x = nx;
      pos.y = ny;
      pos.z = nz;
      vel.x = nvx;
      vel.y = nvy;
      vel.z = nvz;
    }

    // 7. Forward Kinematics -> World Bone Transforms & Whole-Body Biomechanics Telemetry
    this.worldTransforms = computeWorldTransforms(this.rootPos, this.getRootQuat(), this.jointPos);
    const newCom = computeCenterOfMass(this.worldTransforms);
    this.comVel = v3Scale(v3Sub(newCom, this.prevCom), 1 / dt);
    this.prevCom = { ...newCom };
    this.com = newCom;
    this.xcom = computeCapturePoint(this.com, this.comVel, groundAtRoot.y, this.config.gravity);

    const stab = computeStabilityMargin(
      this.xcom,
      this.leftFoot.worldPos,
      this.rightFoot.worldPos,
      this.leftFoot.grounded,
      this.rightFoot.grounded,
    );
    this.stabilityMargin = stab.margin;
    this.supportCenter = stab.supportCenter;

    // Ground reaction force estimate (N)
    const groundedCount = (this.leftFoot.grounded ? 1 : 0) + (this.rightFoot.grounded ? 1 : 0);
    const targetGRF =
      groundedCount > 0
        ? this.config.massKg * this.config.gravity * (1 + this.landingImpact * 1.8)
        : 0;
    this.groundReactionForce = expDamp(this.groundReactionForce, targetGRF, 14, dt);

    // 8. Update Physiological Muscle Recruitment
    const horizSpeed = Math.hypot(this.rootVel.x, this.rootVel.z);
    const coreTorque = clamp(
      Math.abs(this.rootPitch) * 1.4 + Math.abs(this.rootRoll) * 1.4 + Math.abs(this.facingYawVel) * 0.35,
      0,
      1,
    );
    const balanceEffort =
      this.state === "STUMBLING" ? 0.92 : this.state === "RAGDOLL" ? 0.65 : clamp(-this.stabilityMargin * 3.5, 0, 1);

    this.peakMuscleLoad = updateMuscles(
      this.muscles,
      {
        speed: horizSpeed,
        crouchAmount: this.crouchAmount,
        breathPhase: this.breathPhase,
        landingImpact: this.landingImpact,
        leftKneeFlex: clamp(this.jointPos.shin_l.x / 1.8, 0, 1),
        rightKneeFlex: clamp(this.jointPos.shin_r.x / 1.8, 0, 1),
        leftFootGrounded: this.leftFoot.grounded,
        rightFootGrounded: this.rightFoot.grounded,
        leftElbowFlex: clamp(-this.jointPos.forearm_l.x / 2.0, 0, 1),
        rightElbowFlex: clamp(-this.jointPos.forearm_r.x / 2.0, 0, 1),
        leftArmEffort: this.braceSide === "left" || this.state === "CLIMBING" || this.state === "VAULTING" ? 0.9 : clamp(horizSpeed * 0.14, 0, 0.5),
        rightArmEffort: this.braceSide === "right" || this.state === "CLIMBING" || this.state === "STRIKING" ? 0.95 : clamp(horizSpeed * 0.14, 0, 0.5),
        coreTorque,
        balanceEffort,
        strikeEffort: this.state === "STRIKING" ? 0.95 : 0,
      },
      dt,
    );

    // 9. Update Secondary Verlet Physics (Hair & Straps)
    this.stepSecondaryChains(dt);
  }

  private getStateCompliance(): number {
    switch (this.state) {
      case "RAGDOLL":
        return 0.28; // Active protective ragdoll, never dead noodle
      case "STUMBLING":
        return 0.78;
      case "GETTING_UP":
        return 0.85;
      default:
        return 1.0;
    }
  }

  private triggerContextAction(): void {
    const act = this.contextAction;
    if (act.kind === "vehicle_exit") {
      this.state = "BALANCED";
      this.stateTime = 0;
      this.rootPos = v3(this.env.vehicle.entryPointWorld.x, 0.96, this.env.vehicle.entryPointWorld.z);
      this.rootVel = v3();
      this.rootPitch = 0;
      this.rootRoll = 0;
      this.facingYaw = this.env.vehicle.yaw + Math.PI * 0.5;
      this.snapFeetUnderPelvis();
      return;
    }

    if (this.state !== "BALANCED" && this.state !== "COVER") return;

    if (act.kind === "vehicle_enter") {
      this.state = "IN_VEHICLE";
      this.stateTime = 0;
      this.rootVel = v3();
      this.facingYaw = this.env.vehicle.yaw;
      this.rootPitch = -0.14;
      this.rootRoll = 0;
      return;
    }

    if (act.kind === "vault") {
      this.state = "VAULTING";
      this.stateTime = 0;
      this.actionDuration = 0.62;
      this.actionStartPos = { ...this.rootPos };
      const acrossDir = v3Scale(act.targetNormal, -1);
      this.actionYaw = Math.atan2(acrossDir.x, acrossDir.z);
      this.actionMidPos = v3(act.targetPos.x, act.height + 0.55, act.targetPos.z);
      this.actionEndPos = v3(
        act.targetPos.x + acrossDir.x * 0.95,
        0.96,
        act.targetPos.z + acrossDir.z * 0.95,
      );
      this.leftFoot.grounded = false;
      this.rightFoot.grounded = false;
      return;
    }

    if (act.kind === "climb") {
      this.state = "CLIMBING";
      this.stateTime = 0;
      this.actionDuration = 0.92;
      this.actionStartPos = { ...this.rootPos };
      const intoDir = v3Scale(act.targetNormal, -1);
      this.actionYaw = Math.atan2(intoDir.x, intoDir.z);
      this.actionMidPos = v3(
        act.targetPos.x - intoDir.x * 0.25,
        act.height + 0.15,
        act.targetPos.z - intoDir.z * 0.25,
      );
      this.actionEndPos = v3(
        act.targetPos.x + intoDir.x * 0.58,
        act.height + 0.96,
        act.targetPos.z + intoDir.z * 0.58,
      );
      this.leftFoot.grounded = false;
      this.rightFoot.grounded = false;
      return;
    }

    if (act.kind === "cover") {
      if (this.state === "COVER") {
        this.state = "BALANCED";
        this.stateTime = 0;
      } else {
        this.state = "COVER";
        this.stateTime = 0;
        this.coverNormal = { ...act.targetNormal };
        this.actionYaw = Math.atan2(act.targetNormal.x, act.targetNormal.z);
      }
      return;
    }

    this.startStrike();
  }

  private startStrike(): void {
    this.state = "STRIKING";
    this.stateTime = 0;
    this.strikeCombo = (this.strikeCombo + 1) % 3;
    this.actionDuration = this.strikeCombo === 2 ? 0.56 : 0.42;
  }

  private snapFeetUnderPelvis(): void {
    const g = this.env.sampleGround(this.rootPos.x, this.rootPos.z, this.rootPos.y, 0.5);
    const right = this.getRightDir();
    const lf = v3Add(v3(this.rootPos.x, g.y, this.rootPos.z), v3Scale(right, -0.11));
    const rf = v3Add(v3(this.rootPos.x, g.y, this.rootPos.z), v3Scale(right, 0.11));
    this.leftFoot.worldPos = lf;
    this.leftFoot.targetPos = { ...lf };
    this.leftFoot.startPos = { ...lf };
    this.leftFoot.swingT = 1;
    this.leftFoot.grounded = true;
    this.rightFoot.worldPos = rf;
    this.rightFoot.targetPos = { ...rf };
    this.rightFoot.startPos = { ...rf };
    this.rightFoot.swingT = 1;
    this.rightFoot.grounded = true;
  }

  // ---------------------------------------------------------------------------
  // STATE 1: BALANCED (Living Idle + Grounded Locomotion + Terrain 2-Bone IK)
  // ---------------------------------------------------------------------------
  private stepBalanced(dt: number, input: ControlInput, groundY: number): void {
    this.braceHit = null;
    this.braceSide = null;
    this.stumbleEnergy = Math.max(0, this.stumbleEnergy - dt * 2.5);

    const inputMag = clamp(Math.hypot(input.moveX, input.moveZ), 0, 1);
    const targetCrouch = input.crouch ? 1 : 0;
    this.crouchAmount = expDamp(this.crouchAmount, targetCrouch, 10, dt);

    // Jump trigger
    if (input.jumpPressed) {
      this.jumpAnticipation = 0.08;
    }
    if (this.jumpAnticipation > 0) {
      this.jumpAnticipation -= dt;
      this.crouchAmount = Math.max(this.crouchAmount, 0.72);
      if (this.jumpAnticipation <= 0) {
        this.state = "AIRBORNE";
        this.stateTime = 0;
        this.rootVel.y = 4.65 * Math.sqrt(this.config.gravity / 9.81);
        this.leftFoot.grounded = false;
        this.rightFoot.grounded = false;
        return;
      }
    }

    // Desired horizontal speed: walk ~1.55 m/s, jog ~3.3 m/s, sprint ~5.4 m/s, crouch ~1.2 m/s
    const maxSpeed = input.crouch ? 1.35 : input.sprint ? 5.3 : 3.45;
    const desiredSpeed = inputMag > 0.06 ? maxSpeed * smoothstep(0.06, 1.0, inputMag) : 0;
    const desiredVx = inputMag > 0.06 ? (input.moveX / inputMag) * desiredSpeed : 0;
    const desiredVz = inputMag > 0.06 ? (input.moveZ / inputMag) * desiredSpeed : 0;

    // Momentum & inertia (heavier mass accelerates/brakes slightly more gradually)
    const massFactor = TOTAL_REFERENCE_MASS / Math.max(50, this.config.massKg);
    const accelRate = (desiredSpeed > 0.1 ? 8.5 : 10.5) * massFactor;
    this.rootVel.x = expDamp(this.rootVel.x, desiredVx, accelRate, dt);
    this.rootVel.z = expDamp(this.rootVel.z, desiredVz, accelRate, dt);

    // Integrate root XZ & resolve obstacle collisions
    this.rootPos.x += this.rootVel.x * dt;
    this.rootPos.z += this.rootVel.z * dt;
    const col = this.env.resolveSphereCollision(this.rootPos, this.rootVel, 0.28, true);
    if (col.hit && col.normal.y < 0.5) {
      // Slide cleanly along walls/barriers
      const vn = v3Dot(this.rootVel, col.normal);
      if (vn < 0) {
        this.rootVel.x -= col.normal.x * vn;
        this.rootVel.z -= col.normal.z * vn;
      }
    }

    // Re-sample ground after XZ move (handles stairs & ramps!)
    const gNow = this.env.sampleGround(this.rootPos.x, this.rootPos.z, this.rootPos.y - 0.3, 0.45);
    const speed = Math.hypot(this.rootVel.x, this.rootVel.z);

    // Detect stepping off a ledge -> transition to AIRBORNE!
    if (this.rootPos.y - (gNow.y + 0.96) > 0.45) {
      this.state = "AIRBORNE";
      this.stateTime = 0;
      this.leftFoot.grounded = false;
      this.rightFoot.grounded = false;
      return;
    }

    // Smooth yaw orientation toward movement direction
    const prevYaw = this.facingYaw;
    if (inputMag > 0.1) {
      const targetYaw = Math.atan2(input.moveX, input.moveZ);
      this.facingYaw = expDampAngle(this.facingYaw, targetYaw, 8.5 + speed * 0.8, dt);
    }
    this.facingYawVel = expDamp(this.facingYawVel, wrapAngle(this.facingYaw - prevYaw) / dt, 12, dt);

    // Local acceleration for forward lean, braking lean & centripetal turn banking!
    const rawAccX = (this.rootVel.x - this.prevHorizVel.x) / dt;
    const rawAccZ = (this.rootVel.z - this.prevHorizVel.z) / dt;
    this.prevHorizVel.x = this.rootVel.x;
    this.prevHorizVel.z = this.rootVel.z;

    const fwd = this.getForwardDir();
    const right = this.getRightDir();
    const accFwd = clamp(rawAccX * fwd.x + rawAccZ * fwd.z, -12, 12);
    const accRight = clamp(rawAccX * right.x + rawAccZ * right.z, -12, 12);
    this.smoothAccelLocal.z = expDamp(this.smoothAccelLocal.z, accFwd, 8, dt);
    this.smoothAccelLocal.x = expDamp(this.smoothAccelLocal.x, accRight, 8, dt);

    // Living Idle: periodic subtle weight shifts between left & right legs
    if (speed < 0.25) {
      this.idleShiftTimer -= dt;
      if (this.idleShiftTimer <= 0) {
        this.idleShiftTimer = 3.8 + Math.abs(Math.sin(this.simTime * 1.7)) * 3.0;
        this.idleWeightTarget = this.idleWeightTarget > 0 ? -0.42 : 0.42;
      }
    } else {
      this.idleWeightTarget = 0;
    }
    this.idleWeightBias = expDamp(this.idleWeightBias, this.idleWeightTarget, 2.2, dt);

    // Update grounded Foot Stepping & 2-Bone Leg IK
    this.updateLocomotionFeet(dt, speed, gNow.y);

    // Pelvis height adapts dynamically to lowest foot, crouch, stride bob & landing compression
    const footMinY = Math.min(this.leftFoot.worldPos.y, this.rightFoot.worldPos.y);
    const footMaxY = Math.max(this.leftFoot.worldPos.y, this.rightFoot.worldPos.y);
    const stepSplit = clamp(footMaxY - footMinY, 0, 0.35);
    const gaitBob = speed > 0.2 ? Math.abs(Math.sin(this.gaitPhase * 2)) * clamp(speed * 0.014, 0, 0.055) : 0;
    const breathBob = Math.sin(this.breathPhase) * 0.005;
    const targetPelvisY =
      footMinY +
      0.945 -
      this.crouchAmount * 0.27 -
      this.landingImpact * 0.14 -
      stepSplit * 0.22 +
      gaitBob +
      breathBob;
    this.rootPos.y = expDamp(this.rootPos.y, Math.max(gNow.y + 0.55, targetPelvisY), 16, dt);
    this.rootVel.y = 0;

    // Root pitch (lean forward on acceleration/sprint, lean back on braking, crouch lean) & banking roll on turns
    const slopePitch = clamp(v3Dot(fwd, gNow.normal) * -0.45, -0.18, 0.18);
    const targetPitch =
      clamp(speed * 0.042 + this.smoothAccelLocal.z * 0.022, -0.18, 0.34) +
      this.crouchAmount * 0.22 +
      slopePitch;
    const centripetalBank = clamp(-this.facingYawVel * speed * 0.048 - this.smoothAccelLocal.x * 0.018, -0.26, 0.26);
    const idleSwayRoll = speed < 0.25 ? this.idleWeightBias * 0.045 + Math.sin(this.simTime * 0.9) * 0.01 : 0;

    this.rootPitch = expDamp(this.rootPitch, targetPitch, 10, dt);
    this.rootRoll = expDamp(this.rootRoll, centripetalBank + idleSwayRoll, 10, dt);
    this.rootPitchVel = 0;
    this.rootRollVel = 0;

    // Synthesize Upper Body (Breathing, Spine Counter-Twist, Arm Swing, Head Gaze)
    this.synthesizeUpperBody(speed, input.lookTarget ?? null);

    // Solve 2-Bone Leg IK to planted/swinging foot targets
    this.applyLegIK();

    // Keep unused groundY param meaningful for stairs/slope telemetry
    void groundY;
  }

  private updateLocomotionFeet(dt: number, speed: number, groundY: number): void {
    const fwd = this.getForwardDir();
    const right = this.getRightDir();
    const stanceHalfWidth = 0.115 + this.crouchAmount * 0.035;

    if (speed > 0.18) {
      const cadence = 1.85 + speed * 0.42;
      this.gaitPhase += dt * cadence * Math.PI;
    }

    const idealL = v3Add(v3(this.rootPos.x, groundY, this.rootPos.z), v3Scale(right, -stanceHalfWidth));
    const idealR = v3Add(v3(this.rootPos.x, groundY, this.rootPos.z), v3Scale(right, stanceHalfWidth));

    // Predict next foothold ahead of velocity
    const strideLead = clamp(speed * 0.18, 0, 0.48);
    const velDir = speed > 0.1 ? v3(this.rootVel.x / speed, 0, this.rootVel.z / speed) : fwd;
    const leadVec = v3Scale(velDir, strideLead);

    const errL = v3DistXZ(this.leftFoot.worldPos, idealL);
    const errR = v3DistXZ(this.rightFoot.worldPos, idealR);
    const triggerDist = 0.19 + clamp(speed * 0.055, 0, 0.22);

    // Initiate swing for whichever foot lags furthest behind
    if (this.activeSwingFoot === null) {
      if (errL > triggerDist && errL >= errR) {
        this.activeSwingFoot = "left";
        this.leftFoot.startPos = { ...this.leftFoot.worldPos };
        const tgt = v3Add(idealL, leadVec);
        const g = this.env.sampleGround(tgt.x, tgt.z, this.rootPos.y - 0.3, 0.48);
        this.leftFoot.targetPos = v3(tgt.x, g.y, tgt.z);
        this.leftFoot.surfaceNormal = g.normal;
        this.leftFoot.swingT = 0;
        this.leftFoot.grounded = false;
      } else if (errR > triggerDist) {
        this.activeSwingFoot = "right";
        this.rightFoot.startPos = { ...this.rightFoot.worldPos };
        const tgt = v3Add(idealR, leadVec);
        const g = this.env.sampleGround(tgt.x, tgt.z, this.rootPos.y - 0.3, 0.48);
        this.rightFoot.targetPos = v3(tgt.x, g.y, tgt.z);
        this.rightFoot.surfaceNormal = g.normal;
        this.rightFoot.swingT = 0;
        this.rightFoot.grounded = false;
      }
    }

    const stepDuration = clamp(0.34 - speed * 0.032, 0.17, 0.34);
    const stepArcHeight = 0.09 + clamp(speed * 0.025, 0, 0.11);

    const advanceFoot = (foot: FootStepState, ideal: Vec3, side: "left" | "right") => {
      if (this.activeSwingFoot === side) {
        // Dynamically track moving target during swing
        const dynTgt = v3Add(ideal, leadVec);
        const g = this.env.sampleGround(dynTgt.x, dynTgt.z, this.rootPos.y - 0.25, 0.5);
        foot.targetPos.x = dynTgt.x;
        foot.targetPos.z = dynTgt.z;
        foot.targetPos.y = g.y;
        foot.surfaceNormal = g.normal;

        foot.swingT = Math.min(1, foot.swingT + dt / stepDuration);
        const s = smoothstep(0, 1, foot.swingT);
        const lift = Math.sin(foot.swingT * Math.PI) * (stepArcHeight + Math.max(0, foot.targetPos.y - foot.startPos.y) * 0.65);
        foot.worldPos.x = lerp(foot.startPos.x, foot.targetPos.x, s);
        foot.worldPos.z = lerp(foot.startPos.z, foot.targetPos.z, s);
        foot.worldPos.y = lerp(foot.startPos.y, foot.targetPos.y, s) + lift;
        foot.grounded = false;

        if (foot.swingT >= 1) {
          foot.grounded = true;
          this.activeSwingFoot = null;
        }
      } else {
        // Stance foot: stay firmly locked to ground surface (zero skating!)
        const g = this.env.sampleGround(foot.worldPos.x, foot.worldPos.z, foot.worldPos.y + 0.15, 0.25);
        foot.worldPos.y = expDamp(foot.worldPos.y, g.y, 24, dt);
        foot.surfaceNormal = g.normal;
        foot.grounded = true;
      }
    };

    advanceFoot(this.leftFoot, idealL, "left");
    advanceFoot(this.rightFoot, idealR, "right");
  }

  private synthesizeUpperBody(speed: number, lookTarget: Vec3 | null): void {
    const breath = Math.sin(this.breathPhase);
    const normSpeed = clamp(speed / 4.8, 0, 1);

    // Pelvis/spine counter-rotation & subtle breathing articulation
    const walkSwing = speed > 0.2 ? Math.sin(this.gaitPhase) * (0.14 + normSpeed * 0.22) : 0;
    const idleSway = speed < 0.25 ? this.idleWeightBias : 0;

    this.targetPose.spine_lumbar = euler(
      0.04 + this.crouchAmount * 0.18 + breath * 0.012,
      -walkSwing * 0.28,
      -idleSway * 0.07,
    );
    this.targetPose.spine_thoracic = euler(
      0.03 + this.crouchAmount * 0.14 - breath * 0.022,
      -walkSwing * 0.45,
      -idleSway * 0.05,
    );
    this.targetPose.chest = euler(
      -0.02 - breath * 0.028,
      -walkSwing * 0.35,
      idleSway * 0.04,
    );

    // Head stabilization + gaze tracking toward camera or look target
    let headYaw = walkSwing * 0.25 + Math.sin(this.simTime * 0.42) * 0.07;
    let headPitch = -this.rootPitch * 0.55 - this.crouchAmount * 0.22;
    if (lookTarget) {
      const toLook = v3Sub(lookTarget, this.worldTransforms.head.pos);
      const desiredYaw = Math.atan2(toLook.x, toLook.z);
      const relYaw = clamp(wrapAngle(desiredYaw - this.facingYaw), -0.85, 0.85);
      const horiz = Math.max(0.4, Math.hypot(toLook.x, toLook.z));
      const relPitch = clamp(-Math.atan2(toLook.y, horiz), -0.45, 0.45);
      headYaw = relYaw * 0.65;
      headPitch = relPitch * 0.65;
    }

    this.targetPose.neck = euler(headPitch * 0.45, headYaw * 0.45, 0);
    this.targetPose.head = euler(headPitch * 0.55, headYaw * 0.55, 0);

    // Clavicles rise subtly with inhalation & sprint drive
    const clavLift = 0.03 + Math.max(0, breath) * 0.035 + normSpeed * 0.04;
    this.targetPose.clavicle_l = euler(0, -walkSwing * 0.15, clavLift);
    this.targetPose.clavicle_r = euler(0, -walkSwing * 0.15, -clavLift);

    // Natural arm swing (counter-phase to legs, elbow flexes more as speed increases)
    const armAmp = 0.16 + normSpeed * 0.72;
    const armPhase = speed > 0.2 ? Math.sin(this.gaitPhase) : Math.sin(this.simTime * 0.8) * 0.04;
    const baseElbow = -0.18 - normSpeed * 0.85 - this.crouchAmount * 0.35;

    this.targetPose.upper_arm_l = euler(
      -armPhase * armAmp + this.crouchAmount * 0.18,
      0.06,
      0.11 + normSpeed * 0.06,
    );
    this.targetPose.forearm_l = euler(
      clamp(baseElbow - Math.max(0, armPhase) * normSpeed * 0.35, -2.1, -0.08),
      0.12,
      0,
    );
    this.targetPose.hand_l = euler(0.05, 0, -0.05);

    this.targetPose.upper_arm_r = euler(
      armPhase * armAmp + this.crouchAmount * 0.18,
      -0.06,
      -(0.11 + normSpeed * 0.06),
    );
    this.targetPose.forearm_r = euler(
      clamp(baseElbow - Math.max(0, -armPhase) * normSpeed * 0.35, -2.1, -0.08),
      -0.12,
      0,
    );
    this.targetPose.hand_r = euler(0.05, 0, 0.05);
  }

  private applyLegIK(): void {
    const rootQ = this.getRootQuat();
    const fwd = this.getForwardDir();
    const right = this.getRightDir();

    const solveLeg = (side: "l" | "r", foot: FootStepState) => {
      const thighId: BoneId = side === "l" ? "thigh_l" : "thigh_r";
      const shinId: BoneId = side === "l" ? "shin_l" : "shin_r";
      const footId: BoneId = side === "l" ? "foot_l" : "foot_r";
      const toeId: BoneId = side === "l" ? "toe_l" : "toe_r";

      const hipOffset = v3(side === "l" ? 0.098 : -0.098, -0.045, 0);
      const hipWorld = v3Add(this.rootPos, qRotateVec(rootQ, hipOffset));
      // Ankle sits 0.06m above foot sole
      const ankleTarget = v3(foot.worldPos.x, foot.worldPos.y + 0.06, foot.worldPos.z);
      // Knee pole points forward + slightly outward for anatomical alignment
      const pole = v3Norm(v3Add(fwd, v3Scale(right, side === "l" ? -0.18 : 0.18)));

      const ik = solveTwoBoneIK(hipWorld, rootQ, ankleTarget, pole, 0.435, 0.42, false);
      this.targetPose[thighId] = ik.upperLocal;
      this.targetPose[shinId] = euler(ik.lowerFlex, 0, 0);

      // Keep foot sole parallel to terrain normal when grounded, or natural heel-strike/toe-off in swing
      const slopePitch = clamp(v3Dot(fwd, foot.surfaceNormal) * 0.85, -0.45, 0.45);
      const swingAnkle = foot.grounded
        ? -(ik.upperLocal.x + ik.lowerFlex) - this.rootPitch + slopePitch
        : -(ik.upperLocal.x + ik.lowerFlex) * 0.65 + (foot.swingT < 0.5 ? 0.22 : -0.18);
      this.targetPose[footId] = euler(clamp(swingAnkle, -0.7, 0.75), 0, -ik.upperLocal.z * 0.45);
      this.targetPose[toeId] = euler(foot.grounded ? 0 : foot.swingT < 0.3 ? -0.35 : 0.1, 0, 0);
    };

    solveLeg("l", this.leftFoot);
    solveLeg("r", this.rightFoot);
  }

  // ---------------------------------------------------------------------------
  // STATE 2: AIRBORNE (Jump Arc, Mid-Air Balance & Impact-Scaled Landing)
  // ---------------------------------------------------------------------------
  private stepAirborne(dt: number, input: ControlInput): void {
    // Subtle air control
    this.rootVel.x += input.moveX * 1.8 * dt;
    this.rootVel.z += input.moveZ * 1.8 * dt;
    this.rootVel.y -= this.config.gravity * dt;

    this.rootPos.x += this.rootVel.x * dt;
    this.rootPos.y += this.rootVel.y * dt;
    this.rootPos.z += this.rootVel.z * dt;
    this.env.resolveSphereCollision(this.rootPos, this.rootVel, 0.28, false);

    const g = this.env.sampleGround(this.rootPos.x, this.rootPos.z, this.rootPos.y, 0.25);
    const heightAbove = this.rootPos.y - g.y;

    // Mid-air athletic tuck & reaching arms
    const rising = this.rootVel.y > 0;
    this.targetPose.spine_lumbar = euler(rising ? 0.08 : 0.22, 0, 0);
    this.targetPose.spine_thoracic = euler(rising ? 0.05 : 0.18, 0, 0);
    this.targetPose.upper_arm_l = euler(rising ? -0.9 : -0.45, 0, 0.55);
    this.targetPose.forearm_l = euler(-0.75, 0, 0);
    this.targetPose.upper_arm_r = euler(rising ? -0.9 : -0.45, 0, -0.55);
    this.targetPose.forearm_r = euler(-0.75, 0, 0);

    this.targetPose.thigh_l = euler(rising ? -0.55 : -0.35, 0, 0.08);
    this.targetPose.shin_l = euler(rising ? 1.05 : 0.55, 0, 0);
    this.targetPose.foot_l = euler(0.25, 0, 0);
    this.targetPose.thigh_r = euler(rising ? -0.35 : -0.25, 0, -0.08);
    this.targetPose.shin_r = euler(rising ? 0.85 : 0.45, 0, 0);
    this.targetPose.foot_r = euler(0.25, 0, 0);

    // Landing contact!
    if (heightAbove <= 0.92 && this.rootVel.y <= 0) {
      const impactSpeed = -this.rootVel.y;
      this.rootPos.y = g.y + 0.92;
      this.rootVel.y = 0;
      this.landingImpact = clamp(impactSpeed / 6.5, 0.25, 1.0);
      this.snapFeetUnderPelvis();

      if (impactSpeed > 7.8) {
        // Hard drop -> active ragdoll roll/stumble!
        this.state = "STUMBLING";
        this.stateTime = 0;
        this.stumbleEnergy = 3.2;
        this.rootPitchVel += 2.2;
      } else {
        this.state = "BALANCED";
        this.stateTime = 0;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // STATE 3: STUMBLING (Euphoria Capture-Point Stepping, Windmilling & Wall Brace!)
  // ---------------------------------------------------------------------------
  private stepStumbling(dt: number, input: ControlInput): void {
    // Allow subtle user steering during recovery
    this.rootVel.x += input.moveX * 1.4 * dt;
    this.rootVel.z += input.moveZ * 1.4 * dt;

    // Friction damping from protective steps
    const drag = Math.exp(-2.1 * dt);
    this.rootVel.x *= drag;
    this.rootVel.z *= drag;
    this.rootVel.y -= this.config.gravity * dt;

    this.rootPos.x += this.rootVel.x * dt;
    this.rootPos.y += this.rootVel.y * dt;
    this.rootPos.z += this.rootVel.z * dt;

    const col = this.env.resolveSphereCollision(this.rootPos, this.rootVel, 0.3, false);
    const g = this.env.sampleGround(this.rootPos.x, this.rootPos.z, this.rootPos.y, 0.4);
    const minPelvisY = g.y + 0.78;
    if (this.rootPos.y < minPelvisY) {
      this.rootPos.y = minPelvisY;
      if (this.rootVel.y < 0) this.rootVel.y = 0;
    }

    // Damped torso tilt oscillation (recovers toward upright unless knocked too far)
    const tiltKp = 22 * this.config.muscleTone;
    const tiltKd = 6.2;
    this.rootPitchVel += (-tiltKp * this.rootPitch - tiltKd * this.rootPitchVel) * dt;
    this.rootRollVel += (-tiltKp * this.rootRoll - tiltKd * this.rootRollVel) * dt;
    this.rootPitch += this.rootPitchVel * dt;
    this.rootRoll += this.rootRollVel * dt;
    this.facingYaw += this.facingYawVel * dt;
    this.facingYawVel *= Math.exp(-5.0 * dt);

    // If tilt exceeds recoverable angle (~54 deg) -> transition to active RAGDOLL!
    if (Math.hypot(this.rootPitch, this.rootRoll) > 0.95) {
      this.state = "RAGDOLL";
      this.stateTime = 0;
      this.leftFoot.grounded = false;
      this.rightFoot.grounded = false;
      return;
    }

    // EUPHORIA PROTECTIVE STEPPING: rapidly plant feet toward Capture Point (XCoM)!
    const velHoriz = v3(this.rootVel.x, 0, this.rootVel.z);
    const stumbleSpeed = v3Len(velHoriz);
    const right = this.getRightDir();

    const errL = v3DistXZ(this.leftFoot.worldPos, this.xcom);
    const errR = v3DistXZ(this.rightFoot.worldPos, this.xcom);

    if (this.activeSwingFoot === null && (this.stabilityMargin < 0.02 || stumbleSpeed > 0.65)) {
      const side: "left" | "right" = errL >= errR ? "left" : "right";
      const foot = side === "left" ? this.leftFoot : this.rightFoot;
      this.activeSwingFoot = side;
      foot.startPos = { ...foot.worldPos };
      const latBias = v3Scale(right, side === "left" ? -0.16 : 0.16);
      const catchTarget = v3Add(this.xcom, v3Add(v3Scale(velHoriz, 0.14), latBias));
      const cg = this.env.sampleGround(catchTarget.x, catchTarget.z, this.rootPos.y, 0.45);
      foot.targetPos = v3(catchTarget.x, cg.y, catchTarget.z);
      foot.swingT = 0;
      foot.grounded = false;
      this.stumbleSteps++;
    }

    const stepDur = 0.18;
    for (const side of ["left", "right"] as const) {
      const foot = side === "left" ? this.leftFoot : this.rightFoot;
      if (this.activeSwingFoot === side) {
        foot.swingT = Math.min(1, foot.swingT + dt / stepDur);
        const s = smoothstep(0, 1, foot.swingT);
        foot.worldPos.x = lerp(foot.startPos.x, foot.targetPos.x, s);
        foot.worldPos.z = lerp(foot.startPos.z, foot.targetPos.z, s);
        foot.worldPos.y = lerp(foot.startPos.y, foot.targetPos.y, s) + Math.sin(foot.swingT * Math.PI) * 0.14;
        if (foot.swingT >= 1) {
          foot.grounded = true;
          this.activeSwingFoot = null;
          // Each protective foot plant absorbs stumble momentum!
          this.rootVel.x *= 0.68;
          this.rootVel.z *= 0.68;
          this.landingImpact = Math.max(this.landingImpact, 0.55);
        }
      }
    }

    // EUPHORIA ENVIRONMENTAL HAND-BRACE: search for nearby wall, barrier, or crate!
    const chestPos = this.worldTransforms.chest.pos;
    const fallDir = stumbleSpeed > 0.2 ? v3Norm(velHoriz) : this.getForwardDir();
    this.braceHit = this.env.findNearestBraceSurface(chestPos, fallDir, 0.98);

    // Upper body reaction: spine counter-curl, head stabilization, arm windmilling
    const flail = Math.sin(this.simTime * 14.5);
    this.targetPose.spine_lumbar = euler(-this.rootPitch * 0.45 + 0.18, 0, -this.rootRoll * 0.45);
    this.targetPose.spine_thoracic = euler(-this.rootPitch * 0.4 + 0.12, flail * 0.18, -this.rootRoll * 0.4);
    this.targetPose.neck = euler(-this.rootPitch * 0.5, 0, -this.rootRoll * 0.5);
    this.targetPose.head = euler(-0.15, 0, 0);

    // Default windmilling arms
    this.targetPose.upper_arm_l = euler(-0.75 + flail * 0.55, 0.2, 0.85 + Math.abs(flail) * 0.35);
    this.targetPose.forearm_l = euler(-0.55, 0, 0);
    this.targetPose.upper_arm_r = euler(-0.75 - flail * 0.55, -0.2, -(0.85 + Math.abs(flail) * 0.35));
    this.targetPose.forearm_r = euler(-0.55, 0, 0);

    // Override nearer arm with live 2-Bone IK onto the brace surface!
    this.braceSide = null;
    if (this.braceHit) {
      const toHit = v3Sub(this.braceHit.point, chestPos);
      const isLeft = v3Dot(toHit, right) < 0;
      this.braceSide = isLeft ? "left" : "right";
      if (isLeft) {
        this.targetPose.clavicle_l = euler(0, 0.15, 0.22);
      } else {
        this.targetPose.clavicle_r = euler(0, -0.15, -0.22);
      }
      this.applyArmIK(isLeft ? "l" : "r", this.braceHit.point);

      // Physical brace reaction force slows the stumble against the wall/barrier!
      const braceDamp = Math.exp(-5.5 * dt);
      this.rootVel.x *= braceDamp;
      this.rootVel.z *= braceDamp;
      this.rootPitchVel *= braceDamp;
      this.rootRollVel *= braceDamp;
    }

    if (col.hit && col.normal.y < 0.4) {
      // Bounced/braced off wall
      this.rootVel.x *= 0.6;
      this.rootVel.z *= 0.6;
    }

    this.applyLegIK();

    // Recovery condition: low speed & upright torso
    if (
      stumbleSpeed < 0.35 &&
      Math.hypot(this.rootPitch, this.rootRoll) < 0.14 &&
      this.stateTime > 0.45
    ) {
      this.state = "BALANCED";
      this.stateTime = 0;
      this.braceHit = null;
      this.braceSide = null;
    }
  }

  // ---------------------------------------------------------------------------
  // STATE 4: RAGDOLL (Compliant Active Ragdoll, Head Protection & Ground Brace)
  // ---------------------------------------------------------------------------
  private stepRagdoll(dt: number): void {
    this.rootVel.y -= this.config.gravity * dt;
    this.rootPos.x += this.rootVel.x * dt;
    this.rootPos.y += this.rootVel.y * dt;
    this.rootPos.z += this.rootVel.z * dt;

    // Angular tumbling with air damping and gravity torque toward lying flat
    this.rootPitchVel *= Math.exp(-1.8 * dt);
    this.rootRollVel *= Math.exp(-1.8 * dt);
    this.facingYawVel *= Math.exp(-2.2 * dt);
    this.rootPitch += this.rootPitchVel * dt;
    this.rootRoll += this.rootRollVel * dt;
    this.facingYaw += this.facingYawVel * dt;

    const col = this.env.resolveSphereCollision(this.rootPos, this.rootVel, 0.22, false);
    const g = this.env.sampleGround(this.rootPos.x, this.rootPos.z, this.rootPos.y, 0.2);

    // Multi-point ground contact (pelvis, chest, head, knees) prevents clipping through floor!
    const pelvisFloor = g.y + 0.21;
    if (this.rootPos.y <= pelvisFloor + 0.02) {
      this.rootPos.y = pelvisFloor;
      if (this.rootVel.y < -1.2) {
        this.landingImpact = clamp(-this.rootVel.y / 6, 0.3, 1.0);
        this.rootVel.y *= -0.15;
      } else {
        this.rootVel.y = 0;
      }
      // Floor friction
      const fric = Math.exp(-8.5 * dt);
      this.rootVel.x *= fric;
      this.rootVel.z *= fric;
      this.facingYawVel *= fric;

      // Settle naturally onto back (pitch ~ -1.48) or front (pitch ~ +1.48)
      const targetFlatPitch = this.rootPitch >= 0 ? 1.48 : -1.48;
      this.rootPitch = expDamp(this.rootPitch, targetFlatPitch, 6.0, dt);
      this.rootRoll = expDamp(this.rootRoll, clamp(this.rootRoll, -0.4, 0.4), 5.5, dt);
      this.rootPitchVel *= Math.exp(-10 * dt);
      this.rootRollVel *= Math.exp(-10 * dt);
    } else if (col.hit) {
      const vn = v3Dot(this.rootVel, col.normal);
      if (vn < 0) {
        this.rootVel.x -= col.normal.x * vn * 1.15;
        this.rootVel.y -= col.normal.y * vn * 1.15;
        this.rootVel.z -= col.normal.z * vn * 1.15;
      }
    }

    // Active-Ragdoll Protective Reflexes:
    //  - Curl chin to chest to protect head
    //  - Reach arms toward ground or nearby wall to break fall
    //  - Natural knee bend (no rigid planks!)
    const falling = this.rootPos.y > g.y + 0.35;
    this.targetPose.spine_lumbar = euler(0.28, 0, 0);
    this.targetPose.spine_thoracic = euler(0.24, 0, 0);
    this.targetPose.neck = euler(0.38, 0, 0);
    this.targetPose.head = euler(0.28, 0, 0);

    if (falling) {
      // Mid-fall protective reach
      this.targetPose.upper_arm_l = euler(-1.1, 0.3, 0.65);
      this.targetPose.forearm_l = euler(-0.85, 0, 0);
      this.targetPose.upper_arm_r = euler(-1.1, -0.3, -0.65);
      this.targetPose.forearm_r = euler(-0.85, 0, 0);
      this.targetPose.thigh_l = euler(-0.55, 0.1, 0.18);
      this.targetPose.shin_l = euler(0.95, 0, 0);
      this.targetPose.thigh_r = euler(-0.35, -0.1, -0.18);
      this.targetPose.shin_r = euler(0.75, 0, 0);
    } else {
      // Grounded active-recovery curl
      this.targetPose.upper_arm_l = euler(-0.55, 0.25, 0.48);
      this.targetPose.forearm_l = euler(-1.15, 0, 0);
      this.targetPose.upper_arm_r = euler(-0.35, -0.25, -0.58);
      this.targetPose.forearm_r = euler(-0.95, 0, 0);
      this.targetPose.thigh_l = euler(-0.32, 0.12, 0.16);
      this.targetPose.shin_l = euler(0.62, 0, 0);
      this.targetPose.thigh_r = euler(-0.18, -0.1, -0.12);
      this.targetPose.shin_r = euler(0.38, 0, 0);
    }

    // Track actual foot positions for telemetry
    this.leftFoot.worldPos = { ...this.worldTransforms.foot_l.pos };
    this.rightFoot.worldPos = { ...this.worldTransforms.foot_r.pos };

    // Autonomous Get-Up once settled on ground
    const totalSpeed = v3Len(this.rootVel) + Math.abs(this.rootPitchVel) + Math.abs(this.rootRollVel);
    if (!falling && ((totalSpeed < 0.65 && this.stateTime > 0.9) || this.stateTime > 2.2)) {
      this.state = "GETTING_UP";
      this.stateTime = 0;
      this.actionDuration = 1.15;
      this.actionStartPos = { ...this.rootPos };
    }
  }

  // ---------------------------------------------------------------------------
  // STATE 5: GETTING_UP (Physical Push-Up & Weight Shift Back to Standing)
  // ---------------------------------------------------------------------------
  private stepGettingUp(dt: number): void {
    const t = clamp(this.stateTime / this.actionDuration, 0, 1);
    const g = this.env.sampleGround(this.rootPos.x, this.rootPos.z, this.rootPos.y + 0.5, 0.5);

    if (t < 0.45) {
      // Phase 1: Roll onto hands & knees, draw feet under hips
      const p = smoothstep(0, 0.45, t);
      this.rootPos.y = lerp(g.y + 0.22, g.y + 0.52, p);
      this.rootPitch = lerp(this.rootPitch, 0.55, p * 0.2 + 0.04);
      this.rootRoll = expDamp(this.rootRoll, 0, 8, dt);

      this.targetPose.spine_lumbar = euler(0.35, 0, 0);
      this.targetPose.spine_thoracic = euler(0.25, 0, 0);
      this.targetPose.upper_arm_l = euler(-0.85, 0, 0.25);
      this.targetPose.forearm_l = euler(-0.55, 0, 0);
      this.targetPose.upper_arm_r = euler(-0.85, 0, -0.25);
      this.targetPose.forearm_r = euler(-0.55, 0, 0);
      this.targetPose.thigh_l = euler(-1.1, 0, 0.14);
      this.targetPose.shin_l = euler(1.85, 0, 0);
      this.targetPose.thigh_r = euler(-0.95, 0, -0.14);
      this.targetPose.shin_r = euler(1.65, 0, 0);
    } else {
      // Phase 2: Drive through quads & glutes to stand upright
      const p = smoothstep(0.45, 1.0, t);
      this.rootPos.y = lerp(g.y + 0.52, g.y + 0.96, p);
      this.rootPitch = expDamp(this.rootPitch, 0.25 * (1 - p), 10, dt);
      this.rootRoll = expDamp(this.rootRoll, 0, 10, dt);
      this.crouchAmount = 1 - p;

      this.snapFeetUnderPelvis();
      this.applyLegIK();
      this.synthesizeUpperBody(0, null);
    }

    this.rootVel = v3();
    if (t >= 1) {
      this.state = "BALANCED";
      this.stateTime = 0;
      this.crouchAmount = 0;
      this.snapFeetUnderPelvis();
    }
  }

  // ---------------------------------------------------------------------------
  // STATE 6: VAULTING (One-Handed Athletic Vault Over Barrier)
  // ---------------------------------------------------------------------------
  private stepVaulting(dt: number): void {
    const t = clamp(this.stateTime / this.actionDuration, 0, 1);
    const s = smoothstep(0, 1, t);

    // Quadratic Bezier arc over barrier
    const u = 1 - s;
    this.rootPos.x = u * u * this.actionStartPos.x + 2 * u * s * this.actionMidPos.x + s * s * this.actionEndPos.x;
    this.rootPos.y = u * u * this.actionStartPos.y + 2 * u * s * this.actionMidPos.y + s * s * this.actionEndPos.y;
    this.rootPos.z = u * u * this.actionStartPos.z + 2 * u * s * this.actionMidPos.z + s * s * this.actionEndPos.z;

    this.facingYaw = expDampAngle(this.facingYaw, this.actionYaw, 14, dt);
    const midPulse = Math.sin(t * Math.PI);
    this.rootPitch = midPulse * 0.42;
    this.rootRoll = midPulse * 0.58; // Dynamic side-vault body tilt!

    this.targetPose.spine_lumbar = euler(0.2 * midPulse, -0.35 * midPulse, -0.25 * midPulse);
    this.targetPose.spine_thoracic = euler(0.15 * midPulse, -0.3 * midPulse, 0);
    // Tuck legs laterally over the barrier
    this.targetPose.thigh_l = euler(-1.05 * midPulse, 0, 0.35 * midPulse);
    this.targetPose.shin_l = euler(1.55 * midPulse, 0, 0);
    this.targetPose.thigh_r = euler(-0.85 * midPulse, 0, 0.25 * midPulse);
    this.targetPose.shin_r = euler(1.35 * midPulse, 0, 0);

    // Left hand plants on top of barrier via 2-bone arm IK!
    if (t > 0.12 && t < 0.78) {
      const plantPt = v3(this.actionMidPos.x, this.actionMidPos.y - 0.53, this.actionMidPos.z);
      this.applyArmIK("l", plantPt);
      this.braceSide = "left";
      this.braceHit = { point: plantPt, normal: v3(0, 1, 0), distance: 0, surfaceId: "vault_barrier" };
    } else {
      this.braceSide = null;
      this.braceHit = null;
    }
    this.targetPose.upper_arm_r = euler(-0.6 * midPulse, 0, -0.85 * midPulse);
    this.targetPose.forearm_r = euler(-0.65, 0, 0);

    this.leftFoot.worldPos = { ...this.worldTransforms.foot_l.pos };
    this.rightFoot.worldPos = { ...this.worldTransforms.foot_r.pos };

    if (t >= 1) {
      this.state = "BALANCED";
      this.stateTime = 0;
      this.rootPitch = 0;
      this.rootRoll = 0;
      this.braceSide = null;
      this.braceHit = null;
      this.landingImpact = 0.55;
      const fwd = this.getForwardDir();
      this.rootVel = v3Scale(fwd, 2.2);
      this.snapFeetUnderPelvis();
    }
  }

  // ---------------------------------------------------------------------------
  // STATE 7: CLIMBING (Two-Hand Ledge Grab, Pull-Up & Mantle)
  // ---------------------------------------------------------------------------
  private stepClimbing(dt: number): void {
    const t = clamp(this.stateTime / this.actionDuration, 0, 1);
    this.facingYaw = expDampAngle(this.facingYaw, this.actionYaw, 14, dt);

    if (t < 0.55) {
      const p = smoothstep(0, 0.55, t);
      this.rootPos = v3(
        lerp(this.actionStartPos.x, this.actionMidPos.x, p),
        lerp(this.actionStartPos.y, this.actionMidPos.y, p),
        lerp(this.actionStartPos.z, this.actionMidPos.z, p),
      );
      this.rootPitch = lerp(0.1, 0.42, p);
      this.targetPose.thigh_l = euler(-0.85 * p, 0, 0.15);
      this.targetPose.shin_l = euler(1.35 * p, 0, 0);
      this.targetPose.thigh_r = euler(-0.4 * p, 0, -0.1);
      this.targetPose.shin_r = euler(0.75 * p, 0, 0);
    } else {
      const p = smoothstep(0.55, 1.0, t);
      this.rootPos = v3(
        lerp(this.actionMidPos.x, this.actionEndPos.x, p),
        lerp(this.actionMidPos.y, this.actionEndPos.y, p),
        lerp(this.actionMidPos.z, this.actionEndPos.z, p),
      );
      this.rootPitch = lerp(0.42, 0.05, p);
      this.targetPose.thigh_l = euler(-0.9 * (1 - p), 0, 0.1);
      this.targetPose.shin_l = euler(1.4 * (1 - p), 0, 0);
      this.targetPose.thigh_r = euler(-0.6 * (1 - p), 0, -0.1);
      this.targetPose.shin_r = euler(1.0 * (1 - p), 0, 0);
    }

    // Both hands grip the ledge top during pull-up!
    if (t < 0.8) {
      const right = this.getRightDir();
      const ledgeCenter = v3(this.actionEndPos.x, this.actionEndPos.y - 0.96, this.actionEndPos.z);
      const fwd = this.getForwardDir();
      const edge = v3Sub(ledgeCenter, v3Scale(fwd, 0.45));
      this.applyArmIK("l", v3Add(edge, v3Scale(right, -0.22)));
      this.applyArmIK("r", v3Add(edge, v3Scale(right, 0.22)));
    }

    this.leftFoot.worldPos = { ...this.worldTransforms.foot_l.pos };
    this.rightFoot.worldPos = { ...this.worldTransforms.foot_r.pos };

    if (t >= 1) {
      this.state = "BALANCED";
      this.stateTime = 0;
      this.rootPitch = 0;
      this.rootVel = v3();
      this.snapFeetUnderPelvis();
    }
  }

  // ---------------------------------------------------------------------------
  // STATE 8: COVER (Crouched Tactical Cover Against Barrier/Wall)
  // ---------------------------------------------------------------------------
  private stepCover(dt: number, input: ControlInput): void {
    const inputMag = Math.hypot(input.moveX, input.moveZ);
    // Moving away from cover exits smoothly
    if (inputMag > 0.35 && this.stateTime > 0.25) {
      const moveDot = input.moveX * this.coverNormal.x + input.moveZ * this.coverNormal.z;
      if (moveDot > 0.35) {
        this.state = "BALANCED";
        this.stateTime = 0;
        return;
      }
    }

    this.crouchAmount = expDamp(this.crouchAmount, 0.92, 10, dt);
    this.facingYaw = expDampAngle(this.facingYaw, this.actionYaw, 10, dt);
    this.rootVel = v3();
    const g = this.env.sampleGround(this.rootPos.x, this.rootPos.z, this.rootPos.y, 0.4);
    this.rootPos.y = expDamp(this.rootPos.y, g.y + 0.68, 12, dt);
    this.rootPitch = expDamp(this.rootPitch, 0.14, 10, dt);
    this.rootRoll = expDamp(this.rootRoll, -0.08, 10, dt);

    const breath = Math.sin(this.breathPhase);
    this.targetPose.spine_lumbar = euler(0.18 + breath * 0.015, 0.22, -0.08);
    this.targetPose.spine_thoracic = euler(0.14, 0.18, -0.05);
    this.targetPose.neck = euler(-0.12, -0.35 + Math.sin(this.simTime * 0.9) * 0.25, 0);
    this.targetPose.head = euler(-0.1, -0.25, 0);

    // Compact defensive arms tucked close
    this.targetPose.upper_arm_l = euler(-0.55, 0.25, 0.22);
    this.targetPose.forearm_l = euler(-1.45, 0.2, 0);
    this.targetPose.upper_arm_r = euler(-0.45, -0.2, -0.22);
    this.targetPose.forearm_r = euler(-1.35, -0.2, 0);

    this.applyLegIK();
  }

  // ---------------------------------------------------------------------------
  // STATE 9: IN_VEHICLE (Seated in Tactical Buggy with Wheel & Pedal IK)
  // ---------------------------------------------------------------------------
  private stepInVehicle(dt: number, input: ControlInput): void {
    const veh = this.env.vehicle;
    this.rootPos = expDampV3(this.rootPos, v3(veh.seatWorld.x, veh.seatWorld.y + 0.14, veh.seatWorld.z), 14, dt);
    this.facingYaw = expDampAngle(this.facingYaw, veh.yaw, 12, dt);
    this.rootPitch = expDamp(this.rootPitch, -0.14, 10, dt);
    this.rootRoll = expDamp(this.rootRoll, -input.moveX * 0.08, 8, dt);
    this.rootVel = v3();

    const breath = Math.sin(this.breathPhase);
    this.targetPose.spine_lumbar = euler(0.05 + breath * 0.012, 0, 0);
    this.targetPose.spine_thoracic = euler(0.08, 0, 0);
    this.targetPose.neck = euler(0.06, clamp(-input.moveX * 0.45, -0.45, 0.45), 0);
    this.targetPose.head = euler(0.04, clamp(-input.moveX * 0.35, -0.35, 0.35), 0);

    // Feet on pedals
    this.leftFoot.worldPos = { ...veh.leftPedalWorld };
    this.leftFoot.grounded = true;
    this.rightFoot.worldPos = { ...veh.rightPedalWorld };
    this.rightFoot.grounded = true;
    this.applyLegIK();

    // Hands gripping left & right rim of steering wheel via 2-bone arm IK!
    const steerAngle = clamp(input.moveX * 0.65, -0.65, 0.65);
    const r = 0.17;
    const right = this.getRightDir();
    const lGrip = v3Add(
      veh.wheelWorld,
      v3Add(v3Scale(right, -r * Math.cos(steerAngle)), v3(0, r * Math.sin(steerAngle), 0)),
    );
    const rGrip = v3Add(
      veh.wheelWorld,
      v3Add(v3Scale(right, r * Math.cos(steerAngle)), v3(0, -r * Math.sin(steerAngle), 0)),
    );
    this.applyArmIK("l", lGrip);
    this.applyArmIK("r", rGrip);
  }

  // ---------------------------------------------------------------------------
  // STATE 10: STRIKING (Kinetic Combat Strikes with Hip Torque & Crate Impact)
  // ---------------------------------------------------------------------------
  private stepStriking(dt: number, _input: ControlInput, groundY: number): void {
    const t = clamp(this.stateTime / this.actionDuration, 0, 1);
    const snap = Math.sin(clamp(t * 1.45, 0, 1) * Math.PI);

    this.rootVel.x *= Math.exp(-9 * dt);
    this.rootVel.z *= Math.exp(-9 * dt);
    this.rootPos.y = expDamp(this.rootPos.y, groundY + 0.92, 14, dt);

    if (this.strikeCombo === 0) {
      // Right Cross with full torso & hip torque
      this.rootPitch = 0.12 * snap;
      this.targetPose.spine_lumbar = euler(0.08, 0.42 * snap, 0);
      this.targetPose.spine_thoracic = euler(0.06, 0.55 * snap, 0);
      this.targetPose.upper_arm_r = euler(-1.45 * snap - 0.35, -0.15, -0.18);
      this.targetPose.forearm_r = euler(-0.18 - (1 - snap) * 1.25, 0, 0);
      this.targetPose.upper_arm_l = euler(-0.65, 0.3, 0.28);
      this.targetPose.forearm_l = euler(-1.65, 0, 0);
      this.applyLegIK();
    } else if (this.strikeCombo === 1) {
      // Left Hook
      this.rootPitch = 0.1 * snap;
      this.targetPose.spine_lumbar = euler(0.08, -0.45 * snap, 0);
      this.targetPose.spine_thoracic = euler(0.06, -0.58 * snap, 0);
      this.targetPose.upper_arm_l = euler(-1.32 * snap - 0.25, 0.45 * snap, 0.65 * snap);
      this.targetPose.forearm_l = euler(-1.15, 0, 0);
      this.targetPose.upper_arm_r = euler(-0.65, -0.3, -0.28);
      this.targetPose.forearm_r = euler(-1.65, 0, 0);
      this.applyLegIK();
    } else {
      // Kinetic Front/Push Kick (right leg extends forward while left leg anchors!)
      this.rootPitch = -0.18 * snap;
      this.targetPose.spine_lumbar = euler(-0.12 * snap, -0.25 * snap, 0.12 * snap);
      this.targetPose.upper_arm_l = euler(-0.55, 0.2, 0.55 * snap);
      this.targetPose.forearm_l = euler(-1.25, 0, 0);
      this.targetPose.upper_arm_r = euler(0.35 * snap, -0.2, -0.55 * snap);
      this.targetPose.forearm_r = euler(-1.05, 0, 0);

      // Anchor left foot, swing right leg forward
      const rootQ = this.getRootQuat();
      const fwd = this.getForwardDir();
      const hipL = v3Add(this.rootPos, qRotateVec(rootQ, v3(0.098, -0.045, 0)));
      const ikL = solveTwoBoneIK(hipL, rootQ, v3(this.leftFoot.worldPos.x, this.leftFoot.worldPos.y + 0.06, this.leftFoot.worldPos.z), fwd, 0.435, 0.42, false);
      this.targetPose.thigh_l = ikL.upperLocal;
      this.targetPose.shin_l = euler(ikL.lowerFlex, 0, 0);
      this.targetPose.foot_l = euler(-(ikL.upperLocal.x + ikL.lowerFlex), 0, 0);

      this.targetPose.thigh_r = euler(-1.42 * snap, 0, -0.12);
      this.targetPose.shin_r = euler((1 - snap) * 1.45 + 0.1, 0, 0);
      this.targetPose.foot_r = euler(0.35 * snap, 0, 0);
    }

    // Apply physical strike impact to any dynamic crates in front of character!
    if (t > 0.3 && t < 0.52) {
      const fwd = this.getForwardDir();
      const strikePt = v3Add(this.rootPos, v3Scale(fwd, 0.95));
      for (const c of this.env.crates) {
        if (v3Dist(strikePt, c.pos) < 0.85) {
          c.vel.x += fwd.x * 3.8 * dt * 25;
          c.vel.z += fwd.z * 3.8 * dt * 25;
          c.vel.y += 0.9 * dt * 25;
          c.angVelY += (this.strikeCombo === 1 ? -4 : 4) * dt * 15;
        }
      }
    }

    if (t >= 1) {
      this.state = "BALANCED";
      this.stateTime = 0;
    }
  }

  private applyArmIK(side: "l" | "r", targetWorld: Vec3): void {
    const clavId: BoneId = side === "l" ? "clavicle_l" : "clavicle_r";
    const upperId: BoneId = side === "l" ? "upper_arm_l" : "upper_arm_r";
    const foreId: BoneId = side === "l" ? "forearm_l" : "forearm_r";
    const clavTf = this.worldTransforms[clavId];
    const shoulderWorld = clavTf.endPos;
    const fwd = this.getForwardDir();
    const right = this.getRightDir();
    // Elbow pole points backward & outward
    const pole = v3Norm(v3Add(v3Scale(fwd, -0.7), v3Scale(right, side === "l" ? -0.7 : 0.7)));
    const ik = solveTwoBoneIK(shoulderWorld, clavTf.rot, targetWorld, pole, 0.3, 0.27, true);
    this.targetPose[upperId] = ik.upperLocal;
    this.targetPose[foreId] = euler(ik.lowerFlex, 0, 0);
  }

  private stepSecondaryChains(dt: number): void {
    const headTf = this.worldTransforms.head;
    const pelvTf = this.worldTransforms.pelvis;
    const chestTf = this.worldTransforms.chest;

    const repulsors = [
      { center: headTf.comPos, radius: 0.115 },
      { center: chestTf.comPos, radius: 0.165 },
      { center: pelvTf.comPos, radius: 0.155 },
    ];
    // Subtle ambient studio airflow + inverse velocity drag
    const wind = v3(
      -this.rootVel.x * 2.2 + Math.sin(this.simTime * 1.4) * 0.45,
      -this.rootVel.y * 1.2,
      -this.rootVel.z * 2.2 + Math.cos(this.simTime * 1.1) * 0.35,
    );

    const hairAnchor = v3Add(headTf.pos, qRotateVec(headTf.rot, v3(0, 0.15, -0.095)));
    const strapLAnchor = v3Add(pelvTf.pos, qRotateVec(pelvTf.rot, v3(0.135, 0.01, -0.05)));
    const strapRAnchor = v3Add(pelvTf.pos, qRotateVec(pelvTf.rot, v3(-0.135, 0.01, -0.05)));

    stepVerletChain(this.secondaryChains[0], hairAnchor, wind, this.config.gravity, repulsors, dt);
    stepVerletChain(this.secondaryChains[1], strapLAnchor, wind, this.config.gravity, repulsors, dt);
    stepVerletChain(this.secondaryChains[2], strapRAnchor, wind, this.config.gravity, repulsors, dt);
  }

  getTelemetry(): TelemetrySnapshot {
    return {
      state: this.state,
      speed: Math.hypot(this.rootVel.x, this.rootVel.z),
      com: { ...this.com },
      xcom: { ...this.xcom },
      supportCenter: { ...this.supportCenter },
      stabilityMargin: this.stabilityMargin,
      leftFootPos: { ...this.leftFoot.worldPos },
      rightFootPos: { ...this.rightFoot.worldPos },
      leftGrounded: this.leftFoot.grounded,
      rightGrounded: this.rightFoot.grounded,
      braceHit: this.braceHit ? { ...this.braceHit } : null,
      braceSide: this.braceSide,
      lastImpulse: this.lastImpulse ? { ...this.lastImpulse } : null,
      groundReactionForce: this.groundReactionForce,
      peakMuscleLoad: this.peakMuscleLoad,
      contextAction: this.contextAction,
      stumbleSteps: this.stumbleSteps,
    };
  }
}
