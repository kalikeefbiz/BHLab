// Character Lab: finds the joints a test needs on any loaded character and poses them procedurally.
//
// Roles are anatomical names ("thigh_l", "spine2"). Each resolves to a bone through the canonical
// skeleton's names first (src/strip/skeleton/humanoid_v1.json), then the legacy rigs still in the game
// (Meshy's 24-bone rig, the 36-bone Rigify game rig, the old Quanny rig). A role the rig doesn't have
// stays unresolved and the test that needs it reports it, so nothing is guessed.
//
// Posing never edits the model: each frame the bones go back to their loaded rest transforms and the
// pose's turns are applied on top. A turn is an anatomical rotation stated in the character's own rest
// frame (glTF: +Y up, facing +Z, character's left +X) and carried by the parent chain, so "thigh forward
// 110°" means the same thing on every rig whatever its bone roll.
import * as THREE from "three";

export type Side = "l" | "r";
/**
 * GLTFLoader strips "." ":" "/" "[" "]" from node names (PropertyBinding.sanitizeNodeName), so the Rigify
 * rig's "thigh.L" arrives as "thighL". Every alias is tried both ways.
 */
const sanitized = (names: string[]) => names.flatMap((n) => [n, n.replace(/[.:/[\]]/g, "")]);
const LIMB_ALIASES: Record<string, (s: Side) => string[]> = {
  clavicle: (s) => [`clavicle_${s}`, s === "l" ? "LeftShoulder" : "RightShoulder", `shoulder.${s.toUpperCase()}`],
  upperarm: (s) => [`upperarm_${s}`, s === "l" ? "LeftArm" : "RightArm", `upper_arm.${s.toUpperCase()}`],
  upperarm_twist: (s) => [`upperarm_twist_${s}`, `upper_arm.${s.toUpperCase()}.001`],
  lowerarm: (s) => [`lowerarm_${s}`, s === "l" ? "LeftForeArm" : "RightForeArm", `forearm.${s.toUpperCase()}`],
  lowerarm_twist: (s) => [`lowerarm_twist_${s}`, `forearm.${s.toUpperCase()}.001`],
  hand: (s) => [`hand_${s}`, s === "l" ? "LeftHand" : "RightHand", `hand.${s.toUpperCase()}`],
  thigh: (s) => [`thigh_${s}`, s === "l" ? "LeftUpLeg" : "RightUpLeg", `thigh.${s.toUpperCase()}`],
  thigh_twist: (s) => [`thigh_twist_${s}`, `thigh.${s.toUpperCase()}.001`],
  calf: (s) => [`calf_${s}`, s === "l" ? "LeftLeg" : "RightLeg", `shin.${s.toUpperCase()}`],
  calf_twist: (s) => [`calf_twist_${s}`, `shin.${s.toUpperCase()}.001`],
  foot: (s) => [`foot_${s}`, s === "l" ? "LeftFoot" : "RightFoot", `foot.${s.toUpperCase()}`],
  ball: (s) => [`ball_${s}`, s === "l" ? "LeftToeBase" : "RightToeBase", `toe.${s.toUpperCase()}`],
  knee_helper: (s) => [`knee_helper_${s}`],
  elbow_helper: (s) => [`elbow_helper_${s}`],
  shoulder_helper: (s) => [`shoulder_helper_${s}`],
  hip_helper: (s) => [`hip_helper_${s}`],
  // Fingers: the canonical names; the old Quanny rig has one two-joint block for the four fingers.
  ...Object.fromEntries((["index", "middle", "ring", "pinky", "thumb"] as const).flatMap((f) => ([1, 2, 3] as const).map((n) => [
    `${f}_0${n}`, (s: Side) => [`${f}_0${n}_${s}`,
      ...(f === "index" && n < 3 ? [`${s === "l" ? "Left" : "Right"}HandFingers${n}`] : []),
      ...(f === "thumb" && n < 3 ? [`${s === "l" ? "Left" : "Right"}HandThumb${n}`] : [])],
  ]))),
};
const CENTRE_ALIASES: Record<string, string[]> = {
  pelvis: ["pelvis", "Hips", "spine"],
  neck: ["neck_01", "neck", "Neck", "spine.004"],
  head: ["head", "Head", "spine.006"],
};

