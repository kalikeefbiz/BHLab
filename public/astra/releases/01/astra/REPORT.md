# Motion Lab III · Milestone 01

Black House Lab • Astra A01 • 14 December 2026 • Independent development build

[Open the showroom](https://kalikeefbiz.github.io/BHLab/character/3/) · [Download the kit](https://kalikeefbiz.github.io/BHLab/astra/Astra.zip)

**Acceptance remains open.** This first public build lets an animator inspect the body, interrupt the controller, compare contact behavior and take the assets into Blender. The strongest evidence so far concerns asset integrity and controlled contact cases. Production animation quality and sustained performance on a physical iPhone 13 have yet to be demonstrated.

## What changed

The new character has an independently generated continuous body, a 68-node hierarchy, two skinned densities, 13 driven shape corrections and 19 portable motion clips. A fixed-step controller runs seven directly controllable test areas with replay, slow motion, orbit and close-up inspection. Labs I and II keep their own entries and content.

Try a sprint reversal, run up and down the steps, interrupt a mantle with F, compare a shove against the support wall with one in open space, carry and tilt the two-handed case, or inspect individual digits in Anatomy. Use the inert tracker to test upper-body layers. The help panel links the runtime assets and editable Blender scene. The kit includes a separate minimal clip player and source.

Contact measurements guided revisions during development. Correcting vertical travel at step-off reduced a sampled one-tick pelvis jump from 2.249 m to 81.35 mm on the ledge descent. Revised grip alignment reduced the worst observed moving handle overlap from about 32 mm to 1.10 mm in the test sequences. Rebalancing muscle corrections reduced whole-body volume change in the kick pose from +4.46% to +2.70%. These are specific regression cases. General collision handling, responsive side impacts and animation quality still warrant work.

## Asset validation

| Check | Observed result |
| --- | --- |
| Field | 12,497 vertices, 24,990 triangles, 934,996 bytes in the bind GLB |
| Study | 30,002 vertices, 60,000 triangles, 2,216,912 bytes in the bind GLB |
| Animated GLB | 19 actions, 2,406,068 bytes |
| Khronos glTF Validator | Zero errors, warnings or informational issues across all three files |
| Reopened Blender 4.3.2 scene | Two meshes, 68 bones, 19 actions, 6,460 sampled joint checks, maximum position error 0.00291 mm |
| Weight normalization | Maximum absolute error below 0.000000045 |
| Runtime contracts | 18 passed including seeded interruptions, traversal in both directions, retargeting and the seven-area trial |

## Contact and deformation

A CPU reproduction of the dual-quaternion skin evaluates the Field surface at 60 simulation steps per second. Values are maximum sampled depth into the test surface. The measurements cover specific paths and heights, with no guarantee for other approaches or contacts between samples.

| Sequence | Maximum depth |
| --- | ---: |
| Walk, jog, run, sprint on flat ground | 2.43 mm |
| Sprint reversal | 2.86 mm |
| Stairs to ramp / descent | 2.66 / 2.43 mm |
| Uneven lane | 8.12 mm |
| Forward / backward fall | 0 / 1.02 mm |
| Vault / standard climb | 7.33 / 0 mm |
| Interrupted vault / pull-up / mantle | 9.29 / 0 / 8.33 mm |
| Ledge descent | 2.43 mm |
| Sprint jump to roll and forward travel | 3.86 mm |

The measured locked forefoot marker had less than 0.01 mm of consecutive-tick drift in each flat forward gait. This measures a contact anchor. The rest of the sole can still pivot or slip. Minimum head clearance during the sprint jump and roll sequence was 93.32 mm. The handling test sampled 165 ticks for each prop on each mesh. Peak overlaps against the modeled handles were 1.10 mm for Rod, 0.29 mm for Drum, 0.62 mm for Case and 0.52 mm for Tracker. Geometry outside those proxies and arbitrary object orientations need further tests.

Signed triangle volume in the bind pose was 82.84 L. Sampled changes were +0.22% idle, +2.18% squat, +0.38% arms raised, +2.07% flex, +2.70% kick, +1.88% fall and −2.08% during traversal. Local collapse and self-intersection can occur even when overall volume changes little.

## Performance

A pre-publication browser pilot used Chromium 156.0.8078.79 on Linux with SwiftShader software graphics and Playwright's iPhone 13 layout at 390 × 664 CSS pixels, DPR 3. The Field mesh, shadows and adaptive resolution were enabled. Across seven areas, 3,600 fixed steps produced 681 frame intervals over 165.41 wall seconds. Effective rate was **4.12 frames/s**, median 233.3 ms, p95 516.6 ms. Median CPU time for a batch of simulation and recording was 1.0 ms, p95 7.0 ms. The cap on catch-up steps slows simulation during long frames. The pilot predates final shader and corrective changes.

**Physical iPhone 13 validation is outstanding.** These Linux software-renderer measurements fall below the 30 FPS floor and do not predict Safari or Apple GPU performance. No 30 or 60 FPS device acceptance is claimed. In Settings, run the built-in device test, save the frame record and note the device model, iOS version, power mode and thermal conditions. Use the longer trial for sustained performance.

## Remaining risks

- The generated triangulated surface needs artist review, production edge flow, garment tests, UV work and a facial rig before content production. The muscle shapes approximate contraction.
- The balance model combines controlled angular dynamics, support contacts and posed recovery. A fully joint-driven active ragdoll, arbitrary collision geometry and self-collision remain open.
- Ledge and obstacle interactions use known box geometry. Finger conformation is tuned to the supplied objects. Independent external objects and rotating platforms need broader support.
- The motion library and synthetic BVH fixture exercise integration. Real capture calibration, transition polish, foot roll and multi-character testing remain necessary.
- Inspect the raw data in the kit under tools/astra. The surface, Blender, GLB and device records describe different checks. No automated pass substitutes for a movement director's review.
