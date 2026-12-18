# Heads from reference photos, in code (no Meshy)

Keith's call (2026-12-17): every character head is built from his reference photos in code. No AI 3D model.

Pipeline (Quanny first; scripts still use /tmp/qn as their work folder):
1. `base.py`, `dump.py`, `eyemask.py`: a generic MakeHuman (MPFB 2.0.18, CC0 assets) head, its vertices and eye helpers.
2. `rend.py`: clay render of a head (front or side, orthographic).
3. `lm.py`: MediaPipe face landmarks (478 points) on a photo or render. Run once on the base-head render, then
   `corr.py` ties each landmark to a point on the base mesh.
4. `fit2.py <char.json> <out>`: solves MakeHuman's own face shapes (jaw, chin, nose, lips...) so the side outline
   (traced from the side photo) and the front landmarks (widths only) match. Overlays in `<out>_front/_side.png`.
5. `wrap.py <char.json> <in> <out>`: a smooth fine pass that pulls the surface onto the outline, the jaw underside,
   the jaw corners seen from the front and the front landmarks.
5b. Depth pass (round 5): `lm.py` on a front and a 3/4 photo, `tri3.py` triangulates the landmarks' depth
   (weak-perspective cameras, front = reference), `cmp3.py <V.npy> <tri.json> <aligned.json>` aligns them to the head
   (depth matched on the midline) and reports per-region errors in mm. `wrap.py` with `depth3d` then pulls off-midline
   points to those depths (`quanny-geometry.json`; eyes, lips, brows, chin and the face outline are skipped, and the
   eyeballs follow their lids). Keep `jaw_w` low (0.15): a strong jaw-underside pull makes a flat chin shelf.
   `pitch.py` measures a side photo's head tilt against the current head.
6. `skinonly.py`, then `skinfix.py`: skin-only copies of both photos (bandana, background and locs painted out;
   loc shadows on the cheeks and the sideburn area cleaned). `bandonly.py` does the same for the bandana cloth.
7. `tex.py -- <V.npy> <fit.json> <char.json> <out.png>`: bakes a 2048 skin texture from the front and side photos
   (landmark-pinned front projection; down-facing skin under the jaw gets plain cheek colour, since the photos only
   hold the neck's shadow there).
8. `hair.py -- <V.npy> <fit.json> <char.json> <tex.png> <head.blend>`: textured head, bandana shell with knot and
   tail, rope locs (count, radius and seed under `locs` in the char json).
9. `qn_prep.py -- <head.blend> <mc_body_v2.blend> <graft.blend>`: one object (skin 0, locs 1, bandana 2, eyes 3),
   placed and scaled in the frame of the MC's likeness head, so the graft's CUT/DZ work unchanged
   (chin at the MC head's chin; CUT 1.586 like the MC). Eyes get a front-projected iris texture.
10. Graft and dress: `tools/mc-likeness/build.sh characters/quanny.json scan <out>` then `wardrobe.mjs`.
11. Check: `qa.cjs` (hoodie on/off x 6 angles) and `posqa.cjs` (walk and aim) before showing anyone.

References: `refs/` (Keith's front and side shots; the side is mirrored so the face points right).
