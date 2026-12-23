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

## Draped clothes (Joker's second outfit)

`joker_fresh.py` builds `joker2-*`: clothes that are cut bigger than the body and hung on it by a cloth solver, so the folds
are real. On trial beside the first outfit until Keith picks one.

    pip install numpy scipy pillow xatlas numba embreex
    cd tools/wardrobe && python3 joker_fresh.py cargos tank bandana shoes      # in this order; about two minutes

| File | What |
| --- | --- |
| `cut.py` | The trousers' cut: a woven grid, its real lengths, and its place on the flat pattern |
| `drape.py` | The cloth solver and the body it falls on |
| `shade.py` | Soft shadow in the folds, painted into the colour |
| `shoe.py` | The low-top sneaker |

- Fold size comes from `fold` (bigger number, softer cloth), the spare length, `slack` (uneven wear) and `grav`. Low gravity
  and high friction keep folds spread out; high gravity drops them all to the hem.
- The solver runs on 12 mm cloth, then 6 mm. The game gets the 12 mm mesh with the fine one's normals and shadow.
- The slow steps are kept in `/tmp/joker-fresh`. Delete a `.pkl` there after changing what makes it.
- Below the fork, a trouser leg takes weights from its own thigh only, or the inside tears when the legs part. The
  waistband takes the body's own weights, like the tank tucked into it.

## Rules for a piece

- Cut on plain A01. Men's sloped shoulders, chest and collarbones are added when the piece is worn (`bodies/README.md`), so don't cut them in.
- Skinned to Astra's 68 joints, in the A01 rest pose, strongest influence first.
- Tight cloth and bare skin next to each other must share weights: `near(P, SKIN, ...)`. The tank first kept the tee's
  weights, and the shoulders came through the straps as soon as an arm moved.
- The body's 13 correctives are packed in `_CORRECT0..3` (micrometres along the normal), a fifth of the size of morph targets.
- Colour is painted by 3D position on the piece's own UVs, so nothing smears at the sides.
- Bare skin (`skin: true`) is painted grey. `wear.js` tints it to the wearer's own hands and neck, so it follows a new head.
- At most 2048 px colour and 1024 px normal maps, for Safari on a phone. No brand marks or lettering.

## Check before merging

Put the page beside the reference (front, side, back) and look at it in Idle, Walk, Run, Guard and Aim, front and back.
