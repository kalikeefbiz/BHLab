# Body types

Thirteen bodies made from one: Astra's A01, reshaped. `types.js` is the table (one row per body) and the only
place a body is defined. Page: `/bodies/` (`#men`, `#women`, or `#<body id>`).

| File | What |
| --- | --- |
| `types.js` | ids, labels, heights, frame widths and shape numbers. No imports |
| `shape.js` | the point map from an A01-fitted mesh to a type (`shaper`, `reshape`), and joint offsets (`shift`) |
| `fit.js` | `BodyRig`: plays A01 motion on a type's own frame. Works in node |
| `crew.js` | draws a dressed body from the shared `base.glb` |
| `h01.js` | Astra's H01 numbers as a point map |

**Animations** are made once, for A01. Each frame, `body.follow(motion.rig)` copies the joint rotations onto the
body, adds its posture, and swings the arms clear of its hips. Gun stances (`hero/pose.js`) are applied after
that. Every character has its own `BodyRig`, so different bodies can share a scene.

**Characters**: any finished character on the A01 body can be put on a type as it is, head and outfit included:

    npm install --prefix tools/female
    node tools/female/type.mjs male-lean out.glb quanny/Quanny.glb

With no third argument the script writes that type's graft base (MC 03 dressed) for `tools/mc-likeness`. Draw the
result with `BodyRig` and the row's `scale`. Look at the neck and collar up close before using it: the heavy
types stretch the neck, which can show a skin-tone step on some heads.

**If the base body or clothes change**, run `node tools/female/base.mjs`. The types follow by themselves.

**Checks**: `node tools/female/check-types.mjs` (feet on the ground, hands not sinking into hips, for every type in
idle, walk and run) and `tools/female/types-shots.cjs` for pictures.

Still to do: Hood-Hero-Lab's `src/astra` needs `BodyRig` before the city can draw these.

## Men's shoulders and chest

Keith's rule: men look built through collarbones and pecs, not through wide, square shoulders.

- Each male type has `build: { slope, chest, collar }` in `types.js`. `builder()` in `shape.js` applies it as the last step, when a body is drawn. Women have none.
- Joints don't move, so animations are unaffected.
- **Model files and clothing pieces never contain this step.** Keep cutting clothes on plain A01. `fitTo()` adds the step when a piece is worn, and `ownShape()` adds it to a character's own mesh.
- Every cloth layer must move by the same amount, or the tee comes through the hoodie. Only bare skin gets the fine grooves.
- `FIGURES` in `types.js` holds one character's own proportions on top of a type. Joker has a bigger head and neck and slimmer arms.