/** Which role a bone direction points along (its "tip"): the child joint the bone aims at. */
const TIP: Record<string, string> = {
  clavicle: "upperarm", upperarm: "lowerarm", lowerarm: "hand", hand: "middle_01",
  thigh: "calf", calf: "foot", foot: "ball",
  index_01: "index_02", index_02: "index_03", middle_01: "middle_02", middle_02: "middle_03",
  ring_01: "ring_02", ring_02: "ring_03", pinky_01: "pinky_02", pinky_02: "pinky_03", thumb_01: "thumb_02", thumb_02: "thumb_03",
  pelvis: "spine1", spine1: "spine2", spine2: "spine3", spine3: "neck", neck: "head",
};

export type Axis =
  | "bend"                       // hinge: the plane of the parent and this bone (more bend for +deg); falls back to forward
  | "twist"                      // about the bone's own length
  | "curl"                       // a finger joint closing toward the palm
  | { toward: [number, number, number] }   // swing the bone's direction toward this rest-frame direction
  | { aim: [number, number, number] }      // point the bone along this rest-frame direction (deg is ignored), whatever its rest pose
  | { model: [number, number, number] };   // about a fixed rest-frame axis

/**
 * One rotation of a pose. With `total`, a "bend" turn sets the joint's whole bend to `deg` (an A-pose
 * elbow already bent 46° gets 99° more for 145°; a straight T-pose elbow gets all 145°).
 */
export interface Turn { role: string; deg: number; axis: Axis; total?: boolean }

const mirrorVec = ([x, y, z]: [number, number, number]): [number, number, number] => [-x, y, z];
/** The same turn on the other side of the body: directions mirror across the midline, twists reverse. */
export function mirrorTurn(t: Turn): Turn | null {
  const m = /_(l|r)$/.exec(t.role);
  if (!m) return null;
  const role = t.role.replace(/_(l|r)$/, m[1] === "l" ? "_r" : "_l");
  const a = t.axis;
  if (a === "bend" || a === "curl") return { ...t, role };
  if (a === "twist") return { role, deg: -t.deg, axis: a };
  if ("toward" in a) return { role, deg: t.deg, axis: { toward: mirrorVec(a.toward) } };
  if ("aim" in a) return { role, deg: t.deg, axis: { aim: mirrorVec(a.aim) } };
  // An axial vector mirrors to (x, -y, -z).
  return { role, deg: t.deg, axis: { model: [a.model[0], -a.model[1], -a.model[2]] } };
}
/** Left-side turns plus their mirror images; centre turns once. */
export const both = (turns: Turn[]): Turn[] => turns.flatMap((t) => [t, ...(mirrorTurn(t) ? [mirrorTurn(t)!] : [])]);

interface BoneRest { bone: THREE.Bone; pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3;
  /** Rest rotation and head position in the model's frame (the loaded scene root, unscaled). */
  wq: THREE.Quaternion; head: THREE.Vector3 }

export class LabRig {
  readonly bones = new Map<string, THREE.Bone>();
  private rest = new Map<THREE.Bone, BoneRest>();
  private resolved = new Map<string, THREE.Bone | null>();
  /** Bones in parent-before-child order. */
  private order: THREE.Bone[] = [];
  readonly kind: "canonical" | "meshy" | "rigify" | "legacy-quanny" | "unknown";

  constructor(readonly model: THREE.Object3D) {
    model.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    model.traverse((o) => {
      if (!(o as THREE.Bone).isBone) return;
      const b = o as THREE.Bone;
      if (!this.bones.has(b.name)) this.bones.set(b.name, b);
      m.multiplyMatrices(inv, b.matrixWorld).decompose(p, q, s);
      this.rest.set(b, { bone: b, pos: b.position.clone(), quat: b.quaternion.clone(), scale: b.scale.clone(), wq: q.clone(), head: p.clone() });
      this.order.push(b);
    });
    this.kind = this.bones.has("spine_01") ? "canonical" : this.bones.has("Spine02") ? "meshy"
      : this.bones.has("spine.001") || this.bones.has("spine001") ? "rigify" : this.bones.has("Spine1") ? "legacy-quanny" : "unknown";
  }

