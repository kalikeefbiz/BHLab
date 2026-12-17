# MC likeness head on the MC 03 body

How `hero/MC.glb` and `hero/MC-scan.glb` are built from Codex's MC 03 (`hero/MC-03-original.glb`) and the
Hood Hero likeness head (`Hood-Hero-Lab: art/source/hood-hero/protagonist-mc/likeness-v1/mc_body_v2.blend`, object `MC_Head`).

1. `swap.mjs` + `volume.mjs`: new ringlet texture (`atlas3.py`) and more volume on MC 03's curl cards -> `tex.glb`.
2. `graft2.py` (Blender, `HAIR=cards|scan`): deletes the old neck, cuts the likeness skin level at 1.575 m,
   lowers the head 1.5 cm, and grows its neck down to the shoulders (1.462 m) along the old neck's surface
   (+10% girth), so head and neck are one surface. Weights by nearest surface from the old head and curls.
3. `transplant.mjs`: moves the new meshes into MC 03, remapping joints by name to MC 03's 68-joint order
   (influences sorted, highest first, for deform.js). `tint.mjs` names the head mesh.
4. `girth.mjs` with `SKIPHEAD=1` and 1.10: widens the tee collar, hood opening and chain to fit the neck.
5. `collar.mjs`: pulls the back and sides of the tee collar in to 4 mm off the neck.

`graft2.py` also builds `Scalp`, a closed dark shell just inside the hair (rays from the skull centre, 4 mm in), so no gap at the hairline shows through the head, and drops scan-hair shards hanging close to the nape.
