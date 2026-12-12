# KINESIS — Real-Time Human Character Technology

**KINESIS** is an original, from-scratch biomechanical digital human engine built for Black House's `/character/` laboratory (`src/kinesis/`). It is designed as a reusable, engine-agnostic TypeScript simulation core paired with a procedural sculpted Three.js rig and an iPhone-first interactive studio testbed.

## Architecture (`src/kinesis/`)

| Module | Responsibility |
| --- | --- |
| `math.ts` | Deterministic 3D vector/quaternion math, anatomical joint-limit clamping, and PD (Proportional-Derivative) torque-servo integrators |
| `skeleton.ts` | 22-bone anthropometric humanoid skeleton (1.80 m stature), forward kinematics, mass-weighted Center of Mass (`CoM`), Extrapolated CoM (`XCoM` / Capture Point), Support Polygon (`BoS`), and analytical 2-bone IK with soft-reach damping |
| `muscles.ts` | 15-group physiological muscle recruitment model with asymmetric onset/relaxation dynamics driving real-time tissue bulge and the X-Ray heatmap |
| `environment.ts` | Analytical 3D collision & spatial interaction world (6-step staircase, 17.5° ramp, vault/cover barrier, brace wall, climb ledge, dynamic physics crates, swinging impact pendulum, open-frame tactical buggy) |
| `secondary.ts` | Unconditionally stable Verlet chains with body-capsule collision for hair and tactical clothing straps |
| `engine.ts` | Fixed-step 120 Hz active-ragdoll & Dynamic Motion Synthesis (DMS) controller: living idle, grounded terrain locomotion, Euphoria protective stepping, wall-brace hand IK, compliant ragdoll fall & autonomous get-up, vaulting, climbing, cover, vehicle entry/exit, and kinetic strikes |
| `characterMesh.ts` | Procedural anatomically lofted Three.js human rig with live muscular deformation, Verlet secondary meshes, per-bone raycast hitboxes, and toggleable X-Ray skeleton/muscle heatmap |
| `arenaScene.ts` | Studio-lit architectural test soundstage and real-time 3D biomechanics telemetry overlay |

## Interactive Controls (iPhone & Desktop)

- **Move**: Floating left analog thumbstick (gentle = walk, mid = jog, full = sprint) or `WASD` / Arrow keys + `Shift`
- **Camera**: Drag anywhere on canvas to orbit, pinch or scroll to zoom, tap `Close` to toggle close-up anatomy framing
- **Direct Physical Shove**: Tap directly on any body part (head, chest, shoulder, thigh, shin) to inject a real physical impulse at that bone, or tap `SHOVE`
- **Context Actions**: Tap the primary amber action button (or `E`) — dynamically adapts to `VAULT`, `CLIMB`, `COVER`, `ENTER BUGGY`, `EXIT BUGGY`, or `STRIKE`
- **Lab Controls**: Tap `Lab` for 1-tap scenarios (*Wall Brace*, *Pendulum Hit*, *Vault Barrier*, *Stair Ascent*, *Tactical Buggy*, *High Drop*), targeted impulses, and live sliders for Gravity, Muscle Tone (PD Stiffness), Body Mass, and Time Scale
- **Inspection Toggles**: `0.3×` slow-motion, `X-Ray` skeleton + live muscle recruitment heatmap, and `HUD` 3D CoM/XCoM/Support Polygon vectors