  /** The bone playing this role, or null if the rig has none. */
  role(name: string): THREE.Bone | null {
    if (this.resolved.has(name)) return this.resolved.get(name)!;
    let found: THREE.Bone | null = null;
    const m = /^(.*)_(l|r)$/.exec(name);
    if (m && LIMB_ALIASES[m[1]]) found = sanitized(LIMB_ALIASES[m[1]](m[2] as Side)).map((n) => this.bones.get(n)).find(Boolean) ?? null;
    else if (CENTRE_ALIASES[name]) found = sanitized(CENTRE_ALIASES[name]).map((n) => this.bones.get(n)).find(Boolean) ?? null;
    else if (/^spine[123]$/.test(name)) found = this.spineChain()[+name.slice(5) - 1] ?? null;
    this.resolved.set(name, found);
    return found;
  }

  /** spine1..3 found by structure: the bones between the pelvis and the neck (names differ by rig). */
  private spineChain(): THREE.Bone[] {
    const pelvis = this.role("pelvis"), neck = this.role("neck");
    if (!pelvis || !neck) return [];
    const chain: THREE.Bone[] = [];
    for (let b = neck.parent; b && b !== pelvis; b = b.parent) if ((b as THREE.Bone).isBone) chain.unshift(b as THREE.Bone);
    if (chain.length <= 3) return chain;
    // More than three (rare): first, middle, last.
    return [chain[0], chain[Math.floor(chain.length / 2)], chain[chain.length - 1]];
  }

