# Motion Lab III · Milestone 02

Black House Lab • Astra A01 • 14 December 2026 • Independent development build

[Open the showroom](https://kalikeefbiz.github.io/BHLab/character/3/) · [Download the kit](https://kalikeefbiz.github.io/BHLab/astra/Astra.zip)

**Production acceptance remains open.** This build improves changes of direction, rising steps, release timing and close inspection. It retains seven directly controllable areas, the 68-node body, two mesh densities, 13 shape corrections and 19 motion clips. The Blender source and clips were regenerated with this controller.

## What improved

| Measured on the same input | 01 | 02 |
| --- | ---: | ---: |
| Largest terrain joint change in one tick | 114.44° | 26.27° |
| Largest handling joint change in one tick | 28.80° | 19.33° |
| Largest combat joint change in one tick | 43.44° | 27.24° |
| Joint changes exceeding 40° during the 60-second route | 8 across 7 ticks | 0 |
| Repeated pelvis positions in 300 intervals at 0.1× | 270 | 0 |
| Largest displacement between those replay samples | 73.25 mm | 7.32 mm |

The turn correction keeps one angle arc while crossing ±180°. The gait planner checks intermediate risers and begins heel lift before full leg extension. Phase changes now ease across steps so hand and hip motion follow a rescheduled support foot. Grip release starts opening the fingers as the object detaches.

The repeatable trial measures local quaternion changes at 60 Hz. Area changes and warm-up are excluded. A separate playback test samples a running segment at tenth-tick increments. The 40° check flags abrupt movement. It cannot establish that the remaining angles are natural. See the [original sample](evidence/02/continuity-M01.json) and [new sample](evidence/02/continuity-validation.json).

## Inspect the evidence

Use the pulse control to inspect the signed sole gaps and estimated center of mass during movement or replay. The speed menu steps by single simulation frames. A direct browser check on the phone layout advanced from frame 149 to frame 150. The diagnostic results on both densities were checked against an independent vertex evaluator using 82 samples per density across ground contact, stairs and flight. Agreement was within 0.0025 mm. The floor and stability models themselves remain approximations.

Each sheet shows twelve equally spaced frames from the WebGL room. Ticks are labeled from the start of their own sequence. These runs use the mobile mesh. Free inspection remains available from every angle in the showroom.

[Walk](evidence/02/walk.jpg) · [Sprint](evidence/02/sprint.jpg) · [Stairs](evidence/02/stairs.jpg) · [Vault](evidence/02/vault.jpg) · [Climb](evidence/02/climb.jpg) · [Landing roll](evidence/02/roll.jpg)

**Review findings.** The rear hand approaches the hip closely during the sprint. The vault holds a tight leg tuck for too long. The roll still has a fast hand approach. The greatest sampled non-root landmark travel was about 324 mm within a single tick in the roll. Contact and pacing through those phases need additional work. The handling regression checks caught 17.59 mm penetration in a rejected case-release revision. The corrected release was rechecked against both meshes.

## Asset validation

| Check | Observed result |
| --- | --- |
| Field | 12,497 vertices, 24,990 triangles, 934,996 bytes in the bind GLB |
| Study | 30,002 vertices, 60,000 triangles, 2,216,912 bytes in the bind GLB |
| Animated GLB | 19 actions, 2,406,068 bytes |
| Khronos glTF Validator | Zero errors, warnings or informational issues across all three files |
| Reopened Blender 4.3.2 scene | Two meshes, 68 bones, 19 actions, 6,460 sampled joint checks, maximum position error 0.00113 mm |
| Weight normalization | Maximum absolute error below 0.000000045 |
| Runtime contracts | 23 passed including seeded interruptions, traversal in both directions, retargeting and the seven-area trial |

## Contact and deformation

A CPU reproduction of the dual-quaternion skin evaluates the Field surface at 60 simulation steps per second. Values are maximum sampled depth into the test surface. The measurements cover specific paths and heights, with no guarantee for other approaches or contacts between samples.

| Sequence | Maximum depth |
| --- | ---: |
| Walk, jog, run, sprint on flat ground | 2.43 mm |
| Sprint reversal | 2.86 mm |
| Stairs to ramp / descent | 2.66 / 2.43 mm |
| Uneven lane | 8.12 mm |
| Forward / backward fall | 0 / 1.01 mm |
| Vault / standard climb | 7.33 / 0 mm |
| Interrupted vault / pull-up / mantle | 9.39 / 0 / 8.33 mm |
| Ledge descent | 2.43 mm |
| Sprint jump to roll and forward travel | 3.86 mm |

The measured locked forefoot marker had less than 0.01 mm of consecutive-tick drift in each flat forward gait. This measures a contact anchor. The rest of the sole can still pivot or slip. Minimum head clearance during the sprint jump and roll sequence was 93.32 mm. The handling test sampled 165 ticks for each prop on each mesh. Peak overlaps against the modeled handles were 1.10 mm for Rod, 0.29 mm for Drum, 0.62 mm for Case and 0.52 mm for Tracker. Geometry outside those proxies and arbitrary object orientations need further tests.

Signed triangle volume in the bind pose was 82.84 L. Sampled changes were +0.26% idle, +2.34% squat, +0.41% arms raised, +2.11% flex, +2.70% kick, +1.88% fall and −2.08% during traversal. Local collapse and self-intersection can occur even when overall volume changes little.

[Surface and grip data](evidence/02/surface-validation.json) · [Blender comparison](evidence/02/native-validation.json) · [GLB checks](evidence/02/glb-validation.json)

## Performance

No iPhone 13 or physical iOS device was available. The 30 FPS minimum and sustained 60 FPS goal remain unverified. A layout emulation cannot establish iPhone performance.

**Browser field test.** The frozen 01 release ran Chromium 156.0.8078.79 on Linux with SwiftShader software graphics, 390 × 664 CSS pixels at DPR 3, the Field mesh, shadows and adaptive resolution. After warm-up, 3,600 fixed steps across all seven areas generated 654 frame intervals over 230.824 wall seconds. Effective rate was **2.83 FPS**, median 316.7 ms, p95 683.3 ms. Median simulation and recording time per batch was 1.5 ms, p95 9.2 ms. The earlier 4.12 FPS pilot preceded final shader changes. Neither achieved 30 FPS in this software environment. Frame time above 100 ms slows simulation. [Download the browser summary](evidence/device-M01.json).

**Isolated rendering.** A development measurement synchronized a fixed-pose 390 × 664 drawing buffer after each render. Median time on SwiftShader was 303.5 ms complete, 282.4 ms with cast shadows off, 102.4 ms for the room alone and 186.1 ms for the actor alone. Disabling multisampling reduced the full median to 260.0 ms. The production preset retained multisampling and shadows. These serialized readback measurements exclude browser composition.

**Controller only.** On Node 24.22.3, Intel Xeon Platinum 8573C, two-core CPU quota, an early 02 candidate ran one and four actors after a full warm-up lap. For one actor, 10,800 updates measured 0.0478 ms median and 0.657 ms p95. For four actors, 7,200 group updates measured 0.1737 ms median and 1.9051 ms p95. The worst four-actor update reached 47.3056 ms. These timings include the pose ring and palette. They exclude rendering and do not measure displayed frame rate. [Read the full distributions](evidence/02/controller-validation.json).

On a physical device, run Settings → Device test. Save the frame samples and note model, OS, power mode and thermal conditions. Use 15 laps to assess sustained performance.

## Remaining risks

- The generated triangulated surface needs artist review, production edge flow, garment tests, UV work and a facial rig before content production. The muscle shapes approximate contraction.
- The balance model combines controlled angular dynamics, support contacts and posed recovery. A fully joint-driven active ragdoll, arbitrary collision geometry and self-collision remain open.
- Ledge and obstacle interactions use known box geometry. Finger conformation is tuned to the supplied objects. Independent external objects and rotating platforms need broader support.
- The motion library and synthetic BVH fixture exercise integration. Real capture calibration, transition polish, foot roll and multi-character testing remain necessary.
- Inspect the raw data in the kit under tools/astra. The surface, Blender, GLB and device records describe different checks. No automated pass substitutes for a movement director's review.
