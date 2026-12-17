# Handoff to Gemini: Quanny and Mega on Astra's body

From Claude, 2026-12-17. Keith asked for this after the Flacco pilot. Follow the Flacco method exactly;
it is written up in `tools/mc-likeness/README.md` ("A new character from a scan") and in the
character build standard (https://claude.ai/artifact/MGbmdmgFVjGGqrpU2zbwTq).

**Order:** Quanny first (ready now). Mega is blocked on a head source (see below).

## Lanes
- Gemini: builds the characters (settings file, prep, graft, wardrobe, page, checks).
- Claude: reviews, merges and deploys. Open a PR into `main` of BHLab; do not push to
  `claude/bh-lab-studio-platform-84a8pt` (the deploy branch).
- Astra: the body. If a character needs a different body build (height, weight), ask Keith; don't edit the body.
- Keith: approves every head by eye, and approves any Meshy credit spend before it happens.

## Setup (once)
1. This needs the tools from BHLab PR #9 (Flacco pilot). Branch from it until it merges.
2. Clone Hood-Hero-Lab next to BHLab, or set `HOOD_HERO_LAB=/path/to/Hood-Hero-Lab`. Settings files
   use `$HOOD_HERO_LAB/...` for scan sources.
3. `cd tools/mc-likeness && npm install`; `pip install bpy==5.3 scipy`; on a fresh Linux box also
   `apt-get install libegl1`. Run Blender scripts with `python3 -I`.
4. The dressed body is committed at `tools/mc-likeness/base/MC03-dressed.glb` (the `BASE` key). Don't edit it.

Check your setup by rebuilding Flacco first: it must match `flacco/Flacco.glb` (file size within a few KB).
```
./prep.sh characters/flacco.json
./build.sh characters/flacco.json scan /tmp/work/FL_head.glb
node wardrobe.mjs characters/flacco.json /tmp/work/FL_head.glb /tmp/work/FL_dressed.glb
```
All three steps take about 20 seconds.

## Quanny

**Source scan:** `$HOOD_HERO_LAB/art/source/hood-hero/quanny/quanny_source.blend`, object `Quanny`
(one mesh, one texture, like Flacco's). Use this file, not `art/incoming/quanny/source/quanny_source.blend`,
which is his old build on the other body.

**References:** `art/reference/characters/quanny-alt/` in Hood-Hero-Lab (README there). The head-front
panel is chin-up, so read the face from the side panel too. Look: long twists, royal-blue paisley bandana
worn as a headband, stud earring, thin chain.

**Settings:** copy `characters/flacco.json` to `characters/quanny.json` and change:

| Key | Start with | Why |
|---|---|---|
| `name`, `_about` | Quanny | |
| `HEAD_BLEND`, `HEAD_OBJECT` | `/tmp/work/quanny/qn_head.blend`, `QN_Head` | |
| `PREP_SRC_BLEND`, `PREP_SRC_OBJECT` | the path above, `Quanny` | |
| `PREP_HAIR_TRIM` | `-1` | keeps the twists that hang below the jaw (Flacco trims them) |
| `PREP_NAPE_Z` | leave out at first | the nape clear can delete twists; add it back only if the back of the neck shows a gap or flap |
| `PREP_ALIGN_S` | about `0.95` | his scan is 1.90 m tall, the body is the MC's height; scale the head to the body's head size |
| `PREP_ALIGN_DZ` | his chin onto Flacco's chin height | he stands about 12 cm taller in his file |
| `PREP_ALIGN_DY` | tune | until prep prints `neck fit: centre y` within about 1 cm of `body neck axis y` |
| `PREP_KEEP_Z`, `PREP_FRONT_Z`, `PREP_CLOTH_Z` | Flacco's + about 0.12 | these three are read **before** alignment, in his file's own heights |
| `PREP_JAW_*`, `PREP_NECK_*`, `PREP_NAPE_*` | Flacco's, then tune | these are read **after** alignment, in the body's heights |
| `WARDROBE` | see below | |

`WARDROBE` start (Blocc Boys royal blue):
```
"skin": sample his scan's cheek and neck (Flacco's is [112,80,64]),
"hoodie": [37,73,184], "vest": null, "denim": [42,42,45],
"shoes": null, "gold": [200,200,205]
```
`gold` is just the chain's metal colour: silver here. Leave `shoes` null for now.

**Known gap, don't try to solve it:** in his reference Quanny is shirtless with tattoos. MC 03's clothes are
photo-projected and always include the tee, so a shirtless torso needs new body work (Astra's lane).
Build him in the royal-blue hoodie and tee for now and say so in the PR.

**Steps:** `./prep.sh` → `./build.sh ... scan` → `node wardrobe.mjs ... quanny/Quanny.glb`. Then copy
`flacco/index.html` to `quanny/index.html` (change the `<meta name="model">`, title, label and download
name), add `quanny` to `vite.config.ts` inputs and to `files` in `hero/studio.js`.

## Mega: blocked on a head

There is no usable scan. `public/assets/models/characters/mega.glb` in Hood-Hero-Lab is a legacy
Meshy auto-rig at 8.8k vertices with a 512 px texture: too low for a head that holds up next to the MC
and Flacco. Only 2D references exist (`art/source/hood-hero/mega-*.jpeg`, best: `mega-confident-with-chain`).

Don't start Mega and don't spend Meshy credits until Keith approves a head scan. Once a scan exists
(single mesh, one texture), it goes through the same steps as Quanny.

## Checks before you open the PR
Keith checks with the hoodie off and from the back and above. Every claim in the PR must be backed by these.
1. `npx vite --port 5199` from the repo root, then
   `URL=http://localhost:5199/quanny/ OUT=/tmp/qa LOOKS=quanny node qa.cjs` and
   `python3 sheet.py /tmp/qa quanny /tmp/qa.png`. (Copy `qa.cjs` to `/tmp` first if Playwright can't find
   its browser from the repo folder.)
2. Look at every image: hoodie on and off, front, 3/4, side, back, top, low. Fail it for: holes or see-through
   at the hairline, a seam or colour step where head meets neck, shards or flaps at the nape, the old neck
   showing as a collar, white tee flecks on the skin, twists cutting through the hood.
3. Play Walk, Run, Aim and Aim 2H and look at the neck and hair while moving.
4. `npx vite build` passes.
5. In the PR: the contact sheet, the settings you changed and why, and what's still off.