  has(role: string) { return !!this.role(role); }
  /** The major joints every rig has some version of (for frame-to-frame pop checks). */
  coreBones(): THREE.Bone[] {
    const roles = ["pelvis", "spine1", "spine2", "spine3", "neck", "head",
      ...["clavicle", "upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "ball"].flatMap((r) => [`${r}_l`, `${r}_r`])];
    return [...new Set(roles.map((r) => this.role(r)).filter((b): b is THREE.Bone => !!b))];
  }
  /** Rest head of a bone in the model frame. */
  restHead(b: THREE.Bone) { return this.rest.get(b)!.head; }
  restOf(b: THREE.Bone) { return this.rest.get(b)!; }

  /** Rest-frame unit direction a role's bone points along (toward its tip joint, else away from its parent). */
  direction(role: string): THREE.Vector3 {
    const b = this.role(role)!;
    const base = role.replace(/_(l|r)$/, "");
    const side = role.endsWith("_l") ? "_l" : role.endsWith("_r") ? "_r" : "";
    const tipRole = TIP[base] ? `${TIP[base]}${TIP[base].startsWith("spine") || ["neck", "head"].includes(TIP[base]) ? "" : side}` : "";
    let tip = tipRole ? this.role(tipRole) : null;
    if (!tip && base === "hand") tip = this.role(`index_01${side}`);
    const h = this.restHead(b);
    if (tip && tip !== b) {
      const d = this.restHead(tip).clone().sub(h);
      if (d.lengthSq() > 1e-8) return d.normalize();
    }
    const parent = b.parent as THREE.Bone | null;
    if (parent?.isBone) {
      const d = h.clone().sub(this.restHead(parent));
      if (d.lengthSq() > 1e-8) return d.normalize();
    }
    return new THREE.Vector3(0, 1, 0);
  }

  /**
   * Rest-frame direction the palm faces. A relaxed rest hand is slightly curled, so the middle finger's
   * tip sits off the line of its knuckle toward the palm; that offset gives the side. Null without fingers.
   */
  palm(side: Side): THREE.Vector3 | null {
    const hand = this.role(`hand_${side}`), k1 = this.role(`middle_01_${side}`), k3 = this.role(`middle_03_${side}`);
    if (!hand || !k1 || !k3) return null;
    const along = this.restHead(k1).clone().sub(this.restHead(hand)).normalize();
    const off = this.restHead(k3).clone().sub(this.restHead(k1));
    off.addScaledVector(along, -off.dot(along));
    return off.length() > 0.002 ? off.normalize() : null;
  }

  /** The angle a turn actually applies at full strength (resolves `aim` and `total`). */
  degreesOf(t: Turn): number {
    const a = t.axis;
    if (typeof a === "object" && "aim" in a) return THREE.MathUtils.radToDeg(this.direction(t.role).angleTo(new THREE.Vector3(...a.aim).normalize()));
    if (a === "bend" && t.total) return t.deg - this.restBend(t.role);
    return t.deg;
  }
  /** A joint's bend at rest: the angle between its parent limb and itself (0 for a straight limb). */
  restBend(role: string): number {
    const base = role.replace(/_(l|r)$/, ""), side = role.slice(base.length);
    const parentBase = Object.keys(TIP).find((k) => TIP[k] === base);
    if (!parentBase || !this.role(`${parentBase}${side}`)) return 0;
    return THREE.MathUtils.radToDeg(this.direction(`${parentBase}${side}`).angleTo(this.direction(role)));
  }

  /** Every bone back to its loaded rest transform. */
  reset() {
    for (const r of this.rest.values()) { r.bone.position.copy(r.pos); r.bone.quaternion.copy(r.quat); r.bone.scale.copy(r.scale); }
  }

  /** The rest-frame rotation axis of a turn, or null when the rig lacks what it needs. */
  axisOf(t: Turn): THREE.Vector3 | null {
    const b = this.role(t.role);
    if (!b) return null;
    const d = this.direction(t.role);
    const a = t.axis;
    if (a === "twist") return d;
    if (a === "curl") {
      const palm = this.palm(t.role.endsWith("_r") ? "r" : "l");
      if (!palm) return null;
      const n = d.clone().cross(palm);
      return n.lengthSq() > 1e-6 ? n.normalize() : null;
    }
    if (a === "bend") {
      // The parent limb's direction (the role whose tip is this one), else straight forward.
      const base = t.role.replace(/_(l|r)$/, ""), side = t.role.slice(base.length);
      const parentBase = Object.keys(TIP).find((k) => TIP[k] === base);
      const pr = parentBase ? `${parentBase}${parentBase.startsWith("spine") || parentBase === "pelvis" || parentBase === "neck" ? "" : side}` : "";
      if (pr && this.role(pr)) {
        const u = this.direction(pr), n = u.clone().cross(d);
        if (n.length() > 0.17) return n.normalize();   // more than ~10° of rest bend: that plane is the hinge
      }
      // Straight at rest: bend toward the front (knees are given with "toward" instead).
      const n = d.clone().cross(new THREE.Vector3(0, 0, 1));
      return n.lengthSq() > 1e-6 ? n.normalize() : new THREE.Vector3(1, 0, 0);
    }
    if ("toward" in a || "aim" in a) {
      const n = d.clone().cross(new THREE.Vector3(...("toward" in a ? a.toward : a.aim)).normalize());
      return n.lengthSq() > 1e-6 ? n.normalize() : null;
    }
    return new THREE.Vector3(...a.model).normalize();
  }

  /**
   * Rest pose plus these turns, each scaled by `w` (0 = rest, 1 = full). Returns the roles that couldn't
   * be posed on this rig.
   */
  pose(turns: Turn[], w: number): string[] {
    this.reset();
    const missing: string[] = [];
    const byBone = new Map<THREE.Bone, THREE.Quaternion>();
    const r = new THREE.Quaternion(), d = new THREE.Quaternion();
    for (const t of turns) {
      const b = this.role(t.role), axis = b ? this.axisOf(t) : null;
      if (!b || !axis) { missing.push(t.role); continue; }
      const wq = this.rest.get(b)!.wq;
      r.setFromAxisAngle(axis, THREE.MathUtils.degToRad(this.degreesOf(t) * w));
      // Local delta that equals the rest-frame turn about the joint: wq⁻¹ · R · wq.
      d.copy(wq).invert().multiply(r).multiply(wq);
      const acc = byBone.get(b) ?? new THREE.Quaternion();
      acc.multiply(d);
      byBone.set(b, acc);
    }
    for (const b of this.order) { const acc = byBone.get(b); if (acc) b.quaternion.multiply(acc); }
    return [...new Set(missing)];
  }
}
