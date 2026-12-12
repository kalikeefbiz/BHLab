/**
 * KINESIS — Studio Biomechanics Arena & 3D Telemetry Visualizer (Three.js)
 *
 * Renders the calibrated architectural motion-capture soundstage, interactive
 * obstacles (stairs, 17.5° ramp, vault barrier, brace wall, climb ledge, movable
 * physics crates, swinging impact pendulum, open-frame tactical buggy), and
 * live 3D biomechanics telemetry (CoM, XCoM Capture Point, Support Polygon,
 * Hand-Brace IK contact, and Impulse vectors).
 */

import * as THREE from "three";
import { KinesisEngine, TelemetrySnapshot } from "./engine";
import { KinesisEnvironment } from "./environment";

function createStudioGridTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#161920";
    ctx.fillRect(0, 0, 512, 512);
    // Subtle concrete micro-grain
    ctx.fillStyle = "rgba(255,255,255,0.015)";
    for (let i = 0; i < 1600; i++) {
      ctx.fillRect((i * 73) % 512, (i * 137) % 512, 2, 2);
    }
    // Minor 0.25m lines
    ctx.strokeStyle = "rgba(148, 163, 184, 0.07)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 512; i += 128) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
    // Major 1m border
    ctx.strokeStyle = "rgba(245, 158, 11, 0.16)";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 510, 510);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(24, 24);
  tex.anisotropy = 4;
  return tex;
}

function createHazardStripeTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#1b1f27";
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = "#d97706";
    for (let x = -64; x < 320; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 64);
      ctx.lineTo(x + 16, 64);
      ctx.lineTo(x + 48, 0);
      ctx.lineTo(x + 32, 0);
      ctx.closePath();
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

export class KinesisArenaScene {
  readonly scene = new THREE.Scene();
  private readonly crateMeshes: THREE.Mesh[] = [];
  private readonly pendulumBob: THREE.Mesh;
  private readonly pendulumRope: THREE.Mesh;
  private readonly steeringWheel: THREE.Mesh;

  // 3D Biomechanics Telemetry Overlay
  readonly telemetryGroup = new THREE.Group();
  private readonly comSphere: THREE.Mesh;
  private readonly comPlumbLine: THREE.Line;
  private readonly xcomRing: THREE.Mesh;
  private readonly supportLine: THREE.Line;
  private readonly braceRing: THREE.Mesh;
  private readonly impulseArrow: THREE.ArrowHelper;

