# Vesper · MC 03 street motion

[Compare the walk](https://kalikeefbiz.github.io/BHLab/stride/?motion=walk&show=both) · [Compare the run](https://kalikeefbiz.github.io/BHLab/stride/?motion=run&show=both)

The comparison replays both recordings on the same character and camera. Use the round arrow to line up the right heel strikes. The two takes loop independently at recorded speed. With both visible the timeline follows Vesper. Choose a single take for its full timeline. Drag to orbit, pinch to zoom and use the arrows to move one recorded tick at a time. The chart opens the measurements and links to the live character. The hero page links back via Inspect → Compare strides.

## 01 · Forward stride

[Walk at 1.6 m/s](https://kalikeefbiz.github.io/BHLab/hero/?motion=walk&view=side#scan) · [Run at 4.2 m/s](https://kalikeefbiz.github.io/BHLab/hero/?motion=run&view=side#scan) · [Walk the cast](https://kalikeefbiz.github.io/BHLab/bodies/?motion=walk) · [Inspect one body](https://kalikeefbiz.github.io/BHLab/bodies/?motion=run&view=side#male-heavy)

Drag to orbit. Pause at heel strike or open Inspect on the hero and slow playback to a quarter. Try changing from run to walk and stopping. The controller stays live as the requested pace changes. The studio and body viewer use the city's 60 Hz simulation step and interpolate the display between solved poses.

| MC 03 on level ground | Walk 00 | Walk 01 | Run 00 | Run 01 |
|---|---:|---:|---:|---:|
| Steps per second | 2.46 | 2.06 | 3.63 | 2.84 |
| Track width, cm | 18.6 | 10.6 | 18.6 | 8.6 |
| Foot pitch at landing, toes up | 0° | 19.2° | 0° | 15.0° |
| Foot pitch on last loaded frame, heel up | 12.7° | 38.4° | 8.1° | 47.1° |
| Knee flexion near passing | 32.1° | 9.3° | 50.2° | 48.8° |
| Peak forward thigh | 42.6° | 33.0° | 72.1° | 43.6° |
| Peak rear thigh | 28.1° | 26.0° | 23.3° | 32.0° |
| Peak chest turn from heading | 2.8° | 7.6° | 3.4° | 10.8° |
| Median chest inclination | 4.8° | 2.3° | 14.3° | 8.0° |

### What changed

The controller chooses a longer beat on clear forward ground. It keeps a world-space footprint, rocks the ankle about the heel, then uses the forefoot as the support point. Projection follows the actual low-top sole profile. The pelvis can pass over an extended leg. The trailing leg folds behind before the shin swings through. A narrower step, opposing chest turn, loose wrist and a partial curl give the walk its own sway. The run has more elbow drive relative to the torso, a taller trunk and a longer airborne reach. Turning, reversing, side steps, balance reactions and stairs can still use shorter placements.

### Measurement and replay

- Take 00 uses the shared controller at `bb85374`. Both takes exclude the separate city overlay. City commit `8cd38ec` synced 01, removed the overlapping additive run pose and eased the jump transition.
- Each test advances for two seconds, samples seven more at 60 Hz and saves only complete cycles from right heel contact to right heel contact. The metrics in each index cover the seven-second window. Landing, departure and track width are medians at contact events. Passing flexion is the median while the loaded ankle is within 46 mm longitudinally of its hip.
- `public/stride/takes/NN` holds immutable Float32 recordings in little-endian order. Each sample has the packed pose (root recentered in X and Z, local quaternions, correctives), followed by controller travel in metres and right and left minimum shoe heights in metres. The camera can move independently. Cadence is never rescaled.
- The maximum loaded low-top gap for 01 was 0.49 mm walking and 0.58 mm running in this test. Horizontal drift of the active support point rounded to 0.00 mm between consecutive ticks on the same pivot. This excludes the heel to forefoot changeover. The raised forefoot necessarily moves while the heel is bearing weight.
- Run `npm run test:stride` for the live pace, plant and posture contracts at 60 and 90 Hz. Run `node tools/stride/capture.mjs /tmp/new-take` for a new recording, optionally passing a separate checkout's `character/3` directory as the final argument. The script refuses to overwrite a recorded take. `npm run astra:measure` separately tests the lab mesh and terrain.
- `node tools/stride/browser.mjs http://127.0.0.1:4345/ /tmp/check` exercises the phone controls in a 390 × 844 Chromium touch viewport. Set PW_CHROMIUM for a different binary. These checks do not establish iPhone frame rate or heat stability.

### Open at this milestone

The walking thigh still comes a few degrees above a conservative 30° target at the player's brisk pace. Ground tests here represent the MC shoes on a flat surface. The fitted cast, close contacts during aim, direction changes under acceleration, traversal and the city overlay need separate validation. A physical iPhone 13 run remains outstanding.

## 02 · Arm contact and fitted shoulders

[Inspect one hand](https://kalikeefbiz.github.io/BHLab/hero/?gun=one&view=arms#scan) · [Inspect two hands](https://kalikeefbiz.github.io/BHLab/hero/?gun=two&view=arms#scan) · [See the heavy build](https://kalikeefbiz.github.io/BHLab/bodies/?gun=one#male-heavy) · [Replay 01](https://kalikeefbiz.github.io/BHLab/stride/?take=01&show=both)

The comparison defaults to 02. Open Measurements to switch revisions. The MC's cadence, foot placement and lower-body angles match 01. The sleeve has more room to pass the ribs and the arm crosses inward later during the run. The live hero's Inspect arm contact view follows the hand or chest. Tap Full body to return, or orbit and zoom to inspect from another angle.

The left forearm takes an outward path around the ribs during a raise. The shoulder comes forward as the fist crosses in front of the body. The support hand cups the underside of the prop hand with different flexion for each digit. Its thumb stays outside the opposing fingers. Both wrist targets draw back together if either shoulder would exceed reach. Switching stances starts from the actual blended pose.

The cast already had a per-body shoulder width. Narrow frames now bring the upper-arm joint centres another 3–10.64 mm inwards per side under the shoulder cap in rig space, with slight forward and downward travel. Link lengths from shoulder to wrist are unchanged. Skinning uses the original bind positions, so this pass requires no mesh bake.

### Validation

Run `node tools/stride/cast.mjs /tmp/contacts.json` from the repository root to reproduce [the measurements](../tools/stride/contact-report.json). The offline pass reshapes the actual garment and hand meshes, projects the corrective displacements to signed micrometres, evaluates the joint palette and checks crossing triangles.

- The scanned MC plus 13 fitted bodies supplied 2,940 samples at idle, 1.6 m/s and 4.2 m/s. At each speed the test samples ten poses each for unarmed movement, one hand and two hands, and twenty consecutive simulation steps during each raise. The selected regions had no triangle crossings in this run.
- The one-hand test covers the left hand and the forearm portions of the base skin and sleeve against the trunk, hoodie and tee. The two-hand test compares the sculpted hands, nails and opposite cuffs. Both checks run during the raise. With both hands in place, the nearest sampled thumb vertex to the other hand was 0.80–2.56 mm away across the set. This is vertex-to-triangle distance, with a separate triangle crossing test.
- A separate 230-tick sequence interrupts the raise, changes support, lowers and re-raises. Peak local rotation per 60 Hz tick was 23.07°. Live tests also check that changing the requested pose without advancing time introduces no jump.
- The regions exclude shared seams and coplanar triangles. These measurements do not cover every custom garment, named character, prop contact, turn or frame. The browser checks are emulated. Physical iPhone performance remains unverified.

### City handoff

Pull this revision of BHLab. From the city checkout use `node scripts/sync-astra.mjs ../BHLab`. Relative to city `8cd38ec` the expected runtime changes are `src/astra/motion.js`, `src/astra/pose.js` and `src/astra/bodies/fit.js`. Keep the duplicate run styling disabled. No controller speed changes are required.

The city owns vault and climb. With both projects installed, run `node tools/stride/traversal.mjs ../Hood-Hero-Lab /tmp/crossings.json` here to exercise the city's actual authored layer against all 13 fitted skeletons. It tests seven moves at full layer weight. It also reports scaled shoe and palm samples. A checkout with the separate city patch is identified by `fittedCrossing`. The tool leaves the city checkout untouched.

## 03 · Sprint revision

[Run side by side](https://kalikeefbiz.github.io/BHLab/stride/?motion=run&show=both&take=03) · [Previous take](https://kalikeefbiz.github.io/BHLab/stride/?motion=run&show=both&take=02)

Keith described 02 as a slow hobble. At the same city speed of 4.2 m/s, 03 takes 3.53 steps per second, up from 2.84. The shorter recovery keeps the ankle behind the pelvis early, followed by a quicker return. The torso leans 9.8° and the pelvis drops less during loading. Peak rear thigh extension reaches 27.9°. Flight occupies 29.8% of the sampled time. The walk keeps its previous measured cadence and joint angles. The city controller still sets travel speed.

The 02 garment and grip report covers that version. A new cadence can change the phases at which the hands pass the body. Physical iPhone performance and visual approval of 03 remain open.

## 04 · Sprint recovery

[Compare 03 and 04 at quarter speed](https://kalikeefbiz.github.io/BHLab/stride/?motion=run&base=03&take=04&show=both&slow)

The side view in Keith’s clip shows the ankle staying high behind the knee as the thigh comes through. Take 04 adds a smooth rise during the middle of the forward swing. The effect blends in between 2.15 and 4.2 m/s and fades out before contact. The existing leg solver handles the knee. The clip guides the pose and timing within the step. The cadence remains that of take 03.

At 60 Hz on level ground, peak swing knee flexion increases from about 101° to 130° and peak forward thigh angle from 41.7° to 57.8°. Both takes run at 4.2 m/s and 3.53 steps/s. The 1.6 m/s walk recordings match byte for byte. These are controller measurements on MC 03. Device performance and clipping across the full wardrobe still need separate checks.
