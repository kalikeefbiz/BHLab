// Modular Heartwell engineering rig for BH Lab Experimental Lab.
// Loads manifest GLBs, binds tiling PBR materials, simulates dynamic ravine water elevation,
// steam boiler plumes, Aerth extraction flow, purification clarity and physically-gated
// half-submerged turbine blade-water splashes.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { ExperimentalSubject } from "./subject";
import { loadPbrLibrary, type PbrMaterialLibrary } from "./pbr";

export interface HeartwellControlsState {
  waterLevel: number;     // 0..1 (maps to waterRangeM, e.g. -2.95m dry -> +0.15m full)
  steamLoad: number;      // 0..1 (drives boiler firebox, steam plumes & turbine angular velocity)
  extractionRate: number; // 0..1 (drives Aerth H2O glass column flow & drill crown rotation)
  purifyFlow: number;     // 0..1 (drives stage 1->2->3 filtration sight-glasses)
  playing: boolean;
}

export interface HeartwellTelemetry {
  waterElevM: number;
  submersionM: number;
  bladeTipSpeedMs: number;
  splashActive: boolean;
  activeSplashDrops: number;
  aerthIntakeLs: number;
  springOutputLs: number;
  triangles: number;
  partsLoaded: number;
  textureCount: number;
}

interface SplashDrop {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; maxLife: number;
}

interface SteamPuff {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; maxLife: number;
}

export class HeartwellRig {
  readonly root = new THREE.Group();
  readonly subsystems = new Map<string, THREE.Group>();
  private pbr: PbrMaterialLibrary | null = null;
  private crown: THREE.Object3D | null = null;
  private wheels: { obj: THREE.Object3D; dir: number; x: number; y: number; z: number }[] = [];
  private waterMesh: THREE.Mesh | null = null;
  private waterRange: [number, number] = [-2.95, 0.15];
  private wheelCenterY = -0.35;
  private wheelRadius = 2.40;
  private triangles = 0;
  private partsLoaded = 0;

  // Physically-gated blade-water splash system (emits ONLY when blades physically intersect waterY & rotate)
  private readonly maxDrops = 260;
  private drops: SplashDrop[] = [];
  private dropGeo: THREE.BufferGeometry;
  private dropPoints: THREE.Points;
  private dropPos: Float32Array;
  private dropCol: Float32Array;

  // Boiler steam plume system (emits from rear boiler chimney stacks proportional to steamLoad)
  private readonly maxSteam = 120;
  private steam: SteamPuff[] = [];
  private steamGeo: THREE.BufferGeometry;
  private steamPoints: THREE.Points;
  private steamPos: Float32Array;
  private steamCol: Float32Array;
  private hasBoilers = false;

