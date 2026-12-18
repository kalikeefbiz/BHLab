# F01: the female body on Astra's skeleton

F01 is Astra's A01 body reshaped as a woman. The skeleton is **not** changed: the same 68 joints at the
same positions (`character/3/rig.json`), the same skin weights, the same 13 correctives. So Astra's live
motion, the pistol stances in `hero/pose.js`, grip and every garment fitted to A01 carry over with no
retargeting. Only the flesh moves.

`shape.mjs` is one smooth, one-to-one map applied to every vertex of every mesh:

1. **Girth by bone.** Each vertex is pulled toward the bones it is weighted to, blended by its skin
   weights (`SHAPE.girth`): slimmer upper arms, forearms and hands, slightly fuller thighs. Garments
   copied their weights from the body, so they come in with the skin under them.
2. **Shaping by position.** Narrower ribcage and waist, wider hips and seat, softer and lower shoulder
   caps, a slimmer neck (collars and chain come in with it), a slightly smaller head and jaw, and breasts.
   Garments bridge across the cleavage and drape below the bust (`SHAPE.cloth`) instead of shrink-wrapping.

Because the map is one-to-one, anything that sat outside the body still sits outside it. Normals are
carried through the map's Jacobian, and so are the corrective deltas.

Height: the skeleton stays 1.834 m; the page draws her at `<meta name="scale" content="0.935">`
(1.71 m). Motion runs at full size and is drawn smaller, so stride and gun scale with her.

Shoulders are as narrow as they can go without moving the shoulder joints (x = 0.201 m). Narrower
than that needs a female skeleton variant, which means a per-character `rig.json` in Astra's controller.

## Build

    cd tools/female && npm install && node build.mjs

Writes:
- `female/F01-body.glb` bare body (Astra's mobile density, muscle lines on the torso softened)
- `female/F01.glb` dressed review body: MC 03's tee, hoodie, jeans, shoes, hands and chain on the
  same shaping, with a blank head and neck from A01 tucked under the tee collar
- `tools/female/base/F01-dressed.glb` graft base for female characters: `hero/MC-03-original.glb`
  (old head kept, as `graft2.py` needs it), shaped. A female character's settings file sets
  `"BASE"` to this file and otherwise follows the Flacco/Quanny route.

## Check

Serve the repo (`npx vite --port 5199`), then
`URL=http://localhost:5199/female/ OUT=dir node shots.cjs` (looks `body,dressed` x outer layer on/off x 6
angles; `POSE=walk|run|aim|aim2 CLOSE=0` for motion). Page: `female/`, bare body at `female/#body`
(or Inspect > Bare body).
