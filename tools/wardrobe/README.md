# Wardrobe

Every piece of clothing is its own file, put on when the page opens. It is never baked into a character's GLB, so a
piece can come off, and a new head never touches an outfit.

| File | What |
| --- | --- |
| `wardrobe/items.js` | Every piece (slot, file, what it hides) and who wears what |
| `wardrobe/wear.js` | `Closet`: puts pieces on and takes them off, also while the character is moving |
| `wardrobe/<piece>.glb` | The pieces |
| `tools/wardrobe/pieces.py` | Builds Joker's, Dizzy's and Baby Canon's pieces |
| `tools/wardrobe/cloth.py` | Mesh tools: cut, weld, skinning transfer, unwrap, bake, write |
| `tools/wardrobe/art.py` | Original artwork: paisley, tattoo sleeves, skyline print |

`?base` on a character's page shows the base clothes instead of the outfit.

## Build

    pip install numpy scipy pillow xatlas
    cd tools/wardrobe && python3 pieces.py joker-tank     # one piece; no name builds all
    DRAFT=1 python3 pieces.py joker-tank                  # half-size images, for trying things

Build `joker-cargos` before `joker-bandana`, which hangs on them. Never commit a `DRAFT` build.

## Rules for a piece

- Skinned to Astra's 68 joints, in the A01 rest pose, strongest influence first.
- Tight cloth and bare skin next to each other must share weights: `near(P, SKIN, ...)`. The tank first kept the tee's
  weights, and the shoulders came through the straps as soon as an arm moved.
- The body's 13 correctives are packed in `_CORRECT0..3` (micrometres along the normal), a fifth of the size of morph targets.
- Colour is painted by 3D position on the piece's own UVs, so nothing smears at the sides.
- Bare skin (`skin: true`) is painted grey. `wear.js` tints it to the wearer's own hands and neck, so it follows a new head.
- At most 2048 px colour and 1024 px normal maps, for Safari on a phone. No brand marks or lettering.

## Check before merging

Put the page beside the reference (front, side, back) and look at it in Idle, Walk, Run, Guard and Aim, front and back.
