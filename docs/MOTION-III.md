# Motion Lab III · The Human Standard

Black House Lab · Astra A01 · December 2026

A01 is an independently authored, adult-proportioned character and movement reference. The seven areas use the same articulated mesh, skeleton and motion evaluator. This is a working foundation for integration trials. Physical iPhone performance, production art topology and broader interaction coverage remain open. Read the validation report before planning a production rollout.

[Open the showroom](https://kalikeefbiz.github.io/BHLab/character/3/) · [Download the independent kit](https://kalikeefbiz.github.io/BHLab/astra/Astra.zip) · [Validation report](https://kalikeefbiz.github.io/BHLab/astra/REPORT.md)

## Run the kit

Unzip the download. In the extracted `Astra` folder, serve the prebuilt files locally. No build or package registry is needed for playback.

```sh
python3 -m http.server 7070 --bind 127.0.0.1 --directory public
```

Open [the showroom](http://127.0.0.1:7070/character/3/) or [the clip player](http://127.0.0.1:7070/example/). Use a browser with WebGL 2 and HTTP delivery. The clip player switches between translating and in-place playback and can blend an upper-body guard over another action.

For editing and rebuilding the kit, use Node 22.12 or newer, run `npm install`, then `npm test` and `npm run build`. The static assets remain in `public/astra/`. On Linux, `sha256sum --check SHA256SUMS` verifies the original files before editing. Rebuilding changes checksums.

In the full BHLab repository, use `npm ci`, `npm run dev` and open `/character/3/`. For a Pages build use `VITE_BASE_PATH=/BHLab/ npm run build`. The export command is `npm run astra:kit`. The repository keeps the example source in `tools/astra/example/` and relocates it to `example/` in the export.

## First inspection

| Area | What to try |
| --- | --- |
| Locomotion | Select Walk, Jog, Run or Sprint. Stop sharply. Change direction. Enable Strafe and move backwards. Jump while sprinting to trigger a roll. |
| Terrain | Start straight ahead for six 150 mm risers, the landing and the descending ramp. Approach in reverse. Test the curbs and uneven lane on either side. |
| Traversal | Face the central obstacle and choose Vault / climb within 2.6 m. Repeat at the raised platform. The tall obstacle in the adjacent lane provokes a failed reach. |
| Balance | Push near the wall and again after moving away. Compare the two fall directions. Get up requests early recovery once ground contact is established. |
| Handling | Cycle Rod, Drum and Case. Stand at the starting mark facing the stand. Grip, tilt, walk, release and use Return to restage the prop. For close inspection select Right hand in the camera menu. |
| Combat | Switch between Melee and Tracker. Inspect guard, punch, kick, block, ready, aim, recoil pulse and disturbance states. The two-handle tracker has no firing or damage logic. |
| Anatomy | Flex, reach and squat separately and together. Select Fingers for individual digit flexion. Switch between calibration markings and neutral clay. |

### Controls

- Move with the thumbstick, WASD or the arrow keys. Hold Shift for sprint or Alt to strafe. Q and E turn during a held stance. Space jumps. E also addresses the traversal action in its area. G toggles the handling action. Number keys 1–7 select areas.
- Orbit by dragging. Pinch or use the wheel to zoom. Pan with two fingers or a right-button drag. In Aim, drag to steer the upper body, continue past the yaw limit to turn, and use two fingers or Shift-drag to orbit.
- Use the right rail for camera views, the skeleton, material inspection, contacts, a clean view and reset. H toggles the clean view. R restarts the current area. Settings can hide the obstacle render while leaving collision active.
- P pauses playback. Drag the timeline or play back recent motion and change speed between 0.1× and 1×. Go live returns to the unchanged simulation. Movement or another action resumes control. Replay is a ten-second rolling pose record, cleared on area change.
- F or Settings → Apply disturbance perturbs the body. A strong impulse or disruption during a committed traversal can force a fall. Some committed actions deliberately lock steering until recovery.
- Contacts mark the ankle projection in green near the surface and orange in swing. The larger central reference follows the pelvis projection. These markers are inspection aids. The offline surface tests measure actual sampled vertices.
- Settings selects geometry, adaptive drawing resolution, cast shadows and wireframe. Export timings saves a local JSON file. There is no account, upload, analytics service or external runtime model request.

## Asset contract

| File under `public/astra/` | Contents |
| --- | --- |
| `Astra.blend` | Native Blender 4.3.2 source, two editable mesh objects, vertex groups, one armature, 13 driven corrective keys and 19 actions |
| `field.glb` | Mobile rig, 12,497 vertices, 24,990 triangles, 68 joints, four weights per vertex |
| `study.glb` | Studio rig, 30,002 vertices, 60,000 triangles, identical hierarchy and shape ordering |
| `Astra.glb` | Mobile geometry with 19 reusable, 30 Hz, local quaternion actions, root travel and shape-weight curves |
| `REPORT.md` | Measurements, scope, limitations and device acceptance plan |

All dimensions in the runtime and GLBs are metres. +Y is up, +Z is forward, +X is the subject's left. The nominal bind height is 1.834 m. Rest rotations are identity. The GLB uses local rest translations, while `character/3/rig.json` records **absolute** bind positions and parent names. Convert to local offsets by subtracting the parent position. Quaternion arrays use XYZW. Blender uses Z up, maps the runtime point to (x, −z, y), and stores bone-local WXYZ quaternions with its own bone basis.

### Skeleton and sockets

The table in `tools/astra/skeleton.csv` gives the joint index, name, parent and both absolute and parent-relative bind coordinates in metres. The 68 nodes include helper endpoints. The terminal markers and jaw are reserved for attachments and later extension. Side suffixes are anatomical `.L` and `.R`. Three's GLTFLoader removes periods from object names. The player accepts both spellings.

| Chain | Role |
| --- | --- |
| `root → pelvis → lumbar → spine → chest → neck → head → jaw` | Eight central transforms. Root combines translation, yaw and gross fall rotation. Pelvis is the hip reference. The jaw is a reserved socket. |
| `chest → clavicle → upperArm → forearm → twist → hand` | Five added nodes per side. Twist distributes pronation. The wrist and palm solve after the arm. |
| `hand → {thumb,index,middle,ring,little}1 → 2 → 3 → 4` | Twenty added nodes per side. The first three links articulate. The fourth marks the distal endpoint. |
| `pelvis → thigh → shin → foot → toe → tip` | Five added nodes per side. The toe pivots at the forefoot and tip marks the distal end. |

For equipment, follow `rig.b['hand.R'].p` and `.q` with an item-specific local transform. Clothing can share the same reference skeleton and bind inverses after transferring weights and corrective displacements. The supplied neutral surface has no production garment topology, facial shapes or UV texture set.

Corrective order is `Breath`, then `Flex, Elbow, Knee, Load, Raise, Hip` for L, then the same six for R. The app computes these channels from breathing phase, joint bend and effort. The GLBs store sparse position deltas. Each displacement lies along the source normal, so the runtime packs 13 scalars into four vertex attributes. A 136-texel floating point palette supplies two quaternions per bone. The skin shader aligns quaternion signs to the strongest influence before blending, normalizes the real part, rotates the rest normal and applies the rigid displacement. The shadow pass uses the same deformation. Standard GLB viewers generally use linear skinning and the neutral material, so extreme bends and markings can differ from the showroom.

### Actions

- **Cycles** include Idle, Walk, Jog, Run and Sprint. Locomotion has root travel. The final portion closes residual phase and breath differences.
- **Body studies** include Jump, Squat, Biceps and Overhead.
- **Interaction and response** include Grasp, Carry, Tracker, Guard, Brace, Prone recovery and Supine recovery.
- **Traversal** includes Vault, Mantle and Running roll.

Clips contain the character. Props, walls and ground reactions belong to the runtime environment. Refit contacts to the destination geometry. Large root excursions are expected during rolls and recoveries. Use one source of horizontal travel at a time to avoid double displacement.

## Runtime integration

The independent example uses Three.js 0.170.0. The controller can be evaluated headlessly. Its coordinate frame is already world space, so a custom renderer should leave the mesh transform at identity unless it applies the same parent transform to all contacts and props.

```js
import { Motion } from './character/3/motion.js'
import { V } from './character/3/rig.js'

const terrain = {
  id: 0, spawn: V(0, 0, 0), heading: 0, radius: 28,
  blocks: [],
  height: (x, z) => 0,
}
const actor = new Motion(0, terrain)
let debt = 0
function advance(frameSeconds, worldDirection) {
  debt += Math.min(frameSeconds, 0.10)
  while (debt >= 1 / 60) {
    actor.tick(1 / 60, { move: worldDirection, speed: 2.65 })
    debt -= 1 / 60
  }
  return actor.rig.skin()
}
```

Pass a world-space direction of length 0–1. Supported inputs include `speed` in m/s, `strafe`, `heading`, `look` and `elevation` in radians. Use `actor.do('jump')` for discrete actions, `actor.impulse(V(x,0,z))` for a horizontal disturbance in controller units and `actor.setOrigin(x,z,yaw)` to re-establish foot support. The sample collision adapter handles a circular room, box footprints and continuous height queries. Its explicit obstacle kinds and axis-aligned edges are defined in `world.js`. Replace this adapter with engine sweeps, contact normals and moving-platform transforms for a general world.

`rig.b[name].local` stores a local rotation. `.q` and `.p` are world rotation and position. Evaluate `rig.fk()` after direct local edits. The output of `rig.skin()` is a reused Float32Array. Do not retain it as immutable pose history. Copy it or use `rig.pack` and `rig.unpack` with `poseSize`. The ring recorder stores the prop transform and basic state as well.

### Authored clips and mocap

```js
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { player, blend, upperBody, difference } from './character/3/clips.js'
import { Rig } from './character/3/rig.js'

const { animations } = await new GLTFLoader().loadAsync('/astra/Astra.glb')
const get = name => player(animations.find(c => c.name === name))
const walk = get('Walk')
const guard = get('Guard')
const output = new Rig()
output.copy(walk.sample(0.34, { inPlace: true }))
blend(output, guard.sample(0.48), 0.8, { mask: upperBody })
const relative = difference(output, new Rig())
blend(output, relative, 0.1, { additive: true, mask: upperBody })
```

Each player reuses one pose. Copy before sampling again. For looped root motion, accumulate `player.displacement` for each full cycle. Set `loop: false` for one-shots. For clips with different bind axes, use explicit corrections and inspect the resulting rest pose.

```js
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js'
import { retargetBVH } from './character/3/clips.js'

const source = new BVHLoader().parse(bvhText)
const capture = retargetBVH(source, {
  pelvis: 'Hips', lumbar: 'Spine', chest: 'Chest', head: 'Head'
}, { scale: 0.01 })
const sampledPose = capture.sample(0.25)
```

Map target names to the actual performer names, including the limb chains. `scale` converts source translations to metres. Configure `basis` for scene axes and `alignment` for bone-specific rest corrections. The adapter mutates the imported skeleton while evaluating it. It was tested with a minimal synthetic BVH. A film or game capture set still needs calibration, contact cleanup and verification.

### Editing and rebuilding

1. Open `Astra.blend`. Select **Astra Rig** in the Outliner. Choose an action in the Action Editor and set the playback range to its frame range. Use Rest Position for mesh work. Only one density should be visible at once.
2. Edit vertex groups directly or modify the meshes' shape keys. The custom properties on Astra Rig drive corresponding keys on both densities. Existing action curves animate these properties. Duplicate the action before changing it.
3. To change the parametric source, edit the millimetre sections in `tools/astra/field.py` and update `landmarks.py` to match joint locations. The original procedure extracts a continuous surface from a mirrored signed-distance field and simplifies each density independently. `skin.py` diffuses weights over connected edges, sorts four influences and creates the sparse GLB targets. `hull.py` captures extremal contact samples from the bound mobile mesh.
4. Regeneration replaces the generated assets. Keep manual Blender edits separately. A custom body requires retuning the stride lengths, support proxy, grip dimensions and corrective masks. A change to rest rotations also requires a new inverse bind palette.

For the complete native rebuild, use a disposable Linux worktree with writable `/tmp`, Python 3.12, Blender 4.3.2 and Node 22.12+. Install the exact Python dependencies listed in the kit's `requirements.txt`. After the JS dependencies are installed, run the following from the project root.

```sh
python3 tools/astra/field.py
python3 tools/astra/skin.py
python3 tools/astra/hull.py
node tools/astra/bake.mjs
blender -b -t 2 --python-exit-code 1 -P tools/astra/blender.py
blender -b public/astra/Astra.blend -t 2 --python-exit-code 1 -P tools/astra/reopen.py
node tools/astra/validate.cjs
node --test tools/astra/contracts.mjs
node tools/astra/measure.mjs
```

The validator is a kit development dependency. In the full repository install `gltf-validator@2.0.0-dev.3.10` locally without changing the lockfile or run it from a separate prefix. The field and Blender scripts share intermediate files in `/tmp`. Run only one rebuild at a time. The GLBs and Blender scene are committed so CI does not require Blender.

## Provenance and release scope

The body field, landmark hierarchy, weights, motions, contacts, prop geometry, materials and showroom logic were authored for this commission. The independent export includes the platform's presentation tokens, icons and mode declaration. It does not copy Hood Hero geometry, rigging, animation or controllers. No historical laboratory is imported. The application uses Three.js and the locally served Inter and IBM Plex Mono fonts. Their notices are included in the kit. Use the [validation record](https://kalikeefbiz.github.io/BHLab/astra/REPORT.md) for measured limits before adopting the asset in a production content pipeline.

## Inspection notes for milestone 01

In Anatomy, open Fingers and select the left hand, right hand or both. Each side exposes independent values in `actor.fingers.L` and `actor.fingers.R`. Use the hand camera for close inspection. In the renderer the sparse position deltas become signed micrometre scalars along the bind normals, packed into 16-bit attributes.

In Settings use the device test for a repeatable route through all seven areas. The short trial measures 3,600 fixed updates after warmup. The sustained trial repeats the route 15 times. Keep the tab visible. Save the result while it is displayed and record model, OS, browser, power and temperature separately. See `public/astra/REPORT.md` for observed results and caveats.

## Milestone 02 · Inspecting contact in motion

In the showroom use the pulse icon to enable contact diagnostics. Pause with P, open the playback speed menu, then use −1 frame and +1 frame. Comma and period provide the same controls on a keyboard. A paused counter such as `f 61.5` means halfway from the 62nd to 63rd pose in the current ring. Frames are indexed from zero. The live renderer maintains one tick of visual history so it can interpolate high-refresh frames, slow playback and timeline scrubs. Simulation, baking and recorded contacts keep their original rates.

Each replay sample blends local rotations on the shortest quaternion arc and interpolates translation, pose corrections and continuous prop motion. Object changes and teleports remain discrete. `path.seek(index)` updates the review cursor. `path.sample(index)` leaves the cursor in place. Both return the same reused display object. Calling either overwrites the previous sample. Copy its Rig for persistent inspection.

The contact view samples every vertex below 130 mm in the loaded bind mesh. Its CPU calculation uses the same quantized shape attributes and palette as the visible character. R and L show the minimum height over the collision surface in millimetres. A red ring marks a depth greater than 5 mm, grey indicates clearance and green indicates a near-surface sample. Signed values are rounded to 0.1 mm. Edge measures the projected center of mass against a horizontal convex hull of sole samples between −15 mm and +8 mm. Negative values are outside. No perimeter is reported when fewer than three independent support points are available.

The orange point is an estimate. Normalized segment mass fractions follow the male reference in P. de Leva, 1996, [Adjustments to Zatsiorsky-Seluyanov’s segment inertia parameters](https://doi.org/10.1016/0021-9290(95)00178-6). Torso distribution, anatomical reference points and segment offsets are model-specific approximations. Hand and obstacle support, carried mass, contact forces and momentum are excluded from this static projection. A sprint can show a negative margin or no support.

### Reproducible checks

- Run `node tools/astra/continuity.mjs` for angular changes and a fixed 0.1× replay sample. Run the same file in an older extracted kit to compare controllers.
- Use `node tools/astra/controller.mjs` for synchronous CPU measurements of one and four evaluators, including the pose ring. This excludes GPU work.
- Run the development server on port 4345. `node tools/astra/sheets.mjs http://127.0.0.1:4345/character/3/ /tmp/astra-motion` exports profile sheets from that site. `node tools/astra/render.mjs` isolates rendering components with a single-pixel synchronization read. Use a production build and `device.mjs` for actual browser intervals.
- Browser scripts use Playwright with Chromium. Set `PW_CHROMIUM` to a compatible executable. Their iPhone layout uses Chromium and SwiftShader, including when the emulated user agent mentions Safari. Use the built-in trial directly on an iPhone for hardware evidence.
