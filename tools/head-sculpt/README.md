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
Then: photo-projected skin, hair, and the graft onto Astra's body (tools/mc-likeness).

References: `refs/` (Keith's front and side shots; the side is mirrored so the face points right).
