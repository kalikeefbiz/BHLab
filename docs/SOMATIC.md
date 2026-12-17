# Somatic — physically simulated human character

Live lab: `/character/somatic/` · Source: `src/somatic/` (engine) and `src/labs/somatic/` (demo).

Built entirely from scratch: no imported meshes, rigs, animation clips or third-party character code.
Every motion on screen is produced by a simulated body driven by muscles; nothing is played back.

## Architecture

```
Physique (height, mass, muscle, fat, strength)
   │
   ├─► body.ts        anthropometric skeleton: 16 rigid segments (de Leva mass fractions),
   │                  ball joints with swing/twist limits, muscle stiffness/damping and peak torques
   ├─► physics/xpbd.ts  XPBD rigid-body solver (8 substeps): joints, compliant orientation drives
   │                  (= muscles, torque-limited), sphere colliders, static boxes, friction, attachments
   ├─► motor/controller.ts  the "nervous system": senses COM, capture point, foot loads;
   │                  chooses intent → muscle targets + a bounded balance reserve
   ├─► skin/          SDF anatomy → surface nets mesh → skin weights, muscle masks, garment zones
   │                  (built in a Web Worker in ~1–2 s, re-built whenever the physique changes)
   └─► character.ts   binds it together; drives the shader (muscle bulge, breathing, soft tissue)
```

### Motor control (what makes it behave)
* **Balance** — linear inverted pendulum capture point vs. the convex support polygon of planted feet.
  Inside: ankle/hip strategy through hip IK shift and real joint torques. Outside: step to it.
  Unreachable: fall, with protective reflexes.
* **Locomotion** — a gait clock with strict left/right alternation; each swing foot continuously re-plans
  its landing (Raibert/capture-point placement) until late swing, so walking, stopping, turning and push
  recovery are the same mechanism. Walk↔run with hysteresis (run below ~1.6 m/s would launch the body
  off a vaulting stance leg — the same reason people switch gaits).
* **Torso** — SIMBICON-style stance-hip control: the pelvis is servoed upright by the loaded leg's hip
  muscles with the reaction on the stance thigh (an internal torque — it cannot add momentum).
* **Balance reserve** — small, explicitly bounded "virtual" forces standing in for what a richer foot/ankle
  model would provide; bounded by the support margin and disabled whenever the feet can't push (air, falls).
* **Reflexes** — arm windmilling and abduction under threat, head tuck, reaching for nearby surfaces and
  gripping them (force-limited attachment that can tear loose), bracing toward the ground, going limp on
  hard impacts.
* **Get-up** — staged and force-bounded: roll to prone if supine, hands and knees, kneel, rise over the
  feet. Aborts back to a fall if disturbed. Legs comply while the guide leads.
* **Physique matters** — mass, strength and muscle change accelerations, turn rates, step reach, muscle
  stiffness, peak joint torques, jump height and landing tolerance.
* **Idle life** — breathing (rate/depth follow exertion and threat), weight shifts every few seconds,
  postural sway noise, blinks, gaze and glances.

### Skin
SDF anatomical volumes (round cones / ellipsoids, smooth unions, subtracted eye sockets) are polygonised
with a narrow-band block-sparse surface-nets mesher. The same field yields skin weights (ownership
softmax, top 4 bones), per-vertex muscle IDs, breathing and soft-tissue masks, and smooth garment
coverage (shirt, trousers, shoes, hair) that also thickens the field so hems read as cloth over skin.
The material adds muscle bulge from joint effort, breathing, soft-tissue inertia, and per-zone micro-normals.

## Verification
Headless scenario runs (Node, same code as the browser) over 12–16 s each:
stand, walk + stop, run (3.4 m/s) + stop, circular turn, jump, 60 N·s lateral shove (recovers in
2–3 steps), 150 N·s lateral and 120 N·s backward shoves (fall, roll over, get up), knock-down (get up).
All end standing. Cost ≈ 1.3–2 ms per 1/120 s physics step on a desktop CPU.

## Live Lab & Reusable Production Asset

- **Published lab:** `https://kalikeefbiz.github.io/BHLab/character/somatic/`
- **Engine entry point:** [`src/somatic/index.ts`](../src/somatic/index.ts) (zero DOM/WebGL dependencies in the physics, skeleton, motor controller, and SDF skin modules)
- **Unit tests:** [`tests/unit/somatic.test.ts`](../tests/unit/somatic.test.ts)

### When to use Somatic
Reach for `src/somatic` when a task benefits from **clip-free physical human motion, disturbance recovery, or physique-scaled body dynamics**:
- Prototyping or validating balance, shove/trip/knock-down reactions, staged get-up, or surface bracing/gripping in headless Node/Vitest runs without authored mocap clips.
- Testing how body proportions (`height`, `mass`, `muscle`, `fat`, `strength`) alter acceleration, turn rate, step reach, jump height, and recovery margins.
- Generating parametric, bone-weighted SDF body meshes (`buildBodyData`) with muscle/breathing/soft-tissue masks for procedural characters or shader experiments.

### Headless Node / Agent Usage
```ts
import {
  World,
  Skeleton,
  MotorController,
  DEFAULT_PHYSIQUE,
  V3,
  type Intent,
} from "../src/somatic";

const world = new World();
const sk = new Skeleton(world, { ...DEFAULT_PHYSIQUE, mass: 85, strength: 1.1 });
const ctrl = new MotorController(world, sk);
const idle: Intent = { move: new V3(), run: false, crouch: false, jump: false, lookAt: null };

for (let i = 0; i < 240; i++) {
  ctrl.update(1 / 120, idle);
  world.step(1 / 120);
}
console.log(ctrl.telemetry());
```

## Honest limits
* Not a full musculoskeletal model: joints are torque-limited PD muscles plus a bounded balance reserve.
* Feet are rigid; no toe joint. Hands have no articulated fingers in the physics.
* Clothing and hair are shaded surface layers, not simulated cloth/strands.
* Climbing, vaulting, fighting, cover and vehicles are not implemented; the stairs/crate/rail/wall exist
  for reaching, stepping and bracing.