  constructor(env: KinesisEnvironment) {
    this.scene.background = new THREE.Color(0x0b0e14);
    this.scene.fog = new THREE.FogExp2(0x0b0e14, 0.032);

    // -------------------------------------------------------------------------
    // 1. CINEMATIC STUDIO THREE-POINT + RIM LIGHTING
    // -------------------------------------------------------------------------
    const hemi = new THREE.HemisphereLight(0xcbd5e1, 0x1e293b, 0.72);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.25);
    keyLight.position.set(7.5, 13.5, 8.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 36;
    const d = 11.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    // Cool steel rim light to separate human silhouette cleanly
    const rimLight = new THREE.DirectionalLight(0x60a5fa, 1.15);
    rimLight.position.set(-8, 6.5, -7);
    this.scene.add(rimLight);

    // Warm low fill
    const fillLight = new THREE.PointLight(0xf59e0b, 0.85, 18);
    fillLight.position.set(3.5, 2.5, 4.5);
    this.scene.add(fillLight);

    // -------------------------------------------------------------------------
    // 2. CALIBRATED STUDIO FLOOR & ARCHITECTURAL BACKDROP
    // -------------------------------------------------------------------------
    const floorMat = new THREE.MeshStandardMaterial({
      map: createStudioGridTexture(),
      roughness: 0.84,
      metalness: 0.12,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Subtle calibration ring at origin
    const ringGeo = new THREE.RingGeometry(1.85, 1.9, 64);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.25, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.004;
    this.scene.add(ring);

    // -------------------------------------------------------------------------
    // 3. STATIC ARCHITECTURAL OBSTACLES (SYNCED WITH KinesisEnvironment)
    // -------------------------------------------------------------------------
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.82, metalness: 0.1 });
    const barrierMat = new THREE.MeshStandardMaterial({ color: 0x2d3542, roughness: 0.72, metalness: 0.18 });
    const hazardMat = new THREE.MeshStandardMaterial({ map: createHazardStripeTexture(), roughness: 0.6, metalness: 0.15 });
    const edgeGlowMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0x92400e, emissiveIntensity: 0.55, roughness: 0.4 });

    for (const b of env.boxes) {
      const sx = b.maxX - b.minX;
      const sy = b.maxY - b.minY;
      const sz = b.maxZ - b.minZ;
      const cx = (b.minX + b.maxX) * 0.5;
      const cy = (b.minY + b.maxY) * 0.5;
      const cz = (b.minZ + b.maxZ) * 0.5;

      const mat = b.kind === "barrier" ? barrierMat : concreteMat;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      mesh.position.set(cx, cy, cz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      // Visual affordance strips on vault barrier, climb ledge & stair nosings (offset slightly proud to prevent z-fighting)
      if (b.kind === "barrier") {
        const frontStripe = new THREE.Mesh(new THREE.PlaneGeometry(sx, 0.14), hazardMat);
        frontStripe.position.set(cx, b.maxY - 0.12, b.maxZ + 0.006);
        const backStripe = new THREE.Mesh(new THREE.PlaneGeometry(sx, 0.14), hazardMat);
        backStripe.position.set(cx, b.maxY - 0.12, b.minZ - 0.006);
        backStripe.rotation.y = Math.PI;
        this.scene.add(frontStripe, backStripe);
      } else if (b.kind === "ledge") {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.02, 0.024, sz + 0.02), edgeGlowMat);
        cap.position.set(cx, b.maxY + 0.012, cz);
        this.scene.add(cap);
      } else if (b.kind === "step") {
        const nose = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.016, 0.032), edgeGlowMat);
        nose.position.set(cx, b.maxY + 0.008, b.maxZ + 0.002);
        this.scene.add(nose);
      }
    }

    // Sloped Ramp Geometry
    for (const r of env.ramps) {
      const width = r.maxX - r.minX;
      const run = r.zLow - r.zHigh;
      const rise = r.yHigh - r.yLow;
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.lineTo(run, 0);
      shape.lineTo(0, rise);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
      // Rotate so extrusion lies along X and slope runs along Z
      geo.rotateY(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, concreteMat);
      mesh.position.set(r.maxX, r.yLow, r.zHigh);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }

    // -------------------------------------------------------------------------
    // 4. DYNAMIC PHYSICS CRATES
    // -------------------------------------------------------------------------
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x3b4454, roughness: 0.62, metalness: 0.25 });
    const crateTrimMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.48, metalness: 0.35 });
    for (const c of env.crates) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(c.halfSize.x * 2, c.halfSize.y * 2, c.halfSize.z * 2),
        crateMat,
      );
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(c.halfSize.x * 2 + 0.01, 0.08, c.halfSize.z * 2 + 0.01),
        crateTrimMat,
      );
      mesh.add(band);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.crateMeshes.push(mesh);
    }

    // -------------------------------------------------------------------------
    // 5. SWINGING IMPACT PENDULUM RIG
    // -------------------------------------------------------------------------
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.78 });
    const p = env.pendulum;
    // Steel A-frame gantry posts
    const postGeo = new THREE.CylinderGeometry(0.06, 0.075, p.pivot.y, 12);
    const leftPost = new THREE.Mesh(postGeo, steelMat);
    leftPost.position.set(p.pivot.x - 1.4, p.pivot.y * 0.5, p.pivot.z);
    leftPost.castShadow = true;
    const rightPost = new THREE.Mesh(postGeo, steelMat);
    rightPost.position.set(p.pivot.x + 1.4, p.pivot.y * 0.5, p.pivot.z);
    rightPost.castShadow = true;
    const crossBar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.9, 12), steelMat);
    crossBar.rotation.z = Math.PI / 2;
    crossBar.position.set(p.pivot.x, p.pivot.y, p.pivot.z);
    this.scene.add(leftPost, rightPost, crossBar);

    this.pendulumRope = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1, 8), steelMat);
    this.pendulumBob = new THREE.Mesh(
      new THREE.SphereGeometry(p.radius, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45, metalness: 0.35 }),
    );
    this.pendulumBob.castShadow = true;
    this.scene.add(this.pendulumRope, this.pendulumBob);

    // -------------------------------------------------------------------------
    // 6. OPEN-FRAME TACTICAL BUGGY (VEHICLE STATION)
    // -------------------------------------------------------------------------
    const vehGroup = new THREE.Group();
    const veh = env.vehicle;
    vehGroup.position.set(veh.pos.x, veh.pos.y, veh.pos.z);
    vehGroup.rotation.y = veh.yaw;

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.72 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.9, metalness: 0.05 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75, metalness: 0.1 });

    // Chassis floorpan
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.14, 2.35), frameMat);
    chassis.position.set(0, 0.34, 0.05);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    vehGroup.add(chassis);

    // Bucket seat (base + backrest)
    const seatBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.52), seatMat);
    seatBase.position.set(0, 0.56, -0.15);
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.72, 0.12), seatMat);
    seatBack.position.set(0, 0.92, -0.4);
    seatBack.rotation.x = -0.18;
    vehGroup.add(seatBase, seatBack);

    // Roll cage bars
    const barGeo = new THREE.CylinderGeometry(0.032, 0.032, 1.35, 8);
    for (const sx of [-0.62, 0.62]) {
      const rearBar = new THREE.Mesh(barGeo, frameMat);
      rearBar.position.set(sx, 1.0, -0.58);
      const frontBar = new THREE.Mesh(barGeo, frameMat);
      frontBar.position.set(sx, 0.95, 0.72);
      frontBar.rotation.x = -0.32;
      const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.18, 8), frameMat);
      topBar.rotation.x = Math.PI / 2;
      topBar.position.set(sx, 1.62, 0.02);
      vehGroup.add(rearBar, frontBar, topBar);
    }

    // Steering column & wheel
    const colMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.68, 10), steelMat);
    colMesh.position.set(0, 0.85, 0.65);
    colMesh.rotation.x = 0.72;
    vehGroup.add(colMesh);

    this.steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 10, 22), edgeGlowMat);
    this.steeringWheel.position.set(0, 1.06, 0.44);
    this.steeringWheel.rotation.x = -0.45;
    vehGroup.add(this.steeringWheel);

    // 4 Rugged wheels
    const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 18);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-0.78, 0.88],
      [0.78, 0.88],
      [-0.78, -0.82],
      [0.78, -0.82],
    ]) {
      const w = new THREE.Mesh(wheelGeo, tireMat);
      w.position.set(wx, 0.34, wz);
      w.castShadow = true;
      vehGroup.add(w);
    }
    this.scene.add(vehGroup);

    // -------------------------------------------------------------------------
    // 7. 3D BIOMECHANICS TELEMETRY OVERLAY
    // -------------------------------------------------------------------------
    this.comSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 14, 12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.92, depthTest: false }),
    );
    this.comSphere.renderOrder = 30;
    this.telemetryGroup.add(this.comSphere);

    const plumbGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.comPlumbLine = new THREE.Line(
      plumbGeo,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.7 }),
    );
    this.telemetryGroup.add(this.comPlumbLine);

    this.xcomRing = new THREE.Mesh(
      new THREE.RingGeometry(0.06, 0.105, 24),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    this.xcomRing.rotation.x = -Math.PI / 2;
    this.telemetryGroup.add(this.xcomRing);

    const supGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.supportLine = new THREE.Line(
      supGeo,
      new THREE.LineBasicMaterial({ color: 0x10b981, linewidth: 2 }),
    );
    this.telemetryGroup.add(this.supportLine);

    this.braceRing = new THREE.Mesh(
      new THREE.RingGeometry(0.05, 0.09, 20),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.92 }),
    );
    this.braceRing.visible = false;
    this.telemetryGroup.add(this.braceRing);

    this.impulseArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(),
      1,
      0xf43f5e,
      0.22,
      0.12,
    );
    this.impulseArrow.visible = false;
    this.telemetryGroup.add(this.impulseArrow);

    this.telemetryGroup.visible = true;
    this.scene.add(this.telemetryGroup);
  }

  setTelemetryVisible(visible: boolean): void {
    this.telemetryGroup.visible = visible;
  }

  sync(engine: KinesisEngine, tel: TelemetrySnapshot, steerInput = 0): void {
    // 1. Dynamic Crates
    for (let i = 0; i < engine.env.crates.length; i++) {
      const c = engine.env.crates[i];
      const m = this.crateMeshes[i];
      m.position.set(c.pos.x, c.pos.y, c.pos.z);
      m.rotation.y = c.yaw;
    }

    // 2. Pendulum
    const p = engine.env.pendulum;
    this.pendulumBob.position.set(p.bobPos.x, p.bobPos.y, p.bobPos.z);
    const piv = new THREE.Vector3(p.pivot.x, p.pivot.y, p.pivot.z);
    const bob = new THREE.Vector3(p.bobPos.x, p.bobPos.y, p.bobPos.z);
    const ropeDir = new THREE.Vector3().subVectors(bob, piv);
    const ropeLen = ropeDir.length();
    this.pendulumRope.position.addVectors(piv, bob).multiplyScalar(0.5);
    this.pendulumRope.scale.set(1, Math.max(0.01, ropeLen), 1);
    if (ropeLen > 1e-4) {
      this.pendulumRope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ropeDir.normalize());
    }

    // 3. Vehicle steering wheel visual feedback
    if (engine.state === "IN_VEHICLE") {
      this.steeringWheel.rotation.z = -steerInput * 0.65;
    }

    // 4. 3D Biomechanics Telemetry Overlay
    if (this.telemetryGroup.visible) {
      this.comSphere.position.set(tel.com.x, tel.com.y, tel.com.z);

      const plumbAttr = this.comPlumbLine.geometry.getAttribute("position") as THREE.BufferAttribute;
      plumbAttr.setXYZ(0, tel.com.x, tel.com.y, tel.com.z);
      plumbAttr.setXYZ(1, tel.com.x, tel.xcom.y + 0.015, tel.com.z);
      plumbAttr.needsUpdate = true;

      this.xcomRing.position.set(tel.xcom.x, tel.xcom.y + 0.018, tel.xcom.z);
      const xMat = this.xcomRing.material as THREE.MeshBasicMaterial;
      xMat.color.setHex(tel.stabilityMargin < 0 ? 0xef4444 : 0xf59e0b);

      const supAttr = this.supportLine.geometry.getAttribute("position") as THREE.BufferAttribute;
      supAttr.setXYZ(0, tel.leftFootPos.x, tel.leftFootPos.y + 0.02, tel.leftFootPos.z);
      supAttr.setXYZ(1, tel.rightFootPos.x, tel.rightFootPos.y + 0.02, tel.rightFootPos.z);
      supAttr.needsUpdate = true;

      if (tel.braceHit) {
        this.braceRing.visible = true;
        this.braceRing.position.set(
          tel.braceHit.point.x + tel.braceHit.normal.x * 0.02,
          tel.braceHit.point.y + tel.braceHit.normal.y * 0.02,
          tel.braceHit.point.z + tel.braceHit.normal.z * 0.02,
        );
        this.braceRing.lookAt(
          tel.braceHit.point.x + tel.braceHit.normal.x,
          tel.braceHit.point.y + tel.braceHit.normal.y,
          tel.braceHit.point.z + tel.braceHit.normal.z,
        );
      } else {
        this.braceRing.visible = false;
      }

      if (tel.lastImpulse) {
        this.impulseArrow.visible = true;
        const imp = tel.lastImpulse;
        const v = new THREE.Vector3(imp.impulse.x, imp.impulse.y, imp.impulse.z);
        const len = Math.min(1.6, Math.max(0.45, v.length() / 220));
        this.impulseArrow.position.set(imp.point.x, imp.point.y, imp.point.z);
        this.impulseArrow.setDirection(v.normalize());
        this.impulseArrow.setLength(len, 0.24, 0.12);
      } else {
        this.impulseArrow.visible = false;
      }
    }
  }
}
