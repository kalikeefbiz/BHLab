# Handoff to Gemini: the male characters on Astra's body

From Claude, 2026-12-18, at Keith's request. This replaces the earlier Quanny/Mega handoff.

## The goal

Every Hood Hero character stands on **one shared body**: Astra's Motion Lab III body (68 joints, corrective
morphs, MC 03's clothes), with the character's own **head** grafted on at the neck and the clothes
**recoloured** to their look. Keith wants as many characters as possible at **playtest quality**, not
polished one at a time. A character is done when he looks like himself from every angle, the head
sits on the neck with no seam, and he walks, runs and aims cleanly in the BHLab fitting room.

Two finished examples to copy: **Flacco** (`characters/flacco.json`, `flacco/`) and **Quanny**
(`characters/quanny-orig.json`, `quanny/`). Keith approved Quanny on 2026-12-18 as good enough for a playtest.

## Rules

- **Reuse the body.** Never edit `tools/mc-likeness/base/MC03-dressed.glb`. All men use it as it is for now.
  A different build (heavy, older) is Astra's lane: note it in the PR, don't make it.
- **Reuse the head if one exists.** Keith rated the existing heads stronger than heads sculpted in code,
  so don't sculpt heads in code (`tools/head-sculpt/` is an archived experiment).
- **No head yet → Meshy.** Get one Meshy head from Keith's references. Tell Keith how many credits
  before you spend them (about 30 per head). His Meshy plan ends around 2026-12-24, so do the
  Meshy heads early.
- **Women wait.** A female body is being built in a separate thread. Don't start female characters.
- **Hair stays as it comes from the head.** A hair rebuild (geometry nodes, guide simulation) is
  backlogged by Keith. Don't start it.
- **Lanes:** you build (settings file, prep, graft, wardrobe, page, checks) and open a PR into BHLab
  `main`. Claude reviews, merges and deploys. Don't push to `claude/bh-lab-studio-platform-84a8pt`.

## The roster

| Order | Character | Head source | Look (wardrobe) |
|---|---|---|---|
| 1 | Mookie | existing Meshy head `$HOOD_HERO_LAB/art/incoming/mookie/meshy/head.glb` | black hoodie, black cargos, silver chain, blue shoes (`art/incoming/mookie/character.json`) |
| 2 | Lil Deuce | existing `art/incoming/lil-deuce/meshy/head.glb` (his cap is on the scan) | royal-blue zip hoodie, washed-indigo baggy jeans, white tee, chain |
| 3 | Justice | existing `art/incoming/justice/meshy/head.glb` | black leather bomber, black tee, black cargos (older man: note it, the body stays the same) |
| 4 | Mega | **needs Meshy**: refs `art/source/hood-hero/mega-*.jpeg` (best: `mega-confident-with-chain`; only front-ish views) | see the refs |
| 5 | Dizzy | **needs Meshy**: `art/reference/characters/dizzy/` (head-front + head-side) | mustard windbreaker, white tee, black jeans |
| 6 | Joker | **needs Meshy**: `art/reference/characters/joker/` | white tank (shows as tee for now), khaki cargos |
| 7 | Baby Canon | **needs Meshy**: `art/reference/characters/baby-canon/` | black hoodie, black cargos, yellow bandana |

Paths are in Hood-Hero-Lab. Each reference folder has a README with the look and what not to copy.
Ask Keith before adding anyone else. Do 1-3 first (no spend), and send Keith one credit request for 4-7 together.

## Setup (once)

1. Clone BHLab and Hood-Hero-Lab side by side, or set `HOOD_HERO_LAB=/path/to/Hood-Hero-Lab`.
2. `cd tools/mc-likeness && npm install`; `pip install bpy==5.3 scipy`; on fresh Linux also
   `apt-get install libegl1`. Run Blender scripts with `python3 -I`.
3. Check the setup by rebuilding Quanny. It must look the same as `quanny/Quanny.glb` (size within a few %;
   rebuilds differ by millimetres, so compare by eye, not by hash):
   ```
   ./prep.sh characters/quanny-orig.json
   ./build.sh characters/quanny-orig.json scan /tmp/work/QO_head.glb
   node wardrobe.mjs characters/quanny-orig.json /tmp/work/QO_head.glb /tmp/work/Quanny.glb
   ```

## Getting a Meshy head (characters 4-7)

What worked for Mookie (see `art/incoming/mookie/BUILD_STATUS.md` in Hood-Hero-Lab):
- **Multi-image to 3D** with the head-front and head-side crops. Paint out any sheet lettering, upscale the
  crops 4x first, and ask for a **bare neck with no hood** in the texture prompt. A hood leaves no skin at the
  nape and the graft opens a hole there.
- Meshy returns 100-230 MB busts: cut them with Hood-Hero-Lab
  `art/pipeline/character/scan_prep/reduce_scan.py` (150k faces, 2K textures) and save as
  `art/incoming/<id>/meshy/head.glb`, the same place as the existing three.
- Access: `npm exec --yes --package=meshy-cli@0.4.0 -- meshy` with a device login that Keith approves live,
  or a `MESHY_API_KEY` if he gives you one.
- Show Keith the raw head (front, side, 3/4) before building on it: he approves every face by eye.

