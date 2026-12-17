// Somatic character runtime: one object that owns a physical body, its motor controller and its rendered
// skin, and keeps them in step. Engines integrate a character by calling step() at a fixed rate and sync()
// once per rendered frame. Physique changes rebuild the skeleton and re-sculpt the skin off the main thread.

import * as THREE from "three";
import { Q, V3, approach, clamp } from "./math";
import { DEFAULT_PHYSIQUE, Physique, SEGMENTS, Skeleton } from "./body";
import { World } from "./physics/xpbd";
import { Intent, MotorController } from "./motor/controller";
import { BodyMeshData, bodyGeometry, makeBones, skinMaterial, SkinUniforms } from "./skin/mesh";
import { MUSCLES } from "./skin/anatomy";

type Builder = (p: Physique, onProgress: (f: number) => void) => Promise<BodyMeshData>;

/** Typical peak drive torques used to normalise effort into muscle activation (N·m, 75 kg adult). */
const EFFORT_REF: Record<string, number> = {
  hipL: 160, hipR: 160, kneeL: 170, kneeR: 170, ankleL: 110, ankleR: 110, lumbar: 140, thoracic: 120, neck: 18,
  shoulderL: 45, shoulderR: 45, elbowL: 28, elbowR: 28, wristL: 6, wristR: 6,
};

export class SomaticCharacter {
  sk: Skeleton;
  ctrl: MotorController;
  readonly group = new THREE.Group();
  mesh: THREE.SkinnedMesh | null = null;
  private bones: THREE.Bone[] = [];
  uniforms: SkinUniforms | null = null;
  private act = new Float32Array(MUSCLES.length);
  private jig = new V3(); private jigV = new V3(); private lastChestVel = new V3(); private lastPelvisVel = new V3();
  private eyes: THREE.Group[] = [];
  private headBone: THREE.Bone | null = null;
  building = false;
  physique: Physique;

  constructor(public world: World, physique: Physique = DEFAULT_PHYSIQUE, private builder: Builder) {
    this.physique = { ...physique };
    this.sk = new Skeleton(world, this.physique);
    this.ctrl = new MotorController(world, this.sk);
  }

  /** Sculpt and bind the skin for the current physique. */
  async buildSkin(onProgress: (f: number) => void = () => {}) {
    this.building = true;
    const data = await this.builder(this.physique, onProgress);
    this.attachSkin(data);
    this.building = false;
  }

