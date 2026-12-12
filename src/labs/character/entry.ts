/**
 * KINESIS — Interactive Human Character Technology Laboratory (/character/)
 *
 * iPhone-first & desktop WebGL experience wiring the KINESIS biomechanical engine,
 * sculpted anatomical rig, studio test arena, direct tap-to-shove raycasting,
 * floating analog thumbstick, context-sensitive actions, and live tuning drawer.
 */

import "@fontsource-variable/inter";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/600.css";
import * as THREE from "three";
import {
  BoneId,
  ControlInput,
  KinesisArenaScene,
  KinesisCharacterMesh,
  KinesisEngine,
  v3,
} from "../../kinesis";
import "./kinesis.css";

interface CameraRigState {
  yaw: number;
  pitch: number;
  distance: number;
  target: THREE.Vector3;
  mode: "follow" | "closeup";
  shake: number;
}

function mountKinesisLab(): void {
  document.title = "KINESIS · Human Character Technology · BH Lab";

  const root = document.createElement("div");
  root.className = "k-root";
  root.innerHTML = `
    <canvas class="k-canvas" id="k-canvas"></canvas>

    <header class="k-topbar">
      <div class="k-brand-group">
        <div class="k-brand">
          <span class="k-brand-dot"></span>
          <span>KINESIS</span>
          <span class="k-sub" style="color:#94a3b8;font-weight:500;letter-spacing:0.04em">DMS LAB</span>
        </div>
        <div class="k-state-pill" id="k-state-pill" data-tone="ok">BALANCED</div>
      </div>

      <div class="k-quick-group">
        <button class="k-pill-btn" id="btn-slowmo" type="button">0.3×</button>
        <button class="k-pill-btn" id="btn-xray" type="button">X-Ray</button>
        <button class="k-pill-btn active" id="btn-hud" type="button">HUD</button>
        <button class="k-pill-btn" id="btn-cam" type="button">Close</button>
        <button class="k-pill-btn" id="btn-lab" type="button">Lab</button>
      </div>
    </header>

    <div class="k-telemetry-strip" id="k-telemetry">
      <span>CoM <b id="t-com">1.02m</b></span>
      <span>Margin <b id="t-margin">+0.16m</b></span>
      <span>GRF <b id="t-grf">769N</b></span>
      <span>Muscle <b id="t-muscle">18%</b></span>
      <span>FPS <b id="t-fps">60</b></span>
    </div>

    <div class="k-hint" id="k-hint">Tap character to shove · Drag to orbit · Stick or WASD to move</div>

    <div class="k-stick-zone" id="k-stick" aria-label="Movement thumbstick">
      <div class="k-stick-ring"></div>
      <div class="k-stick-knob" id="k-stick-knob"></div>
    </div>

    <div class="k-actions">
      <button class="k-act-btn primary" id="act-context" type="button">STRIKE</button>
      <button class="k-act-btn" id="act-jump" type="button">JUMP</button>
      <button class="k-act-btn" id="act-crouch" type="button">CROUCH</button>
      <button class="k-act-btn danger" id="act-shove" type="button">SHOVE</button>
    </div>

    <aside class="k-drawer closed" id="k-drawer" aria-label="Biomechanics Lab Controls">
      <div>
        <h3 class="k-section-title">1-Tap Physical Scenarios</h3>
        <div class="k-btn-grid">
          <button class="k-chip accent" data-scenario="wall_brace" type="button">Wall Brace</button>
          <button class="k-chip accent" data-scenario="pendulum" type="button">Pendulum Hit</button>
          <button class="k-chip" data-scenario="vault" type="button">Vault Barrier</button>
          <button class="k-chip" data-scenario="stairs" type="button">Stair Ascent</button>
          <button class="k-chip" data-scenario="buggy" type="button">Tactical Buggy</button>
          <button class="k-chip" data-scenario="high_drop" type="button">High Drop</button>
        </div>
      </div>

      <div>
        <h3 class="k-section-title">Targeted Impulses</h3>
        <div class="k-btn-grid">
          <button class="k-chip" data-impulse="chest" type="button">Chest Shove</button>
          <button class="k-chip" data-impulse="shoulder" type="button">Shoulder Check</button>
          <button class="k-chip" data-impulse="sweep" type="button">Leg Sweep</button>
          <button class="k-chip" data-impulse="reset" type="button">Reset Upright</button>
        </div>
      </div>

      <div>
        <h3 class="k-section-title">Biomechanics Tuning</h3>
        <div class="k-slider-row">
          <div class="k-slider-head"><span>Gravity</span><span id="v-gravity">9.8 m/s²</span></div>
          <input class="k-slider" id="s-gravity" type="range" min="2.0" max="17.5" step="0.1" value="9.8" />
        </div>
        <div class="k-slider-row">
          <div class="k-slider-head"><span>Muscle Tone (PD)</span><span id="v-tone">100%</span></div>
          <input class="k-slider" id="s-tone" type="range" min="30" max="150" step="5" value="100" />
        </div>
        <div class="k-slider-row">
          <div class="k-slider-head"><span>Body Mass</span><span id="v-mass">78 kg</span></div>
          <input class="k-slider" id="s-mass" type="range" min="55" max="110" step="1" value="78" />
        </div>
        <div class="k-slider-row">
          <div class="k-slider-head"><span>Time Scale</span><span id="v-time">1.00×</span></div>
          <input class="k-slider" id="s-time" type="range" min="0.15" max="1.0" step="0.05" value="1.0" />
        </div>
      </div>
    </aside>
  `;
  document.body.innerHTML = "";
  document.body.appendChild(root);

  // ---------------------------------------------------------------------------
  // THREE.JS RENDERER, ENGINE & SCENE SETUP
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById("k-canvas") as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 80);

  const engine = new KinesisEngine();
  const arena = new KinesisArenaScene(engine.env);
  const characterMesh = new KinesisCharacterMesh();
  arena.scene.add(characterMesh.group);

  const camRig: CameraRigState = {
    yaw: 0.48,
    pitch: 0.24,
    distance: 4.3,
    target: new THREE.Vector3(0, 1.05, 0),
    mode: "follow",
    shake: 0,
  };

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // ---------------------------------------------------------------------------
  // INPUT STATE (VIRTUAL STICK + KEYBOARD + DIRECT TOUCH RAYCAST)
  // ---------------------------------------------------------------------------
  const keys = new Set<string>();
  let stickX = 0;
  let stickY = 0;
  let crouchToggled = false;
  let pendingJump = false;
  let pendingAction = false;
  let pendingStrike = false;

  const hintEl = document.getElementById("k-hint")!;
  const hideHint = () => hintEl.classList.add("hidden");

  window.addEventListener("keydown", (e) => {
    keys.add(e.code);
    if (e.code === "Space") {
      pendingJump = true;
      e.preventDefault();
    } else if (e.code === "KeyE") {
      pendingAction = true;
    } else if (e.code === "KeyF") {
      pendingStrike = true;
    } else if (e.code === "KeyC") {
      crouchToggled = !crouchToggled;
      document.getElementById("act-crouch")!.classList.toggle("active", crouchToggled);
    } else if (e.code === "KeyR") {
      engine.reset();
    }
    hideHint();
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));

  // Virtual Analog Thumbstick (Multi-touch safe via pointerId)
  const stickZone = document.getElementById("k-stick")!;
  const stickKnob = document.getElementById("k-stick-knob")!;
  let stickPointerId: number | null = null;
  const maxStickRadius = 40;

  const updateStick = (clientX: number, clientY: number) => {
    const rect = stickZone.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxStickRadius) {
      dx = (dx / dist) * maxStickRadius;
      dy = (dy / dist) * maxStickRadius;
    }
    stickX = dx / maxStickRadius;
    stickY = dy / maxStickRadius;
    stickKnob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
  };

  stickZone.addEventListener("pointerdown", (e) => {
    if (stickPointerId !== null) return;
    stickPointerId = e.pointerId;
    stickZone.setPointerCapture(e.pointerId);
    updateStick(e.clientX, e.clientY);
    hideHint();
  });
  stickZone.addEventListener("pointermove", (e) => {
    if (e.pointerId !== stickPointerId) return;
    updateStick(e.clientX, e.clientY);
  });
  const releaseStick = (e: PointerEvent) => {
    if (e.pointerId !== stickPointerId) return;
    stickPointerId = null;
    stickX = 0;
    stickY = 0;
    stickKnob.style.transform = "translate3d(0, 0, 0)";
  };
  stickZone.addEventListener("pointerup", releaseStick);
  stickZone.addEventListener("pointercancel", releaseStick);

  // Canvas Orbit, Pinch-Zoom & Direct Tap-to-Shove Raycasting!
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const activePointers = new Map<number, { x: number; y: number }>();
  let dragStartPos = { x: 0, y: 0 };
  let totalDragDist = 0;
  let lastPinchDist = 0;

  canvas.addEventListener("pointerdown", (e) => {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    if (activePointers.size === 1) {
      dragStartPos = { x: e.clientX, y: e.clientY };
      totalDragDist = 0;
    } else if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    const prev = activePointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;

    if (activePointers.size === 1) {
      totalDragDist += Math.hypot(dx, dy);
      camRig.yaw -= dx * 0.0075;
      camRig.pitch = THREE.MathUtils.clamp(camRig.pitch + dy * 0.006, 0.04, 1.15);
    } else if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist > 0) {
        camRig.distance = THREE.MathUtils.clamp(camRig.distance - (dist - lastPinchDist) * 0.012, 1.6, 10.5);
      }
      lastPinchDist = dist;
    }
  });

  const endCanvasPointer = (e: PointerEvent) => {
    if (!activePointers.has(e.pointerId)) return;
    const wasTap = activePointers.size === 1 && totalDragDist < 10;
    activePointers.delete(e.pointerId);
    lastPinchDist = 0;

    // Direct Tap on Character -> Raycast exact bone and deliver physical impulse!
    if (wasTap) {
      const rect = canvas.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(characterMesh.hitMeshes, false);
      if (hits.length > 0) {
        const hit = hits[0];
        const boneId = (hit.object.userData.boneId as BoneId) || "chest";
        const dir = raycaster.ray.direction.clone().normalize();
        // Scale impulse to produce an immediate dramatic stumble/brace (or ragdoll on leg hit!)
        const impStrength = boneId.includes("shin") ? 290 : 245;
        engine.applyImpulse(
          boneId,
          v3(dir.x * impStrength, Math.max(25, dir.y * impStrength + 40), dir.z * impStrength),
          v3(hit.point.x, hit.point.y, hit.point.z),
        );
        camRig.shake = 0.22;
        hideHint();
      }
    }
    void dragStartPos;
  };
  canvas.addEventListener("pointerup", endCanvasPointer);
  canvas.addEventListener("pointercancel", endCanvasPointer);
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      camRig.distance = THREE.MathUtils.clamp(camRig.distance + e.deltaY * 0.004, 1.6, 10.5);
    },
    { passive: false },
  );

  // ---------------------------------------------------------------------------
  // UI BUTTONS & BIOMECHANICS LAB DRAWER
  // ---------------------------------------------------------------------------
  const btnSlowMo = document.getElementById("btn-slowmo")!;
  const btnXRay = document.getElementById("btn-xray")!;
  const btnHud = document.getElementById("btn-hud")!;
  const btnCam = document.getElementById("btn-cam")!;
  const btnLab = document.getElementById("btn-lab")!;
  const drawer = document.getElementById("k-drawer")!;

  const sGravity = document.getElementById("s-gravity") as HTMLInputElement;
  const sTone = document.getElementById("s-tone") as HTMLInputElement;
  const sMass = document.getElementById("s-mass") as HTMLInputElement;
  const sTime = document.getElementById("s-time") as HTMLInputElement;

  let slowMoOn = false;
  let xrayOn = false;
  let hudOn = true;

  btnSlowMo.addEventListener("click", () => {
    slowMoOn = !slowMoOn;
    engine.config.timeScale = slowMoOn ? 0.3 : 1.0;
    sTime.value = String(engine.config.timeScale);
    document.getElementById("v-time")!.textContent = `${engine.config.timeScale.toFixed(2)}×`;
    btnSlowMo.classList.toggle("active", slowMoOn);
  });

  btnXRay.addEventListener("click", () => {
    xrayOn = !xrayOn;
    characterMesh.setXRayMode(xrayOn);
    btnXRay.classList.toggle("active", xrayOn);
  });

  btnHud.addEventListener("click", () => {
    hudOn = !hudOn;
    arena.setTelemetryVisible(hudOn);
    document.getElementById("k-telemetry")!.style.display = hudOn ? "flex" : "none";
    btnHud.classList.toggle("active", hudOn);
  });

  btnCam.addEventListener("click", () => {
    camRig.mode = camRig.mode === "follow" ? "closeup" : "follow";
    camRig.distance = camRig.mode === "closeup" ? 2.25 : 4.3;
    btnCam.classList.toggle("active", camRig.mode === "closeup");
  });

  btnLab.addEventListener("click", () => {
    const isClosed = drawer.classList.toggle("closed");
    btnLab.classList.toggle("active", !isClosed);
  });

  // Action cluster
  const actContextBtn = document.getElementById("act-context")!;
  actContextBtn.addEventListener("click", () => {
    pendingAction = true;
    hideHint();
  });
  document.getElementById("act-jump")!.addEventListener("click", () => {
    pendingJump = true;
    hideHint();
  });
  const actCrouchBtn = document.getElementById("act-crouch")!;
  actCrouchBtn.addEventListener("click", () => {
    crouchToggled = !crouchToggled;
    actCrouchBtn.classList.toggle("active", crouchToggled);
    hideHint();
  });
  document.getElementById("act-shove")!.addEventListener("click", () => {
    // Deliver a camera-aligned dynamic shove to chest/shoulder!
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    dir.y = 0;
    dir.normalize();
    engine.applyImpulse("chest", v3(dir.x * 235, 35, dir.z * 235));
    camRig.shake = 0.24;
    hideHint();
  });

  // Targeted impulse buttons
  drawer.querySelectorAll<HTMLButtonElement>("[data-impulse]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const kind = btn.dataset.impulse;
      const fwd = engine.getForwardDir();
      const right = engine.getRightDir();
      if (kind === "chest") {
        engine.applyImpulse("chest", v3(-fwd.x * 255, 40, -fwd.z * 255));
        camRig.shake = 0.25;
      } else if (kind === "shoulder") {
        engine.applyImpulse("upper_arm_l", v3(right.x * 240, 30, right.z * 240));
        camRig.shake = 0.22;
      } else if (kind === "sweep") {
        engine.applyImpulse("shin_l", v3(fwd.x * 340, 120, fwd.z * 340));
        camRig.shake = 0.35;
      } else if (kind === "reset") {
        engine.reset();
        engine.env.resetDynamicObjects();
      }
    });
  });

  // 1-Tap Showcase Scenarios
  drawer.querySelectorAll<HTMLButtonElement>("[data-scenario]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sc = btn.dataset.scenario;
      crouchToggled = false;
      actCrouchBtn.classList.remove("active");
      drawer.classList.add("closed");
      btnLab.classList.remove("active");
      hideHint();

      if (sc === "wall_brace") {
        // Place character 0.9m from the tall brace wall and shove laterally into it!
        engine.reset(v3(-1.75, 0.96, 2.8), 0);
        camRig.yaw = 0.72;
        camRig.distance = 3.8;
        setTimeout(() => {
          engine.applyImpulse("chest", v3(-230, 20, 15));
          camRig.shake = 0.2;
        }, 120);
      } else if (sc === "pendulum") {
        engine.reset(v3(0.4, 0.96, -2.55), Math.PI);
        engine.env.triggerPendulumSwing();
        camRig.yaw = 1.1;
        camRig.distance = 4.6;
      } else if (sc === "vault") {
        engine.reset(v3(0, 0.96, 1.55), 0);
        camRig.yaw = 0.65;
        camRig.distance = 4.0;
        setTimeout(() => {
          pendingAction = true;
        }, 160);
      } else if (sc === "stairs") {
        engine.reset(v3(4.0, 0.96, 0.95), Math.PI);
        camRig.yaw = -0.95;
        camRig.distance = 4.5;
      } else if (sc === "buggy") {
        engine.reset(v3(-3.35, 0.96, -4.5), -Math.PI * 0.5);
        camRig.yaw = 0.55;
        camRig.distance = 4.1;
        setTimeout(() => {
          pendingAction = true;
        }, 180);
      } else if (sc === "high_drop") {
        engine.reset(v3(0, 2.9, 0), 0);
        engine.state = "AIRBORNE";
        engine.stateTime = 0;
        engine.rootPos.y = 2.9;
        camRig.distance = 4.8;
      }
    });
  });

  // Tuning sliders
  sGravity.addEventListener("input", () => {
    engine.config.gravity = Number(sGravity.value);
    document.getElementById("v-gravity")!.textContent = `${engine.config.gravity.toFixed(1)} m/s²`;
  });
  sTone.addEventListener("input", () => {
    engine.config.muscleTone = Number(sTone.value) / 100;
    document.getElementById("v-tone")!.textContent = `${sTone.value}%`;
  });
  sMass.addEventListener("input", () => {
    engine.config.massKg = Number(sMass.value);
    document.getElementById("v-mass")!.textContent = `${sMass.value} kg`;
  });
  sTime.addEventListener("input", () => {
    engine.config.timeScale = Number(sTime.value);
    slowMoOn = engine.config.timeScale < 0.5;
    btnSlowMo.classList.toggle("active", slowMoOn);
    document.getElementById("v-time")!.textContent = `${engine.config.timeScale.toFixed(2)}×`;
  });

  // ---------------------------------------------------------------------------
  // MAIN SIMULATION & RENDER LOOP (60fps Render, 120Hz Physics Substeps)
  // ---------------------------------------------------------------------------
  const statePill = document.getElementById("k-state-pill")!;
  const tCom = document.getElementById("t-com")!;
  const tMargin = document.getElementById("t-margin")!;
  const tGrf = document.getElementById("t-grf")!;
  const tMuscle = document.getElementById("t-muscle")!;
  const tFps = document.getElementById("t-fps")!;

  let lastTime = performance.now();
  let smoothFps = 60;
  let hudAccum = 0;

  // Expose lightweight debug hook for Playwright/automated verification
  (window as unknown as Record<string, unknown>).__KINESIS__ = {
    engine,
    triggerShove: () => engine.applyImpulse("chest", v3(220, 30, 80)),
    setXRay: (v: boolean) => {
      xrayOn = v;
      characterMesh.setXRayMode(v);
    },
  };

  function tick(now: number): void {
    requestAnimationFrame(tick);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    if (dt > 0.001) {
      smoothFps = smoothFps * 0.92 + (1 / dt) * 0.08;
    }

    // Gather camera-relative locomotion input from thumbstick + keyboard
    let rawRight = stickX;
    let rawFwd = -stickY;
    if (keys.has("KeyW") || keys.has("ArrowUp")) rawFwd += 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) rawFwd -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) rawRight += 1;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) rawRight -= 1;

    const mag = Math.hypot(rawRight, rawFwd);
    if (mag > 1) {
      rawRight /= mag;
      rawFwd /= mag;
    }

    // Convert camera-relative input into world XZ vector
    const camFwdX = -Math.sin(camRig.yaw);
    const camFwdZ = -Math.cos(camRig.yaw);
    const camRightX = Math.cos(camRig.yaw);
    const camRightZ = -Math.sin(camRig.yaw);

    const worldMoveX = camFwdX * rawFwd + camRightX * rawRight;
    const worldMoveZ = camFwdZ * rawFwd + camRightZ * rawRight;
    const isSprinting = keys.has("ShiftLeft") || keys.has("ShiftRight") || mag > 0.86;

    const control: ControlInput = {
      moveX: worldMoveX,
      moveZ: worldMoveZ,
      sprint: isSprinting,
      crouch: crouchToggled,
      jumpPressed: pendingJump,
      actionPressed: pendingAction,
      strikePressed: pendingStrike,
      lookTarget: v3(camera.position.x, camera.position.y, camera.position.z),
    };
    pendingJump = false;
    pendingAction = false;
    pendingStrike = false;

    // Step biomechanical physics
    engine.update(dt, control);
    const tel = engine.getTelemetry();

    // Sync 3D character & studio arena
    characterMesh.sync(engine);
    arena.sync(engine, tel, rawRight);

    // Smooth cinematic follow camera with impact shake
    const focusY = camRig.mode === "closeup" ? tel.com.y + 0.18 : Math.max(0.75, tel.com.y);
    const desiredTarget = new THREE.Vector3(tel.com.x, focusY, tel.com.z);
    camRig.target.lerp(desiredTarget, 1 - Math.exp(-9.5 * dt));

    camRig.shake = Math.max(0, camRig.shake - dt * 1.4);
    const shakeOffX = camRig.shake > 0 ? (Math.sin(now * 0.08) * camRig.shake * 0.14) : 0;
    const shakeOffY = camRig.shake > 0 ? (Math.cos(now * 0.11) * camRig.shake * 0.12) : 0;

    const horizDist = camRig.distance * Math.cos(camRig.pitch);
    camera.position.set(
      camRig.target.x + Math.sin(camRig.yaw) * horizDist + shakeOffX,
      Math.max(0.35, camRig.target.y + Math.sin(camRig.pitch) * camRig.distance + shakeOffY),
      camRig.target.z + Math.cos(camRig.yaw) * horizDist,
    );
    camera.lookAt(camRig.target);

    renderer.render(arena.scene, camera);

    // Update HUD at ~15Hz to keep DOM overhead near zero on iPhone
    hudAccum += dt;
    if (hudAccum >= 0.065) {
      hudAccum = 0;
      const stateLabel =
        tel.state === "STUMBLING" && tel.braceHit
          ? "WALL BRACE"
          : tel.state.replace("_", " ");
      statePill.textContent = stateLabel;
      statePill.dataset.tone =
        tel.state === "RAGDOLL"
          ? "danger"
          : tel.state === "STUMBLING" || tel.state === "GETTING_UP"
            ? "warn"
            : tel.state === "BALANCED"
              ? "ok"
              : "info";

      actContextBtn.textContent = tel.contextAction.label;
      tCom.textContent = `${tel.com.y.toFixed(2)}m`;
      tMargin.textContent = `${tel.stabilityMargin >= 0 ? "+" : ""}${tel.stabilityMargin.toFixed(2)}m`;
      tGrf.textContent = `${Math.round(tel.groundReactionForce)}N`;
      tMuscle.textContent = `${Math.round(tel.peakMuscleLoad * 100)}%`;
      tFps.textContent = `${Math.round(smoothFps)}`;
    }
  }

  requestAnimationFrame(tick);
}

mountKinesisLab();