## Building one character

1. **Settings.** Copy `characters/quanny-orig.json` to `characters/<id>.json`. Change `name`, `_about`,
   `HEAD_BLEND` (`/tmp/work/<id>/<id>_head.blend`), `HEAD_OBJECT`, `PREP_SRC_BLEND` (the head `.glb`),
   `PREP_SRC_OBJECT` (`Mesh_0`), and the alignment and wardrobe below.
2. **Prep the head:** `./prep.sh characters/<id>.json`. It sorts the scan's faces into skin, hair and
   clothes by colour, deletes the clothes, grows a neck and places the head on the body.
   - Meshy heads are about 150k faces: set `PREP_DECIMATE 30000`.
   - Meshy busts come at unit scale (about 1.9 units tall, centred on 0), not in metres. `PREP_ALIGN_S` scales
     it (start near 0.165) and `PREP_ALIGN_DX/DY/DZ` move it onto the MC head's place: chin at about
     z 1.595, nose tip at y about -0.177. `PREP_KEEP_Z`, `PREP_FRONT_Z`, `PREP_CLOTH_Z` and `PREP_FACE_Y` are read
     **before** alignment, in the scan's own units; `PREP_JAW_*`, `PREP_NECK_*` and `PREP_NAPE_*` are read **after** it, in metres.
     `PROBE=1 ./prep.sh ...` prints the outline heights and stops, to help pick them.
   - Move `PREP_ALIGN_DY` until prep prints a neck centre y within about 1 cm of `body neck axis y`.
   - Scans split at UV seams: `PREP_WELD` (Quanny 0.0004 m; a unit-scale bust needs about 0.002) welds them.
   - Prep keeps only the largest connected piece. Separate hair pieces (Mookie's coils) get dropped: if the
     hair vanishes, raise `PREP_WELD` first, then add a minimum-piece-size option to `prep_head.py` (off by default).
   - Long hair that hangs below the jaw: `PREP_HAIR_TRIM -1`, `PREP_NAPE_Z -9`, `PREP_NECK_LOOP "skin"`, graft `NAPE 0`.
   - A coloured head piece (bandana, cap): `PREP_CLOTH_HUE_LO/HI` keeps that hue range with the hair
     (Quanny's blue: 0.5-0.75). Without it a cap or bandana is deleted as clothing.
   - Claude's smoke test on Mookie's head (2026-12-18): import and decimate work. With guessed numbers, prep then
     kept only 321 faces and crashed growing the neck, so the cut and alignment numbers are the first job.
3. **Graft:** `./build.sh characters/<id>.json scan /tmp/work/<id>_head.glb` (about 20 s). Scan heads keep
   `SMOOTH_NORMALS 20` and `FRAG_KEEP 1`.
4. **Wardrobe:** `node wardrobe.mjs characters/<id>.json /tmp/work/<id>_head.glb <id>/<Name>.glb`. The `WARDROBE`
   key recolours MC 03's garments: `skin` (sample his cheek and neck), `hoodie`, `vest` (null = none), `denim`,
   `shoes` (null = keep), `gold` (the chain's metal). The garments themselves are always MC 03's tee, hoodie and jeans:
   a shirtless torso, a tank top or a jacket shape need garment work, so build in the hoodie and say so in the PR.
5. **Page:** copy `quanny/` to `<id>/` (change the `<meta name="model">`, title, label and download name), add
   the page to `vite.config.ts` inputs and the model to `files` in `hero/studio.js`.

## Checks before the PR

Keith checks with the hoodie off and from the back and above. Every claim in the PR must be backed by these.
1. `npx vite --port 5199` from the repo root. Copy `tools/mc-likeness/qa.cjs` and `posqa.cjs` to `/tmp` if
   Playwright can't find its browser from the repo folder.
2. `URL=http://localhost:5199/<id>/ OUT=/tmp/qa LOOKS=scan node qa.cjs`, then
   `python3 tools/mc-likeness/sheet.py /tmp/qa scan /tmp/qa.png`: hoodie on and off x 6 angles.
3. `URL=http://localhost:5199/<id>/ OUT=/tmp/pos GUNS=low,two MOVES=1 node posqa.cjs`: walking with the gun low
   and aiming two-handed, 4 angles.
4. Look at every image. Fail it for: holes or see-through at the hairline, a seam or colour step where head
   meets neck, shards or flaps at the nape, the old neck showing as a collar, tee flecks on the skin, hair
   cutting through the hood, a face that doesn't match the reference.
5. `npx vite build` passes.
6. In the PR: both contact sheets, the settings you changed and why, and what's still off.

## Lessons so far

- Place the head in the MC head's frame (chin about 1.595). Elsewhere the graft cut (`CUT`, `DZ`) slices the chin off.
- Align by the neck sitting over the body's neck axis, not by matching the MC's nose.
- A normal map image made in bpy must be created with `is_data=True`, or the face renders blotchy.
- Scans have no skin under a hood at the nape: prep clears it and grows a nape from the hair edge (`NAPE_Z`, `HAIR_THICK`).
  Long hair is the exception (see step 2).
- Paint out dark hair shadows on the cheeks before baking, and fill down-facing skin under the jaw with cheek colour.
