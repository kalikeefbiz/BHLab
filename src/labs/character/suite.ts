// Character Lab: the standard test suite. Eleven named, repeatable scenarios every character goes through
// before production (docs/CHARACTER_LAB.md). Static tests are procedural poses from the spec below, mapped
// to rig roles (rig.ts), so they need no animation assets. Motion tests play the character's own clips; a
// clip the character lacks is reported as MISSING CLIP, never substituted silently.
import { both, type Turn } from "./rig";

export type TestKind = "pose" | "clip" | "sequence" | "runtime";

/** A joint-volume probe: the joint J between segment A→J and J→B; vertices near J driven by `bones`. */
export interface Probe {
  name: string;
  /** Point above the joint: a role's head, or `up` metres above J (rest), carried by `carrier`. */
  a: { role: string } | { up: number; carrier: string };
  j: string;
  b: string;
  /** Radius around J that selects vertices, in metres for a 1.8 m character. */
  radius: number;
  /** Roles whose skin the probe reads (a vertex's strongest influence must be one of these or their helpers). */
  bones: string[];
}

/** A preset camera: look at a role's joint from a direction in the character's frame (+Z front, +X left). */
export interface CameraPreset { label: string; role: string; dir: [number, number, number]; dist: number }

export interface LabTest {
  id: string;
  n: number;
  name: string;
  short: string;
  kind: TestKind;
  /** What the reviewer is judging. */
  checks: string;
  /** Pose tests: the turns at full strength. */
  pose?: Turn[];
  /** Pose tests: roles without which the test is not applicable (e.g. fingers). */
  needs?: string[];
  /** Clip tests: clip names to try in order; "game:<role>" is the clip the game itself plays for that role. */
  clips?: string[];
  probes?: Probe[];
  cameras: CameraPreset[];
  /** Draw a seat under the hips. */
  seat?: boolean;
}

const KNEE = (s: "l" | "r"): Probe => ({ name: `knee ${s.toUpperCase()}`, a: { role: `thigh_${s}` }, j: `calf_${s}`, b: `foot_${s}`, radius: 0.13,
  bones: [`thigh_${s}`, `thigh_twist_${s}`, `calf_${s}`, `calf_twist_${s}`, `knee_helper_${s}`] });
const HIP = (s: "l" | "r"): Probe => ({ name: `hip ${s.toUpperCase()}`, a: { up: 0.2, carrier: "pelvis" }, j: `thigh_${s}`, b: `calf_${s}`, radius: 0.17,
  bones: ["pelvis", `thigh_${s}`, `thigh_twist_${s}`, `hip_helper_${s}`] });
const ELBOW = (s: "l" | "r"): Probe => ({ name: `elbow ${s.toUpperCase()}`, a: { role: `upperarm_${s}` }, j: `lowerarm_${s}`, b: `hand_${s}`, radius: 0.1,
  bones: [`upperarm_${s}`, `upperarm_twist_${s}`, `lowerarm_${s}`, `lowerarm_twist_${s}`, `elbow_helper_${s}`] });
const SHOULDER = (s: "l" | "r"): Probe => ({ name: `shoulder ${s.toUpperCase()}`, a: { role: `clavicle_${s}` }, j: `upperarm_${s}`, b: `lowerarm_${s}`, radius: 0.13,
  bones: [`clavicle_${s}`, `upperarm_${s}`, `upperarm_twist_${s}`, `shoulder_helper_${s}`] });
const WAIST: Probe = { name: "waist", a: { role: "pelvis" }, j: "spine2", b: "neck", radius: 0.22, bones: ["pelvis", "spine1", "spine2", "spine3"] };
const FOREARM = (s: "l" | "r"): Probe => ({ name: `forearm ${s.toUpperCase()}`, a: { role: `lowerarm_${s}` }, j: `lowerarm_twist_${s}`, b: `hand_${s}`, radius: 0.09,
  bones: [`lowerarm_${s}`, `lowerarm_twist_${s}`, `hand_${s}`] });

