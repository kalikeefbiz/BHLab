/**
 * KINESIS — Procedural Sculpted Anatomical Human Rig (Three.js)
 *
 * Built completely from scratch using parametric anatomical lofting (non-circular
 * biological cross-sections for ribcage, quads, calves, deltoids, forearms, cranium),
 * live muscular bulge deformation, Verlet secondary hair/straps, and a toggleable
 * Biomechanics X-Ray / Muscle Recruitment Heatmap overlay.
 */

import * as THREE from "three";
import { KinesisEngine } from "./engine";
import { MuscleGroupId } from "./muscles";
import { BONE_DEFS, BoneId } from "./skeleton";

interface LoftRing {
  y: number;
  rx: number; // half-width (+X / -X)
  rzFront: number; // +Z anterior radius
  rzBack: number; // -Z posterior radius
  zOffset?: number;
  xOffset?: number;
}

/**
 * Build a smooth, closed anatomical loft geometry along Y with independent
 * anterior/posterior depth profiles (essential for realistic calves, quads, chest, head).
 */
function buildAnatomicalLoft(rings: LoftRing[], radialSegs = 20): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    const v = r / Math.max(1, rings.length - 1);
    const zOff = ring.zOffset ?? 0;
    const xOff = ring.xOffset ?? 0;

    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const rz = sinT >= 0 ? ring.rzFront : ring.rzBack;
      const x = xOff + cosT * ring.rx;
      const z = zOff + sinT * rz;
      positions.push(x, ring.y, z);
      uvs.push(u, v);
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createMicroFabricTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = "#949494";
    for (let y = 0; y < 128; y += 4) {
      for (let x = (y % 8 === 0 ? 0 : 2); x < 128; x += 4) {
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

interface MuscleMeshBinding {
  muscle: MuscleGroupId;
  mesh: THREE.Mesh;
  baseScale: THREE.Vector3;
  bulgeAxis: THREE.Vector3;
  material: THREE.MeshStandardMaterial;
}

interface SecondaryStrandVisual {
  chainIndex: number;
  segments: THREE.Mesh[];
}

export class KinesisCharacterMesh {
  readonly group = new THREE.Group();
  readonly boneGroups = {} as Record<BoneId, THREE.Group>;
  readonly hitMeshes: THREE.Object3D[] = [];

  private readonly muscleBindings: MuscleMeshBinding[] = [];
  private readonly outerMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly xraySkeletonGroup = new THREE.Group();
  private readonly xrayBoneLines: { boneId: BoneId; parentId: BoneId; mesh: THREE.Mesh }[] = [];
  private readonly xrayJointSpheres = {} as Record<BoneId, THREE.Mesh>;
  private readonly secondaryVisuals: SecondaryStrandVisual[] = [];

  private xrayEnabled = false;
  private readonly tempColor = new THREE.Color();
  private readonly restMuscleColor = new THREE.Color(0x2a3342);
  private readonly midMuscleColor = new THREE.Color(0xf59e0b);
  private readonly peakMuscleColor = new THREE.Color(0xef4444);

  constructor() {
    this.group.name = "KinesisHuman";

    const fabricBump = createMicroFabricTexture();

    // Studio-grade PBR materials
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xc99679,
      roughness: 0.56,
      metalness: 0.04,
    });
    const suitPrimaryMat = new THREE.MeshStandardMaterial({
      color: 0x1e242d,
      roughness: 0.62,
      metalness: 0.14,
      bumpMap: fabricBump,
      bumpScale: 0.004,
    });
    const suitSecondaryMat = new THREE.MeshStandardMaterial({
      color: 0x2c3442,
      roughness: 0.48,
      metalness: 0.22,
    });
    const trouserMat = new THREE.MeshStandardMaterial({
      color: 0x171b22,
      roughness: 0.72,
      metalness: 0.08,
      bumpMap: fabricBump,
      bumpScale: 0.005,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.35,
      metalness: 0.55,
      emissive: 0x5c3400,
      emissiveIntensity: 0.35,
    });
    const bootMat = new THREE.MeshStandardMaterial({
      color: 0x121418,
      roughness: 0.58,
      metalness: 0.18,
    });
    const soleMat = new THREE.MeshStandardMaterial({
      color: 0x3b4250,
      roughness: 0.85,
      metalness: 0.05,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: 0x181412,
      roughness: 0.78,
      metalness: 0.08,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0x0d1016,
      roughness: 0.1,
      metalness: 0.2,
    });
    const scleraMat = new THREE.MeshStandardMaterial({
      color: 0xe8e4de,
      roughness: 0.22,
      metalness: 0.02,
    });

    this.outerMaterials.push(skinMat, suitPrimaryMat, suitSecondaryMat, trouserMat, bootMat, soleMat, hairMat);

    // Create transform group for every bone in the 22-bone hierarchy
    for (const def of BONE_DEFS) {
      const g = new THREE.Group();
      g.name = `bone_${def.id}`;
      this.boneGroups[def.id] = g;
      this.group.add(g);
    }

    const addPart = (
      boneId: BoneId,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      pos: [number, number, number] = [0, 0, 0],
      rot: [number, number, number] = [0, 0, 0],
      castShadow = true,
    ): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(pos[0], pos[1], pos[2]);
      m.rotation.set(rot[0], rot[1], rot[2]);
      m.castShadow = castShadow;
      m.receiveShadow = true;
      m.userData.boneId = boneId;
      this.boneGroups[boneId].add(m);
      this.hitMeshes.push(m);
      return m;
    };

    const addMuscleBelly = (
      boneId: BoneId,
      muscle: MuscleGroupId,
      geo: THREE.BufferGeometry,
      pos: [number, number, number],
      baseScale: [number, number, number],
      bulgeAxis: [number, number, number],
      rot: [number, number, number] = [0, 0, 0],
      baseHex = 0x242c38,
    ): THREE.Mesh => {
      const mat = new THREE.MeshStandardMaterial({
        color: baseHex,
        roughness: 0.54,
        metalness: 0.16,
        emissive: 0x000000,
        emissiveIntensity: 0.0,
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(pos[0], pos[1], pos[2]);
      m.rotation.set(rot[0], rot[1], rot[2]);
      m.scale.set(baseScale[0], baseScale[1], baseScale[2]);
      m.castShadow = true;
      m.receiveShadow = true;
      m.userData.boneId = boneId;
      this.boneGroups[boneId].add(m);
      this.hitMeshes.push(m);
      this.muscleBindings.push({
        muscle,
        mesh: m,
        baseScale: new THREE.Vector3(...baseScale),
        bulgeAxis: new THREE.Vector3(...bulgeAxis),
        material: mat,
      });
      return m;
    };

    // -------------------------------------------------------------------------
    // 1. PELVIS & GLUTES
    // -------------------------------------------------------------------------
    const pelvisGeo = buildAnatomicalLoft([
      { y: -0.095, rx: 0.115, rzFront: 0.085, rzBack: 0.105 },
      { y: -0.035, rx: 0.155, rzFront: 0.105, rzBack: 0.128, zOffset: -0.008 },
      { y: 0.045, rx: 0.152, rzFront: 0.105, rzBack: 0.115 },
      { y: 0.115, rx: 0.136, rzFront: 0.096, rzBack: 0.098 },
    ]);
    addPart("pelvis", pelvisGeo, trouserMat);
    // Technical belt with amber studio telemetry buckle
    addPart("pelvis", new THREE.CylinderGeometry(0.145, 0.148, 0.038, 20), suitSecondaryMat, [0, 0.085, 0]);
    addPart("pelvis", new THREE.BoxGeometry(0.065, 0.044, 0.025), accentMat, [0, 0.085, 0.108]);
    // Glute muscle bellies
    const gluteGeo = new THREE.SphereGeometry(0.082, 14, 12);
    addMuscleBelly("pelvis", "glute_l", gluteGeo, [0.068, -0.035, -0.065], [1.0, 1.15, 0.92], [0.12, 0.06, 0.24], [0, 0, 0], 0x1b2029);
    addMuscleBelly("pelvis", "glute_r", gluteGeo, [-0.068, -0.035, -0.065], [1.0, 1.15, 0.92], [0.12, 0.06, 0.24], [0, 0, 0], 0x1b2029);

    // -------------------------------------------------------------------------
    // 2. SPINE, CORE, RIBCAGE & PECTORALS
    // -------------------------------------------------------------------------
    const lumbarGeo = buildAnatomicalLoft([
      { y: -0.02, rx: 0.134, rzFront: 0.095, rzBack: 0.096 },
      { y: 0.075, rx: 0.132, rzFront: 0.098, rzBack: 0.094, zOffset: 0.005 },
      { y: 0.165, rx: 0.144, rzFront: 0.106, rzBack: 0.102 },
    ]);
    addPart("spine_lumbar", lumbarGeo, suitPrimaryMat);
    addMuscleBelly(
      "spine_lumbar",
      "core",
      new THREE.SphereGeometry(0.09, 14, 12),
      [0, 0.075, 0.038],
      [1.22, 1.12, 0.78],
      [0.14, 0.06, 0.22],
      [0, 0, 0],
      0x232b36,
    );

    const thoracicGeo = buildAnatomicalLoft([
      { y: -0.015, rx: 0.145, rzFront: 0.106, rzBack: 0.102 },
      { y: 0.08, rx: 0.166, rzFront: 0.122, rzBack: 0.114, zOffset: 0.006 },
      { y: 0.17, rx: 0.184, rzFront: 0.128, rzBack: 0.118, zOffset: 0.006 },
    ]);
    addPart("spine_thoracic", thoracicGeo, suitPrimaryMat);

    const chestGeo = buildAnatomicalLoft([
      { y: -0.02, rx: 0.182, rzFront: 0.126, rzBack: 0.118 },
      { y: 0.065, rx: 0.192, rzFront: 0.132, rzBack: 0.116, zOffset: 0.008 },
      { y: 0.135, rx: 0.148, rzFront: 0.095, rzBack: 0.096 },
      { y: 0.165, rx: 0.078, rzFront: 0.068, rzBack: 0.072 },
    ]);
    addPart("chest", chestGeo, suitPrimaryMat);
    // Sternum / chest breathing & pectoral expansion
    addMuscleBelly(
      "chest",
      "chest_breath",
      new THREE.SphereGeometry(0.11, 16, 12),
      [0, 0.055, 0.048],
      [1.52, 0.85, 0.82],
      [0.08, 0.08, 0.28],
      [0, 0, 0],
      0x27303e,
    );
    // Trapezius / upper back ridge
    addMuscleBelly(
      "chest",
      "trapezius",
      new THREE.SphereGeometry(0.088, 14, 10),
      [0, 0.125, -0.032],
      [1.75, 0.72, 0.85],
      [0.12, 0.22, 0.16],
      [0, 0, 0],
      0x252e3b,
    );
    // Studio dorsal spine telemetry strip
    addPart("chest", new THREE.BoxGeometry(0.024, 0.13, 0.016), accentMat, [0, 0.05, -0.122]);

    // -------------------------------------------------------------------------
    // 3. NECK & SCULPTED ANATOMICAL HEAD
    // -------------------------------------------------------------------------
    const neckGeo = buildAnatomicalLoft([
      { y: -0.02, rx: 0.062, rzFront: 0.062, rzBack: 0.064 },
      { y: 0.045, rx: 0.054, rzFront: 0.055, rzBack: 0.058 },
      { y: 0.105, rx: 0.056, rzFront: 0.058, rzBack: 0.062 },
    ]);
    addPart("neck", neckGeo, skinMat);
    // Collar ring
    addPart("neck", new THREE.TorusGeometry(0.065, 0.014, 10, 20), suitSecondaryMat, [0, 0.005, 0], [Math.PI / 2, 0, 0]);

    // Sculpted Cranium & Jaw
    const headGeo = buildAnatomicalLoft([
      { y: 0.0, rx: 0.048, rzFront: 0.062, rzBack: 0.054, zOffset: 0.012 }, // chin/jaw base
      { y: 0.045, rx: 0.068, rzFront: 0.088, rzBack: 0.072, zOffset: 0.012 }, // mandible
      { y: 0.095, rx: 0.078, rzFront: 0.096, rzBack: 0.092, zOffset: 0.006 }, // cheekbones
      { y: 0.145, rx: 0.082, rzFront: 0.095, rzBack: 0.102, zOffset: 0.0 }, // brow / temples
      { y: 0.195, rx: 0.074, rzFront: 0.082, rzBack: 0.092, zOffset: -0.006 }, // crown
      { y: 0.222, rx: 0.032, rzFront: 0.035, rzBack: 0.042, zOffset: -0.008 }, // apex
    ], 22);
    addPart("head", headGeo, skinMat);

    // Sculpted nose bridge, brow ridge, ears, eyes
    addPart("head", new THREE.ConeGeometry(0.016, 0.042, 8), skinMat, [0, 0.098, 0.102], [0.35, 0, 0], false);
    addPart("head", new THREE.SphereGeometry(0.018, 10, 8), skinMat, [0.079, 0.105, -0.005], [0, 0, 0], false);
    addPart("head", new THREE.SphereGeometry(0.018, 10, 8), skinMat, [-0.079, 0.105, -0.005], [0, 0, 0], false);
    // Eyes
    addPart("head", new THREE.SphereGeometry(0.013, 10, 8), scleraMat, [0.029, 0.122, 0.086], [0, 0, 0], false);
    addPart("head", new THREE.SphereGeometry(0.013, 10, 8), scleraMat, [-0.029, 0.122, 0.086], [0, 0, 0], false);
    addPart("head", new THREE.SphereGeometry(0.007, 8, 8), eyeMat, [0.029, 0.122, 0.096], [0, 0, 0], false);
    addPart("head", new THREE.SphereGeometry(0.007, 8, 8), eyeMat, [-0.029, 0.122, 0.096], [0, 0, 0], false);
    // Sculpted layered hair cap cleanly enveloping the cranium
    const hairCapGeo = new THREE.SphereGeometry(0.102, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56);
    hairCapGeo.scale(0.87, 1.0, 1.08);
    addPart("head", hairCapGeo, hairMat, [0, 0.132, -0.006], [-0.18, 0, 0]);

    // -------------------------------------------------------------------------
    // 4. ARMS (CLAVICLE, DELTOIDS, BICEPS, FOREARMS, ARTICULATED HANDS)
    // -------------------------------------------------------------------------
    const upperArmGeo = buildAnatomicalLoft([
      { y: 0.01, rx: 0.056, rzFront: 0.058, rzBack: 0.056 },
      { y: -0.08, rx: 0.052, rzFront: 0.058, rzBack: 0.054 },
      { y: -0.18, rx: 0.048, rzFront: 0.054, rzBack: 0.052 },
      { y: -0.30, rx: 0.042, rzFront: 0.044, rzBack: 0.044 },
    ]);
    const forearmGeo = buildAnatomicalLoft([
      { y: 0.01, rx: 0.044, rzFront: 0.046, rzBack: 0.044 },
      { y: -0.08, rx: 0.042, rzFront: 0.044, rzBack: 0.042 },
      { y: -0.19, rx: 0.032, rzFront: 0.032, rzBack: 0.032 },
      { y: -0.27, rx: 0.028, rzFront: 0.024, rzBack: 0.024 },
    ]);

    for (const side of ["l", "r"] as const) {
      const sign = side === "l" ? 1 : -1;
      const clavId: BoneId = side === "l" ? "clavicle_l" : "clavicle_r";
      const upperId: BoneId = side === "l" ? "upper_arm_l" : "upper_arm_r";
      const foreId: BoneId = side === "l" ? "forearm_l" : "forearm_r";
      const handId: BoneId = side === "l" ? "hand_l" : "hand_r";
      const deltMuscle: MuscleGroupId = side === "l" ? "deltoid_l" : "deltoid_r";
      const bicepMuscle: MuscleGroupId = side === "l" ? "bicep_l" : "bicep_r";

      // Clavicle bridge
      addPart(clavId, new THREE.CapsuleGeometry(0.038, 0.11, 6, 12), suitPrimaryMat, [sign * 0.072, 0, 0], [0, 0, Math.PI / 2]);

      // Deltoid cap (live muscle!)
      addMuscleBelly(
        upperId,
        deltMuscle,
        new THREE.SphereGeometry(0.062, 14, 12),
        [sign * 0.008, -0.015, 0],
        [1.06, 1.18, 1.05],
        [0.24, 0.12, 0.2],
        [0, 0, 0],
        0x26303d,
      );
      addPart(upperId, upperArmGeo, suitPrimaryMat);
      // Bicep belly (live muscle!)
      addMuscleBelly(
        upperId,
        bicepMuscle,
        new THREE.SphereGeometry(0.044, 12, 10),
        [0, -0.145, 0.022],
        [0.95, 1.75, 0.95],
        [0.18, 0.05, 0.34],
        [0, 0, 0],
        0x2a3444,
      );
      // Elbow pad + motion marker
      addPart(foreId, new THREE.SphereGeometry(0.043, 12, 10), suitSecondaryMat, [0, 0, -0.006]);
      addPart(foreId, forearmGeo, skinMat);
      // Technical wrist cuff
      addPart(foreId, new THREE.CylinderGeometry(0.031, 0.033, 0.055, 14), suitSecondaryMat, [0, -0.23, 0]);
      addPart(foreId, new THREE.BoxGeometry(0.014, 0.03, 0.014), accentMat, [sign * 0.031, -0.23, 0]);

      // Sculpted palm + thumb + curled fingers
      addPart(handId, new THREE.BoxGeometry(0.042, 0.088, 0.072), skinMat, [0, -0.044, 0.008]);
      addPart(handId, new THREE.CapsuleGeometry(0.011, 0.036, 4, 8), skinMat, [0, -0.04, 0.048], [0.45, 0, 0]);
      addPart(handId, new THREE.BoxGeometry(0.036, 0.072, 0.062), skinMat, [-sign * 0.008, -0.112, 0.012], [0, 0, -sign * 0.18]);
    }

    // -------------------------------------------------------------------------
    // 5. LEGS (THIGHS, QUADS, HAMSTRINGS, KNEES, CALVES, ATHLETIC BOOTS)
    // -------------------------------------------------------------------------
    const thighGeo = buildAnatomicalLoft([
      { y: 0.01, rx: 0.088, rzFront: 0.094, rzBack: 0.092 },
      { y: -0.12, rx: 0.082, rzFront: 0.094, rzBack: 0.086, zOffset: 0.004 },
      { y: -0.28, rx: 0.068, rzFront: 0.074, rzBack: 0.068 },
      { y: -0.435, rx: 0.056, rzFront: 0.058, rzBack: 0.055 },
    ]);
    const shinGeo = buildAnatomicalLoft([
      { y: 0.01, rx: 0.056, rzFront: 0.056, rzBack: 0.056 },
      { y: -0.12, rx: 0.058, rzFront: 0.052, rzBack: 0.072, zOffset: -0.008 }, // gastrocnemius bulge
      { y: -0.28, rx: 0.042, rzFront: 0.042, rzBack: 0.046 },
      { y: -0.42, rx: 0.036, rzFront: 0.040, rzBack: 0.038 },
    ]);

    for (const side of ["l", "r"] as const) {
      const thighId: BoneId = side === "l" ? "thigh_l" : "thigh_r";
      const shinId: BoneId = side === "l" ? "shin_l" : "shin_r";
      const footId: BoneId = side === "l" ? "foot_l" : "foot_r";
      const toeId: BoneId = side === "l" ? "toe_l" : "toe_r";

      const quadM: MuscleGroupId = side === "l" ? "quad_l" : "quad_r";
      const hamM: MuscleGroupId = side === "l" ? "hamstring_l" : "hamstring_r";
      const calfM: MuscleGroupId = side === "l" ? "calf_l" : "calf_r";

      addPart(thighId, thighGeo, trouserMat);
      addMuscleBelly(thighId, quadM, new THREE.SphereGeometry(0.066, 14, 12), [0, -0.17, 0.038], [1.08, 2.25, 0.9], [0.16, 0.04, 0.34], [0, 0, 0], 0x1e242e);
      addMuscleBelly(thighId, hamM, new THREE.SphereGeometry(0.058, 12, 10), [0, -0.19, -0.034], [1.02, 2.1, 0.88], [0.14, 0.04, 0.28], [0, 0, 0], 0x1a2029);

      // Articulated knee cap + studio marker
      addPart(shinId, new THREE.SphereGeometry(0.057, 12, 10), suitSecondaryMat, [0, 0.0, 0.012]);
      addPart(shinId, new THREE.BoxGeometry(0.022, 0.022, 0.012), accentMat, [0, 0.0, 0.066]);
      addPart(shinId, shinGeo, trouserMat);
      addMuscleBelly(shinId, calfM, new THREE.SphereGeometry(0.052, 12, 10), [0, -0.145, -0.032], [1.02, 1.95, 0.96], [0.16, 0.04, 0.34], [0, 0, 0], 0x1f2630);

      // Sculpted athletic boot (heel/midfoot + sole)
      addPart(footId, new THREE.BoxGeometry(0.094, 0.078, 0.165), bootMat, [0, -0.022, 0.045]);
      addPart(footId, new THREE.BoxGeometry(0.10, 0.024, 0.172), soleMat, [0, -0.052, 0.045]);
      // Articulated toe box
      addPart(toeId, new THREE.BoxGeometry(0.088, 0.048, 0.09), bootMat, [0, 0.008, 0.032]);
      addPart(toeId, new THREE.BoxGeometry(0.094, 0.02, 0.095), soleMat, [0, -0.012, 0.032]);
    }

    // -------------------------------------------------------------------------
    // 6. X-RAY INTERNAL SKELETON OVERLAY (Visible when X-Ray toggled on)
    // -------------------------------------------------------------------------
    const xrayBoneMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, depthTest: false });
    const xrayJointMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.95, depthTest: false });
    const cylGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 8);
    const jGeo = new THREE.SphereGeometry(0.022, 10, 8);

    for (const def of BONE_DEFS) {
      const js = new THREE.Mesh(jGeo, xrayJointMat);
      js.renderOrder = 20;
      this.xrayJointSpheres[def.id] = js;
      this.xraySkeletonGroup.add(js);

      if (def.parent) {
        const line = new THREE.Mesh(cylGeo, xrayBoneMat);
        line.renderOrder = 19;
        this.xrayBoneLines.push({ boneId: def.id, parentId: def.parent, mesh: line });
        this.xraySkeletonGroup.add(line);
      }
    }
    this.xraySkeletonGroup.visible = false;
    this.group.add(this.xraySkeletonGroup);

    // -------------------------------------------------------------------------
    // 7. VERLET SECONDARY VISUALS (Hair tail + twin waist straps)
    // -------------------------------------------------------------------------
    const strapMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.55, metalness: 0.2 });
    const chainConfigs: { idx: number; segs: number; radius: number; mat: THREE.Material }[] = [
      { idx: 0, segs: 4, radius: 0.026, mat: hairMat },
      { idx: 1, segs: 4, radius: 0.013, mat: strapMat },
      { idx: 2, segs: 4, radius: 0.013, mat: strapMat },
    ];
    for (const cfg of chainConfigs) {
      const segs: THREE.Mesh[] = [];
      for (let i = 0; i < cfg.segs; i++) {
        const taper = 1 - i * 0.16;
        const m = new THREE.Mesh(
          new THREE.CylinderGeometry(cfg.radius * taper, cfg.radius * Math.max(0.4, taper - 0.14), 1, 8),
          cfg.mat,
        );
        m.castShadow = true;
        this.group.add(m);
        segs.push(m);
      }
      this.secondaryVisuals.push({ chainIndex: cfg.idx, segments: segs });
    }
  }

  setXRayMode(enabled: boolean): void {
    this.xrayEnabled = enabled;
    this.xraySkeletonGroup.visible = enabled;
    for (const mat of this.outerMaterials) {
      mat.transparent = enabled;
      mat.opacity = enabled ? 0.24 : 1.0;
      mat.depthWrite = !enabled;
      mat.needsUpdate = true;
    }
  }

  sync(engine: KinesisEngine): void {
    const tfs = engine.worldTransforms;

    // 1. Sync all 22 bone groups
    for (const def of BONE_DEFS) {
      const tf = tfs[def.id];
      const g = this.boneGroups[def.id];
      g.position.set(tf.pos.x, tf.pos.y, tf.pos.z);
      g.quaternion.set(tf.rot.x, tf.rot.y, tf.rot.z, tf.rot.w);
    }

    // 2. Live muscular deformation & optional X-Ray thermal recruitment heatmap
    for (const b of this.muscleBindings) {
      const act = engine.muscles[b.muscle];
      b.mesh.scale.set(
        b.baseScale.x * (1 + act * b.bulgeAxis.x),
        b.baseScale.y * (1 + act * b.bulgeAxis.y),
        b.baseScale.z * (1 + act * b.bulgeAxis.z),
      );

      if (this.xrayEnabled) {
        if (act < 0.5) {
          this.tempColor.lerpColors(this.restMuscleColor, this.midMuscleColor, act * 2);
        } else {
          this.tempColor.lerpColors(this.midMuscleColor, this.peakMuscleColor, (act - 0.5) * 2);
        }
        b.material.color.copy(this.tempColor);
        b.material.emissive.copy(this.tempColor);
        b.material.emissiveIntensity = 0.25 + act * 1.15;
        b.material.transparent = true;
        b.material.opacity = 0.78;
      } else {
        b.material.color.setHex(0x232b36);
        b.material.emissive.setHex(0x000000);
        b.material.emissiveIntensity = 0;
        b.material.transparent = false;
        b.material.opacity = 1.0;
      }
    }

    // 3. Sync X-Ray internal skeleton
    if (this.xrayEnabled) {
      const up = new THREE.Vector3(0, 1, 0);
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const dir = new THREE.Vector3();

      for (const def of BONE_DEFS) {
        const tf = tfs[def.id];
        this.xrayJointSpheres[def.id].position.set(tf.pos.x, tf.pos.y, tf.pos.z);
      }
      for (const line of this.xrayBoneLines) {
        const p = tfs[line.parentId].pos;
        const c = tfs[line.boneId].pos;
        a.set(p.x, p.y, p.z);
        b.set(c.x, c.y, c.z);
        dir.subVectors(b, a);
        const len = dir.length();
        line.mesh.position.addVectors(a, b).multiplyScalar(0.5);
        line.mesh.scale.set(1, Math.max(0.001, len), 1);
        if (len > 1e-4) {
          line.mesh.quaternion.setFromUnitVectors(up, dir.normalize());
        }
      }
    }

    // 4. Sync Verlet secondary strands (hair & straps)
    const upVec = new THREE.Vector3(0, 1, 0);
    const pA = new THREE.Vector3();
    const pB = new THREE.Vector3();
    const segDir = new THREE.Vector3();
    for (const vis of this.secondaryVisuals) {
      const chain = engine.secondaryChains[vis.chainIndex];
      if (!chain) continue;
      for (let i = 0; i < vis.segments.length; i++) {
        const na = chain.nodes[i].pos;
        const nb = chain.nodes[i + 1].pos;
        pA.set(na.x, na.y, na.z);
        pB.set(nb.x, nb.y, nb.z);
        segDir.subVectors(pB, pA);
        const len = segDir.length();
        const mesh = vis.segments[i];
        mesh.position.addVectors(pA, pB).multiplyScalar(0.5);
        mesh.scale.set(1, Math.max(0.001, len), 1);
        if (len > 1e-4) {
          mesh.quaternion.setFromUnitVectors(upVec, segDir.normalize());
        }
      }
    }
  }
}
