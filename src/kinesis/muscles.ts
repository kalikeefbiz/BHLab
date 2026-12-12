/**
 * KINESIS — Real-Time Muscular Recruitment & Tissue Deformation System
 *
 * Models physiological muscle activation [0..1] across 14 anatomical muscle groups
 * with asymmetric motor-unit recruitment (fast onset ~45ms, slower relaxation ~165ms).
 * Drives both live 3D anatomical mesh bulging and the Biomechanics X-Ray heatmap.
 */

import { clamp } from "./math";

export type MuscleGroupId =
  | "quad_l"
  | "quad_r"
  | "hamstring_l"
  | "hamstring_r"
  | "calf_l"
  | "calf_r"
  | "glute_l"
  | "glute_r"
  | "core"
  | "chest_breath"
  | "deltoid_l"
  | "deltoid_r"
  | "bicep_l"
  | "bicep_r"
  | "trapezius";

export const MUSCLE_IDS: readonly MuscleGroupId[] = [
  "quad_l",
  "quad_r",
  "hamstring_l",
  "hamstring_r",
  "calf_l",
  "calf_r",
  "glute_l",
  "glute_r",
  "core",
  "chest_breath",
  "deltoid_l",
  "deltoid_r",
  "bicep_l",
  "bicep_r",
  "trapezius",
] as const;

export type MuscleState = Record<MuscleGroupId, number>;

export interface MuscleDriveInputs {
  speed: number;
  crouchAmount: number;
  breathPhase: number;
  landingImpact: number;
  leftKneeFlex: number;
  rightKneeFlex: number;
  leftFootGrounded: boolean;
  rightFootGrounded: boolean;
  leftElbowFlex: number;
  rightElbowFlex: number;
  leftArmEffort: number;
  rightArmEffort: number;
  coreTorque: number;
  balanceEffort: number;
  strikeEffort: number;
}

export function createMuscleState(): MuscleState {
  const m = {} as MuscleState;
  for (const id of MUSCLE_IDS) m[id] = 0.08;
  return m;
}

/**
 * Update physiological muscle recruitment with asymmetric activation/deactivation dynamics.
 */
export function updateMuscles(
  state: MuscleState,
  input: MuscleDriveInputs,
  dt: number,
): number {
  const targets: MuscleState = {
    quad_l: clamp(
      0.08 +
        (input.leftFootGrounded ? input.leftKneeFlex * 0.52 : 0.12) +
        input.crouchAmount * 0.42 +
        input.landingImpact * 0.9 +
        input.speed * 0.08,
      0,
      1,
    ),
    quad_r: clamp(
      0.08 +
        (input.rightFootGrounded ? input.rightKneeFlex * 0.52 : 0.12) +
        input.crouchAmount * 0.42 +
        input.landingImpact * 0.9 +
        input.speed * 0.08,
      0,
      1,
    ),
    hamstring_l: clamp(
      0.07 + input.speed * 0.11 + (input.leftFootGrounded ? 0.12 : input.leftKneeFlex * 0.35),
      0,
      1,
    ),
    hamstring_r: clamp(
      0.07 + input.speed * 0.11 + (input.rightFootGrounded ? 0.12 : input.rightKneeFlex * 0.35),
      0,
      1,
    ),
    calf_l: clamp(
      0.1 +
        (input.leftFootGrounded ? 0.18 + input.speed * 0.12 : 0.08) +
        input.landingImpact * 0.85 +
        input.balanceEffort * 0.35,
      0,
      1,
    ),
    calf_r: clamp(
      0.1 +
        (input.rightFootGrounded ? 0.18 + input.speed * 0.12 : 0.08) +
        input.landingImpact * 0.85 +
        input.balanceEffort * 0.35,
      0,
      1,
    ),
    glute_l: clamp(0.1 + input.crouchAmount * 0.35 + input.speed * 0.11 + input.balanceEffort * 0.3, 0, 1),
    glute_r: clamp(0.1 + input.crouchAmount * 0.35 + input.speed * 0.11 + input.balanceEffort * 0.3, 0, 1),
    core: clamp(
      0.14 + input.coreTorque * 0.65 + input.balanceEffort * 0.55 + input.strikeEffort * 0.6 + input.landingImpact * 0.5,
      0,
      1,
    ),
    chest_breath: clamp(0.32 + 0.35 * Math.sin(input.breathPhase) + input.speed * 0.06, 0, 1),
    deltoid_l: clamp(0.08 + input.leftArmEffort * 0.78 + input.balanceEffort * 0.35, 0, 1),
    deltoid_r: clamp(0.08 + input.rightArmEffort * 0.78 + input.balanceEffort * 0.35 + input.strikeEffort * 0.5, 0, 1),
    bicep_l: clamp(0.06 + Math.abs(input.leftElbowFlex) * 0.38 + input.leftArmEffort * 0.5, 0, 1),
    bicep_r: clamp(0.06 + Math.abs(input.rightElbowFlex) * 0.38 + input.rightArmEffort * 0.5 + input.strikeEffort * 0.45, 0, 1),
    trapezius: clamp(
      0.1 +
        0.12 * Math.max(0, Math.sin(input.breathPhase)) +
        input.balanceEffort * 0.42 +
        Math.max(input.leftArmEffort, input.rightArmEffort) * 0.38,
      0,
      1,
    ),
  };

  let peak = 0;
  for (const id of MUSCLE_IDS) {
    const cur = state[id];
    const tgt = targets[id];
    // Fast recruitment (tau ~ 0.045s), slower relaxation (tau ~ 0.165s)
    const rate = tgt > cur ? 22.0 : 6.0;
    const next = cur + (tgt - cur) * (1 - Math.exp(-rate * dt));
    state[id] = clamp(next, 0, 1);
    if (state[id] > peak) peak = state[id];
  }
  return peak;
}