const FULL: CameraPreset[] = [
  { label: "Front", role: "spine1", dir: [0, 0.05, 1], dist: 3.2 },
  { label: "Side", role: "spine1", dir: [1, 0.05, 0], dist: 3.2 },
];

// Directions in the character's rest frame: +Y up, +Z front, +X the character's left.
const FWD: [number, number, number] = [0, 0, 1], UP: [number, number, number] = [0, 1, 0], BACK: [number, number, number] = [0, 0, -1];

export const SUITE: LabTest[] = [
  {
    id: "squat", n: 1, name: "Deep squat", short: "Squat", kind: "pose",
    checks: "Hips, knees and thighs keep their volume: no collapse behind the knee, no flattened buttocks, no groin tear.",
    pose: [
      ...both([
        { role: "thigh_l", deg: 115, axis: { toward: FWD } },
        { role: "thigh_l", deg: 12, axis: { toward: [1, 0, 0] } },
        { role: "calf_l", deg: 140, axis: { toward: BACK } },
        { role: "foot_l", deg: 30, axis: { toward: UP } },
        { role: "upperarm_l", deg: 0, axis: { aim: [0.3, -0.55, 0.78] } },
      ]),
      { role: "spine1", deg: 18, axis: { toward: FWD } },
      { role: "spine2", deg: 12, axis: { toward: FWD } },
      { role: "neck", deg: -15, axis: { toward: FWD } },
    ],
    probes: [KNEE("l"), KNEE("r"), HIP("l"), HIP("r")],
    cameras: [
      { label: "Knee", role: "calf_l", dir: [0.6, 0.2, 0.8], dist: 0.9 },
      { label: "Behind knee", role: "calf_l", dir: [0.4, 0.1, -1], dist: 0.8 },
      { label: "Hips", role: "pelvis", dir: [0.7, 0.1, -0.7], dist: 1.1 },
      ...FULL,
    ],
  },
  {
    id: "bicep", n: 2, name: "Bicep flex", short: "Bicep", kind: "pose",
    checks: "The elbow bends to its full range: the inner elbow folds without the forearm passing through the bicep, the point of the elbow keeps its shape.",
    pose: both([
      { role: "upperarm_l", deg: 0, axis: { aim: [0.45, -0.82, 0.35] } },
      { role: "lowerarm_l", deg: 145, axis: "bend", total: true },
      { role: "hand_l", deg: 20, axis: "bend" },
    ]),
    probes: [ELBOW("l"), ELBOW("r")],
    cameras: [
      { label: "Inner elbow", role: "lowerarm_l", dir: [0.3, 0.2, 1], dist: 0.7 },
      { label: "Elbow point", role: "lowerarm_l", dir: [0.6, 0, -1], dist: 0.7 },
      ...FULL,
    ],
  },
  {
    id: "overhead", n: 3, name: "Overhead reach", short: "Reach", kind: "pose",
    checks: "Arms straight up: the shoulder cap stays round, the armpit stretches without tearing, the chest and back don't cave in.",
    pose: both([
      { role: "clavicle_l", deg: 20, axis: { toward: UP } },
      { role: "upperarm_l", deg: 0, axis: { aim: [0.12, 1, 0.05] } },
      { role: "lowerarm_l", deg: 10, axis: "bend", total: true },
    ]),
    probes: [SHOULDER("l"), SHOULDER("r")],
    cameras: [
      { label: "Armpit", role: "upperarm_l", dir: [1, -0.3, 0.4], dist: 0.8 },
      { label: "Shoulder back", role: "upperarm_l", dir: [0.4, 0.2, -1], dist: 0.9 },
      ...FULL,
    ],
  },
  {
    id: "twist", n: 4, name: "Torso rotation", short: "Twist", kind: "pose",
    checks: "Upper body turned about 65° over still hips: the waist twists evenly without candy-wrapping (pinching to a thin neck), the forearms pronate without collapsing.",
    pose: [
      { role: "spine1", deg: 20, axis: { model: [0, 1, 0] } },
      { role: "spine2", deg: 22, axis: { model: [0, 1, 0] } },
      { role: "spine3", deg: 22, axis: { model: [0, 1, 0] } },
      { role: "neck", deg: 10, axis: { model: [0, 1, 0] } },
      ...both([
        { role: "upperarm_l", deg: 0, axis: { aim: [0.6, -0.8, 0] } },
        { role: "lowerarm_twist_l", deg: 70, axis: "twist" }, { role: "hand_l", deg: 20, axis: "twist" },
      ]),
    ],
    probes: [WAIST, FOREARM("l"), FOREARM("r")],
    cameras: [
      { label: "Waist", role: "spine1", dir: [0.8, 0.1, 0.6], dist: 1.1 },
      { label: "Waist back", role: "spine1", dir: [-0.5, 0.1, -1], dist: 1.1 },
      { label: "Forearm", role: "lowerarm_twist_l", dir: [1, 0.2, 0.4], dist: 0.6 },
      ...FULL,
    ],
  },
  {
    id: "fist", n: 5, name: "Closed fist", short: "Fist", kind: "pose",
    checks: "Every finger closes into the palm: knuckles keep their shape, no finger passes through another or through the palm, the thumb wraps over.",
    needs: ["index_01_l", "middle_01_l", "middle_03_l"],
    pose: both([
      ...(["index", "middle", "ring", "pinky"] as const).flatMap((f) => [
        { role: `${f}_01_l`, deg: 75, axis: "curl" as const },
        { role: `${f}_02_l`, deg: 95, axis: "curl" as const },
        { role: `${f}_03_l`, deg: 60, axis: "curl" as const },
      ]),
      { role: "thumb_01_l", deg: 25, axis: "curl" },
      { role: "thumb_02_l", deg: 35, axis: "curl" },
      { role: "thumb_03_l", deg: 40, axis: "curl" },
      { role: "upperarm_l", deg: 0, axis: { aim: [0.5, -0.85, 0.15] } },
      { role: "lowerarm_l", deg: 95, axis: "bend", total: true },
    ]),
    cameras: [
      { label: "Knuckles", role: "hand_l", dir: [-0.6, -0.2, 1], dist: 0.38 },
      { label: "Inside", role: "hand_l", dir: [-1, 0.3, 0.2], dist: 0.45 },
      ...FULL,
    ],
  },
  {
    id: "idle", n: 6, name: "Standing idle", short: "Idle", kind: "clip",
    checks: "Breathing reads in the chest, the weight sits over the feet, any weight shift is smooth, feet stay planted.",
    clips: ["game:idle", "Idle"],
    probes: [HIP("l"), HIP("r")],
    cameras: [
      { label: "Chest", role: "spine3", dir: [0.5, 0.1, 1], dist: 1.0 },
      { label: "Feet", role: "foot_l", dir: [0.3, 0.4, 1], dist: 1.2 },
      ...FULL,
    ],
  },
  {
    id: "sprint", n: 7, name: "Sprint", short: "Sprint", kind: "clip",
    checks: "Top-speed run: knees and hips hold volume at full flexion, arms drive without the shoulders collapsing, no pops between frames.",
    clips: ["Sprint", "game:run"],
    probes: [KNEE("l"), KNEE("r"), HIP("l"), HIP("r"), SHOULDER("l"), SHOULDER("r")],
    cameras: [
      { label: "Knee", role: "calf_l", dir: [1, 0.2, 0.3], dist: 1.0 },
      { label: "Hips", role: "pelvis", dir: [1, 0.1, -0.2], dist: 1.4 },
      ...FULL,
    ],
  },
  {
    id: "stop", n: 8, name: "Sudden stop", short: "Stop", kind: "clip",
    checks: "From a run to standing: momentum carries through the torso, the body compensates (lean back, knees absorb), feet plant without skating.",
    clips: ["game:stop", "Stop"],
    probes: [KNEE("l"), KNEE("r"), WAIST],
    cameras: [
      { label: "Side", role: "spine1", dir: [1, 0.05, 0], dist: 2.6 },
      { label: "Feet", role: "foot_l", dir: [1, 0.3, 0.3], dist: 1.2 },
      ...FULL,
    ],
  },
  {
    id: "seated", n: 9, name: "Seated posture", short: "Seated", kind: "pose", seat: true,
    checks: "Sitting on a seat at knee height: the hips and buttocks compress without the seat showing through or the groin tearing, the lap stays smooth, clothing keeps its shape.",
    pose: [
      ...both([
        { role: "thigh_l", deg: 88, axis: { toward: FWD } },
        { role: "thigh_l", deg: 6, axis: { toward: [1, 0, 0] } },
        { role: "calf_l", deg: 88, axis: { toward: BACK } },
        { role: "upperarm_l", deg: 0, axis: { aim: [0.3, -0.85, 0.42] } },
        { role: "lowerarm_l", deg: 75, axis: "bend", total: true },
      ]),
      { role: "spine1", deg: -6, axis: { toward: FWD } },
    ],
    probes: [HIP("l"), HIP("r"), KNEE("l"), KNEE("r")],
    cameras: [
      { label: "Lap", role: "pelvis", dir: [0.6, 0.8, 0.8], dist: 1.1 },
      { label: "Hip side", role: "thigh_l", dir: [1, 0.1, 0], dist: 1.0 },
      { label: "Seat", role: "pelvis", dir: [0.5, -0.1, -1], dist: 1.1 },
      ...FULL,
    ],
  },
  {
    id: "clothing", n: 10, name: "Clothing", short: "Clothes", kind: "sequence",
    checks: "Through squat, flex, reach, twist and sitting in turn: garments follow the body without skin poking through, without floating off it and without stretching or tearing at seams, hems, cuffs and the neckline.",
    probes: [KNEE("l"), HIP("l"), ELBOW("l"), SHOULDER("l"), WAIST],
    cameras: [
      { label: "Torso", role: "spine2", dir: [0.6, 0.1, 1], dist: 1.4 },
      { label: "Legs", role: "calf_l", dir: [0.6, 0.2, 1], dist: 1.4 },
      ...FULL,
    ],
  },
  {
    id: "runtime", n: 11, name: "Runtime", short: "Runtime", kind: "runtime",
    checks: "On the iPhone: the frame rate holds with the character running (and with a crowd of eight), and the draw calls, triangles, bones and texture memory fit the budget for its role.",
    clips: ["game:run", "game:walk", "game:idle"],
    cameras: FULL,
  },
];

/** The poses the clothing test steps through, in order (by test id). */
export const CLOTHING_SEQUENCE = ["squat", "bicep", "overhead", "twist", "seated"];

/** Pose timeline (seconds): ease in, hold, ease out. Readouts are taken at the middle of the hold. */
export const POSE_TIMING = { in: 1.2, hold: 1.6, out: 1.2 };
export const POSE_LENGTH = POSE_TIMING.in + POSE_TIMING.hold + POSE_TIMING.out;
export const POSE_PEAK = POSE_TIMING.in + POSE_TIMING.hold / 2;
/** Strength of a pose at time t of its timeline (smooth ease, 0..1). */
export function poseWeight(t: number): number {
  const s = (x: number) => x * x * (3 - 2 * x);
  if (t <= 0) return 0;
  if (t < POSE_TIMING.in) return s(t / POSE_TIMING.in);
  if (t <= POSE_TIMING.in + POSE_TIMING.hold) return 1;
  if (t < POSE_LENGTH) return s(1 - (t - POSE_TIMING.in - POSE_TIMING.hold) / POSE_TIMING.out);
  return 0;
}

export const testById = (id: string) => SUITE.find((t) => t.id === id);
