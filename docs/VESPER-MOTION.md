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