  private attachSkin(data: BodyMeshData) {
    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh.geometry.dispose();
      (this.mesh.material as THREE.Material).dispose();
      for (const e of this.eyes) e.parent?.remove(e);
    }
    const { root, bones, skeleton } = makeBones(this.sk);
    root.updateMatrixWorld(true);
    skeleton.calculateInverses();
    const { material, uniforms } = skinMaterial(this.physique.fat);
    const mesh = new THREE.SkinnedMesh(bodyGeometry(data), material);
    mesh.add(root);
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.mesh = mesh; this.bones = bones; this.uniforms = uniforms;
    this.headBone = bones[SEGMENTS.indexOf("head")];
    this.makeEyes();
    this.sync(0);
  }

  private makeEyes() {
    const L = this.sk.lm, s = L.H / 1.8;
    const hb = this.sk.bindPos.head;
    const r = 0.0116 * s;
    const sclera = new THREE.MeshStandardMaterial({ color: 0xcfc6b9, roughness: 0.12 });
    const iris = new THREE.MeshStandardMaterial({ color: 0x3b2a1c, roughness: 0.2 });
    const pupil = new THREE.MeshBasicMaterial({ color: 0x050505 });
    this.eyes = [1, -1].map((sx) => {
      const g = new THREE.Group();
      g.position.set(sx * 0.032 * s - hb.x, 0.928 * L.H - hb.y, 0.063 * s - hb.z);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), sclera);
      const ir = new THREE.Mesh(new THREE.SphereGeometry(r * 0.5, 16, 10), iris);
      ir.position.z = r * 0.86; ir.scale.z = 0.3;
      const pu = new THREE.Mesh(new THREE.SphereGeometry(r * 0.22, 12, 8), pupil);
      pu.position.z = r * 0.93; pu.scale.z = 0.5;
      g.add(ball, ir, pu);
      this.headBone!.add(g);
      return g;
    });
  }

  /** Advance control and physics by one fixed step. */
  step(dt: number, intent: Intent) {
    this.ctrl.update(dt, intent);
    this.world.step(dt);
  }

  /** Copy the simulated body onto the skin and update deformation inputs. Call once per frame. */
  sync(dt: number) {
    if (!this.mesh || !this.uniforms) return;
    for (let i = 0; i < SEGMENTS.length; i++) {
      const b = this.sk.bodies[SEGMENTS[i]], bone = this.bones[i];
      bone.position.set(b.pos.x, b.pos.y, b.pos.z);
      bone.quaternion.set(b.rot.x, b.rot.y, b.rot.z, b.rot.w);
    }
    if (dt <= 0) return;
    // Muscle activation from drive effort and joint flexion, smoothed like real excitation-contraction.
    const J = this.sk.jointBy;
    const e = (n: string) => clamp(J[n].effort / (EFFORT_REF[n] * this.physique.mass / 75), 0, 1.4);
    const flex = (n: string) => { const q = J[n].target; return Math.abs(new Q(q.x, q.y, q.z, q.w).toRotVec(new V3()).x); };
    const grip = this.ctrl.grip ? 1 : 0;
    const target: Record<string, number> = {
      bicepsL: 0.35 * clamp(flex("elbowL") / 2, 0, 1) + 0.8 * e("elbowL"), bicepsR: 0.35 * clamp(flex("elbowR") / 2, 0, 1) + 0.8 * e("elbowR"),
      tricepsL: 0.6 * e("elbowL") + 0.3 * e("shoulderL"), tricepsR: 0.6 * e("elbowR") + 0.3 * e("shoulderR"),
      deltL: e("shoulderL"), deltR: e("shoulderR"), forearmL: e("wristL") * 0.6 + grip * 0.8, forearmR: e("wristR") * 0.6 + grip * 0.8,
      pecL: 0.5 * e("shoulderL"), pecR: 0.5 * e("shoulderR"), abs: e("lumbar") * 0.8 + e("thoracic") * 0.3,
      quadL: e("kneeL"), quadR: e("kneeR"), hamL: 0.6 * e("hipL"), hamR: 0.6 * e("hipR"),
      calfL: e("ankleL"), calfR: e("ankleR"), gluteL: e("hipL") * 0.8, gluteR: e("hipR") * 0.8, trap: 0.5 * e("neck") + 0.25 * (e("shoulderL") + e("shoulderR")),
    };
    const u = this.uniforms.uMuscle.value;
    for (let i = 0; i < MUSCLES.length; i++) {
      const t = clamp(target[MUSCLES[i]] ?? 0, 0, 1) * (0.5 + 0.5 * this.physique.muscle + 0.2);
      this.act[i] += (t - this.act[i]) * approach(t > this.act[i] ? 14 : 5, dt);
      u[i] = this.act[i];
    }
    this.uniforms.uBreath.value = this.ctrl.breath;
    // Soft tissue: a damped spring driven by trunk acceleration, expressed in the chest's frame.
    const chest = this.sk.bodies.chest, pelvis = this.sk.bodies.pelvis;
    const acc = new V3().subVectors(chest.vel, this.lastChestVel).add(new V3().subVectors(pelvis.vel, this.lastPelvisVel)).scale(0.5 / dt);
    this.lastChestVel.copy(chest.vel); this.lastPelvisVel.copy(pelvis.vel);
    acc.applyQInv(chest.rot);
    const k = 180, c = 9;
    const ax = -k * this.jig.x - c * this.jigV.x - acc.x * 0.6, ay = -k * this.jig.y - c * this.jigV.y - acc.y * 0.6, az = -k * this.jig.z - c * this.jigV.z - acc.z * 0.6;
    this.jigV.x += ax * dt; this.jigV.y += ay * dt; this.jigV.z += az * dt;
    this.jig.addScaled(this.jigV, dt);
    const jl = this.jig.len(); if (jl > 0.02) this.jig.scale(0.02 / jl);
    this.uniforms.uJiggle.value.set(this.jig.x, this.jig.y, this.jig.z);
    this.uniforms.uTime.value += dt;
    // Eyes: converge on the gaze point; blink by closing vertically.
    const gaze = this.ctrl.gaze;
    for (const eye of this.eyes) {
      const wp = new THREE.Vector3(); eye.getWorldPosition(wp);
      const dir = new THREE.Vector3(gaze.x - wp.x, gaze.y - wp.y, gaze.z - wp.z).normalize();
      const hq = new THREE.Quaternion(); this.headBone!.getWorldQuaternion(hq);
      const local = dir.applyQuaternion(hq.invert());
      // Limit eye rotation to a plausible range.
      local.z = Math.max(local.z, 0.55); local.normalize();
      eye.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), local);
      eye.scale.y = 1 - 0.9 * Math.min(1, this.ctrl.blink * 1.5);
    }
  }

  /** Replace the physique: rebuild the physical skeleton in place and re-sculpt the skin. */
  async setPhysique(p: Physique, onProgress?: (f: number) => void) {
    const pel = this.sk.bodies.pelvis.pos.clone();
    const heading = this.ctrl.heading;
    this.sk.dispose();
    this.physique = { ...p };
    this.sk = new Skeleton(this.world, this.physique);
    this.ctrl = new MotorController(this.world, this.sk);
    this.ctrl.placeAt(pel.x, pel.z, heading);
    await this.buildSkin(onProgress);
  }

  /** Live strength changes don't need a rebuild. */
  setStrength(s: number) { this.physique.strength = s; this.sk.physique.strength = s; }
}