  constructor(readonly subject: ExperimentalSubject) {
    this.waterRange = subject.waterRangeM ?? [-2.95, 0.15];
    this.wheelCenterY = subject.wheelCenterY ?? -0.35;
    this.wheelRadius = subject.wheelRadiusM ?? 2.40;

    // Splash point buffer
    this.dropPos = new Float32Array(this.maxDrops * 3);
    this.dropCol = new Float32Array(this.maxDrops * 3);
    this.dropGeo = new THREE.BufferGeometry();
    this.dropGeo.setAttribute("position", new THREE.BufferAttribute(this.dropPos, 3));
    this.dropGeo.setAttribute("color", new THREE.BufferAttribute(this.dropCol, 3));
    const dropMat = new THREE.PointsMaterial({
      size: 0.22,
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.dropPoints = new THREE.Points(this.dropGeo, dropMat);
    this.dropPoints.frustumCulled = false;

    // Boiler steam point buffer
    this.steamPos = new Float32Array(this.maxSteam * 3);
    this.steamCol = new Float32Array(this.maxSteam * 3);
    this.steamGeo = new THREE.BufferGeometry();
    this.steamGeo.setAttribute("position", new THREE.BufferAttribute(this.steamPos, 3));
    this.steamGeo.setAttribute("color", new THREE.BufferAttribute(this.steamCol, 3));
    const steamMat = new THREE.PointsMaterial({
      size: 0.72,
      vertexColors: true,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.steamPoints = new THREE.Points(this.steamGeo, steamMat);
    this.steamPoints.frustumCulled = false;
  }

  async load(assetBase: string, onProgress?: (p: number) => void): Promise<void> {
    this.pbr = await loadPbrLibrary(assetBase, this.subject.textures ?? {});
    onProgress?.(0.25);

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    const total = this.subject.parts.length;
    let done = 0;

    await Promise.all(
      this.subject.parts.map(async (part) => {
        const gltf = await loader.loadAsync(`${assetBase}${part.model}`);
        const obj = gltf.scene;
        obj.name = part.id;
        obj.position.set(part.pos[0], part.pos[1], part.pos[2]);
        if (part.rotY) obj.rotation.y = part.rotY;
        if (part.scale) obj.scale.setScalar(part.scale);

        obj.traverse((n) => {
          if (n instanceof THREE.Mesh) {
            n.castShadow = true;
            n.receiveShadow = true;
            const g = n.geometry;
            this.triangles += g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3;
            if (Array.isArray(n.material)) {
              n.material = n.material.map((m) => this.pbr!.resolve(m.name, m));
            } else if (n.material) {
              n.material = this.pbr!.resolve(n.material.name, n.material);
            }
          }
        });

        let sub = this.subsystems.get(part.subsystem);
        if (!sub) {
          sub = new THREE.Group();
          sub.name = `subsystem:${part.subsystem}`;
          this.subsystems.set(part.subsystem, sub);
          this.root.add(sub);
        }
        sub.add(obj);

        if (part.role === "crown") this.crown = obj;
        if (part.role === "boilers") this.hasBoilers = true;
        if (part.role === "wheel") {
          this.wheels.push({ obj, dir: part.spinDir ?? 1, x: part.pos[0], y: part.pos[1], z: part.pos[2] });
        }
        this.partsLoaded++;
        done++;
        onProgress?.(0.25 + 0.75 * (done / total));
      })
    );

    // Dynamic Ravine Water Basin + Effects subsystem
    const waterGroup = new THREE.Group();
    waterGroup.name = "subsystem:water";
    const waterGeo = new THREE.RingGeometry(2.6, 10.25, 64);
    waterGeo.rotateX(-Math.PI / 2);
    this.waterMesh = new THREE.Mesh(waterGeo, this.pbr.createWaterMaterial());
    this.waterMesh.position.y = this.waterElevation(0.72);
    this.waterMesh.renderOrder = 2;
    waterGroup.add(this.waterMesh, this.dropPoints, this.steamPoints);
    this.subsystems.set("water", waterGroup);
    this.root.add(waterGroup);
  }

  waterElevation(level01: number): number {
    const [lo, hi] = this.waterRange;
    return lo + (hi - lo) * Math.max(0, Math.min(1, level01));
  }

  setSubsystemVisible(name: string, visible: boolean) {
    const g = this.subsystems.get(name);
    if (g) g.visible = visible;
  }

  update(dt: number, state: HeartwellControlsState): HeartwellTelemetry {
    const step = state.playing ? Math.min(dt, 0.05) : 0;
    const waterY = this.waterElevation(state.waterLevel);

    if (this.pbr) {
      this.pbr.uniforms.uTime.value += step;
      this.pbr.uniforms.uExtractRate.value = state.extractionRate;
      this.pbr.uniforms.uPurifyRate.value = state.purifyFlow;
      this.pbr.uniforms.uSteamLoad.value = state.steamLoad;
      this.pbr.uniforms.uWaterLevel.value = state.waterLevel;
      const fire = this.pbr.resolve("M_EmissiveFire", null as unknown as THREE.Material);
      if (fire instanceof THREE.MeshStandardMaterial) {
        const flicker = 0.92 + 0.08 * Math.sin(this.pbr.uniforms.uTime.value * 11.0);
        fire.emissiveIntensity = (0.15 + state.steamLoad * 1.95) * flicker;
      }
    }

    if (this.waterMesh) {
      this.waterMesh.position.y = waterY;
      this.waterMesh.visible = state.waterLevel > 0.02;
    }

    // Extraction Core rotary drill crown driven by live extractionRate
    if (this.crown && step > 0) {
      this.crown.rotation.y += step * (0.25 + state.extractionRate * 1.65) * (state.extractionRate > 0.02 ? 1 : 0);
    }

    // Twin hydro-turbine wheels driven by boiler steamLoad
    const omega = state.steamLoad > 0.02 ? 0.35 + state.steamLoad * 2.45 : 0; // rad/s
    const tipSpeed = omega * this.wheelRadius;
    const wheelBottomY = this.wheelCenterY - this.wheelRadius;
    const submersionM = Math.max(0, Math.min(this.wheelRadius * 2, waterY - wheelBottomY));
    const splashEligible = this.wheels.length > 0 && submersionM > 0.08 && omega > 0.05 && state.waterLevel > 0.02;

    for (const w of this.wheels) {
      if (step > 0) w.obj.rotation.z -= omega * step * w.dir;

      // Physically-gated water-blade splash: emit ONLY at the exact geometric intersection of blade circle & waterY!
      if (step > 0 && splashEligible) {
        const dy = waterY - w.y;
        const r2 = this.wheelRadius * this.wheelRadius - dy * dy;
        if (r2 > 0.04) {
          const halfChord = Math.sqrt(r2);
          // Rising paddle exit side depends on spin direction
          const exitSign = w.dir > 0 ? 1 : -1;
          const emitCount = Math.min(4, Math.ceil((omega * 1.4) * (0.4 + Math.min(1, submersionM))));
          for (let k = 0; k < emitCount; k++) {
            if (this.drops.length >= this.maxDrops) break;
            const side = Math.random() < 0.72 ? exitSign : -exitSign;
            const px = w.x + side * halfChord + (Math.random() - 0.5) * 0.35;
            const pz = w.z + (Math.random() - 0.5) * 0.72;
            const up = side === exitSign ? (1.1 + tipSpeed * 0.38) : (0.55 + tipSpeed * 0.16);
            this.drops.push({
              x: px,
              y: waterY + 0.06,
              z: pz,
              vx: side * (0.45 + Math.random() * 0.85) * (0.5 + state.steamLoad),
              vy: up * (0.65 + Math.random() * 0.55),
              vz: (Math.random() - 0.5) * 1.15,
              life: 0,
              maxLife: 0.42 + Math.random() * 0.35,
            });
          }
        }
      }
    }

    // Integrate ballistic water splash drops under gravity
    if (step > 0) {
      for (let i = this.drops.length - 1; i >= 0; i--) {
        const d = this.drops[i];
        d.life += step;
        d.vy -= 9.8 * step;
        d.x += d.vx * step;
        d.y += d.vy * step;
        d.z += d.vz * step;
        if (d.life >= d.maxLife || d.y < waterY - 0.05) this.drops.splice(i, 1);
      }
    }
    this.dropPos.fill(0);
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      const f = 1 - d.life / d.maxLife;
      this.dropPos[i * 3] = d.x;
      this.dropPos[i * 3 + 1] = d.y;
      this.dropPos[i * 3 + 2] = d.z;
      this.dropCol[i * 3] = 0.72 * f + 0.22;
      this.dropCol[i * 3 + 1] = 0.94 * f + 0.05;
      this.dropCol[i * 3 + 2] = 1.0;
    }
    this.dropGeo.setDrawRange(0, this.drops.length);
    (this.dropGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.dropGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;

    // Boiler exhaust steam plumes (from West/East rear stacks at [+/-5.95, 7.2, -6.95])
    if (step > 0 && this.hasBoilers && state.steamLoad > 0.05) {
      if (Math.random() < state.steamLoad * 0.65 && this.steam.length < this.maxSteam) {
        const sx = Math.random() < 0.5 ? -5.95 : 5.95;
        this.steam.push({
          x: sx + (Math.random() - 0.5) * 0.3,
          y: 7.25,
          z: -6.95 + (Math.random() - 0.5) * 0.3,
          vx: (Math.random() - 0.5) * 0.55 + 0.25,
          vy: 1.55 + state.steamLoad * 1.4,
          vz: (Math.random() - 0.5) * 0.55,
          life: 0,
          maxLife: 2.2 + Math.random() * 1.2,
        });
      }
    }
    if (step > 0) {
      for (let i = this.steam.length - 1; i >= 0; i--) {
        const s = this.steam[i];
        s.life += step;
        s.x += s.vx * step;
        s.y += s.vy * step;
        s.z += s.vz * step;
        if (s.life >= s.maxLife) this.steam.splice(i, 1);
      }
    }
    for (let i = 0; i < this.steam.length; i++) {
      const s = this.steam[i];
      const f = 1 - s.life / s.maxLife;
      this.steamPos[i * 3] = s.x;
      this.steamPos[i * 3 + 1] = s.y;
      this.steamPos[i * 3 + 2] = s.z;
      const g = 0.68 + 0.25 * f;
      this.steamCol[i * 3] = g;
      this.steamCol[i * 3 + 1] = g;
      this.steamCol[i * 3 + 2] = g * 1.03;
    }
    this.steamGeo.setDrawRange(0, this.steam.length);
    (this.steamGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.steamGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;

    return {
      waterElevM: waterY,
      submersionM,
      bladeTipSpeedMs: tipSpeed,
      splashActive: splashEligible,
      activeSplashDrops: this.drops.length,
      aerthIntakeLs: state.extractionRate * 420,
      springOutputLs: Math.min(state.extractionRate, state.purifyFlow) * 395,
      triangles: Math.round(this.triangles),
      partsLoaded: this.partsLoaded,
      textureCount: this.pbr?.textureCount ?? 0,
    };
  }

  dispose() {
    this.pbr?.dispose();
    this.dropGeo.dispose();
    (this.dropPoints.material as THREE.Material).dispose();
    this.steamGeo.dispose();
    (this.steamPoints.material as THREE.Material).dispose();
    this.root.traverse((n) => {
      if (n instanceof THREE.Mesh) n.geometry.dispose();
    });
    this.root.clear();
  }
}
