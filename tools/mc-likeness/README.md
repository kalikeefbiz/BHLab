# MC likeness head on the MC 03 body

How `hero/MC.glb` and `hero/MC-scan.glb` are built from Codex's MC 03 (`hero/MC-03-original.glb`) and the
Hood Hero likeness head (`Hood-Hero-Lab: art/source/hood-hero/protagonist-mc/likeness-v1/mc_body_v2.blend`, object `MC_Head`).

1. `swap.mjs` + `volume.mjs`: new ringlet texture (`atlas3.py`) and more volume on MC 03's curl cards -> `tex.glb`.
2. `graft2.py` (Blender, `HAIR=cards|scan`): deletes the old neck, cuts the likeness skin level at 1.586 m
   (just above where the sculpt's neck flares into the shoulders), lowers the head 2.5 cm, and grows its neck down to the shoulders (1.462 m) along the old neck's surface
   (+10% girth), so head and neck are one surface. Weights by nearest surface from the old head and curls.
3. `transplant.mjs`: moves the new meshes into MC 03, remapping joints by name to MC 03's 68-joint order
   (influences sorted, highest first, for deform.js). `tint.mjs` names the head mesh.
4. `girth.mjs` with `SKIPHEAD=1` and 1.10: widens the tee collar, hood opening and chain to fit the neck.
5. `collar.mjs`: pulls the back and sides of the tee collar in to 4 mm off the neck.

`graft2.py` also builds `Scalp`, a closed dark shell just inside the hair (rays from the skull centre, 4 mm in), so no gap at the hairline shows through the head, and drops scan-hair shards hanging close to the nape.

Neck skin (2026-12-17): the grown neck and the back of the neck below the hairline use their own painted
patch in a free part of the head texture. Each column is one direction around the neck, coloured from the
real skin just above the cut (back directions filled in from the sides), so there is no seam, beard shadow or
painted-on hair. The extension keeps the head's own neck line until it is under the collar, then flares.
`collar.mjs` also tucks tee points that sit on the skin surface just inside it (no white flecks) and cuts the
old body's neck stub under the tee.

## Checking (run before every report)
`build.sh cards hero/MC.glb` and `build.sh scan hero/MC-scan.glb`, serve the repo (`npx vite --port 5199`), then
`URL=http://localhost:5199/hero/ OUT=/tmp/qa node qa.cjs` renders both looks x hoodie on/off x front, 3/4,
side, back, top, low. `sheet.py /tmp/qa scan out.png` makes a contact sheet. Look at every image, hoodie off included.

## Pistol stances (hero/pose.js)
`Gun low`, `Aim` (one-hand street stance) and `Aim 2H` are layers over Astra's live motion: the controller still
drives the legs, balance and breathing, and the layer sets the torso, arms, hands and fingers after each tick
(and undoes them before the next). Standing in the one-hand aim also plants the feet wide with the gun-side foot
ahead. Values come from Hood-Hero-Lab `docs/character-foundation/BODY_MALE_V1.md` §13–14. The hand is placed from
the pistol's frame (back of the hand on the gun's right side, knuckle line along the raked grip) so the fingers
close round the grip. `?gun=low|one|two` opens the page in a stance.
Check: `URL=http://localhost:5199/hero/ OUT=/tmp/p node posqa.cjs` (stances x idle/walk x 4 angles; `TEE=1`,
`VW=760 DPR=2` for close-ups), then `possheet.py /tmp/p out.png`. Debug colours: `red.mjs` (one mesh), `redmat.mjs` (one material).

## Per-character settings
`build.sh characters/<name>.json <cards|scan> <out.glb>` reads every per-character number from the settings
file (`characters/mc.json` is the worked example): the dressed body (`BASE`), the head file and object, the cut
height (`CUT`), how far the head is lowered (`DZ`), where the grown neck ends (`ZB`), neck girth (`G`, `NECK_GIRTH`),
where it starts to widen (`T0`), the nape hair and skin cut-offs (`NAPE*`, `BACKA`), the scalp centre (`SCY`), the
hair-card fit (`DY`, `SX`), the neck axis (`NECK_AXIS_Z`), the collar gap and the body-stub cut (`BASECUT`).
Run `npm install` in this folder once. Rebuilding MC from `mc.json` matches the live file to within a few mm on the
hair cards (Blender's export order and the weight transfer vary that much from run to run).

## A new character from a scan (Flacco pilot)
Meshy-style scans come as one mesh: skin, hair and clothes fused, one texture. Three steps:

1. `./prep.sh characters/<name>.json` runs `prep_head.py` with the file's `PREP_*` keys. It sorts faces
   into skin, hair and clothes by texture colour, deletes the clothes, fixes inside-out patches, clears
   the nape behind the ears (scans have no skin under a hood) and grows a neck: the throat from the scan,
   the back of the neck from the body, tucked in under the hair. The shadowed scan neck goes onto a
   clean skin patch. It saves a head `.blend` (skin material 0, hair material 1) placed on the body.
   Check `neck fit: centre y` against `body neck axis y` and move `PREP_ALIGN_DY` until they are close.
2. `./build.sh characters/<name>.json scan /tmp/work/<name>_head.glb` is the same graft as the MC.
   Scan heads set `SMOOTH_NORMALS` (lights the skin from smoothed normals) and `FRAG_KEEP 1`.
3. `node wardrobe.mjs characters/<name>.json /tmp/work/<name>_head.glb <page>/<Name>.glb` recolours
   MC 03's garment images (`wardrobe.py`): skin on arms and hands, hoodie, an optional quilted vest,
   jeans, and a metal colour for the chain. Settings are the `WARDROBE` key.
4. Heavy body (H01) only: `node fit-tee.mjs <page>/<Name>.glb`. It fills the photo's grey backdrop, which the
   wider body reaches at the sides of the tee, and removes the arm skin hidden in the sleeves, which would
   push through the cloth when the arm is raised.

Paths in settings files may use `$HOOD_HERO_LAB` and be relative to the BHLab root (`settings.py`).
The dressed body is `base/MC03-dressed.glb`. `PREP_HAIR_TRIM -1` keeps long hair below the jaw.
Handoff for the next characters: `docs/handoff/gemini-characters.md`. Meshy heads (`.glb`) work as `PREP_SRC_BLEND`; set `PREP_DECIMATE 30000`.

Then copy the page folder (see `flacco/index.html`: one `<meta name="model">` line), add it to
`vite.config.ts` and to the `files` list in `hero/studio.js`, and run `qa.cjs` with `LOOKS=<name>`.

## Meshy heads: settings that keep them clean (2026-12-19)
- `PREP_NECK_BLEND 0.05` (metres): the grown neck starts from the scan's own colour just above the join, at every
  angle, and eases into the neck tone over this height. Use it when a line shows where the scan ends (Dizzy).
- `PREP_DECIMATE 0` and `PREP_SUBDIV 0`: keep the Meshy head at its own density. Welding and then decimating
  mixes texture islands on faces that span a seam (patchy cheeks, a lost goatee). A low-poly source can keep `SUBDIV 1`.
- `PREP_NECK_SMOOTH 0.2` (radians): the nape columns hung from the hair's ragged edge are put on one smooth
  surface (angle and height only), welded where they meet, so the back of the neck has no ridges.
- `PREP_NECK_BACKA 1.7`: behind this angle the neck colour comes from the sides (the scan skin there is under hair).
- `PREP_JAW_Z`: lower it (about 1.565, Justice 1.545) to keep the real chin, goatee and neck tattoos instead of the plain patch.
- `PREP_HAIR_SMOOTH 4`: rounds Meshy's spiky curls a little. `PREP_HAIR_DARKEN 0.9` + `PREP_SKIN_MIN_PIECE 300`:
  skin-coloured flecks inside the hair become hair.
- graft2's neck patch now avoids texels the hair uses (paint under the hair showed as skin flecks in the curls),
  and `wardrobe.py` paints MC 03's own curls out of the hood lining.


## Scanned busts: the low join (bust.py)

For scans that come with their own neck and shoulders (all the Meshy heads made from 2026-12-23 on), use this instead of
`prep.sh` + `build.sh`:

    HOOD_HERO_LAB=../Hood-Hero-Lab tools/mc-likeness/build-bust.sh tools/mc-likeness/characters/mr-lewis.json mr-lewis/MrLewis.glb

- The scan keeps its own neck and its skin to the collarbones, and eases onto the body below the jaw. The join is under
  the collar, so there is no neck seam to hide. The scan's shoulders are not used: ours bend, and clothes are cut on them.
- Settings are described at the top of `bust.py`. Start from `mr-lewis.json`; usually only S, Y, Z, STRETCH and the hair and
  skin limits need changing. `WARDROBE.skin` tints the arms and hands: set it by comparing arms and neck in the page's light
  (the printed skin tone came out too light for Mr. Lewis).
- Another person out of the same scan: a `REMIX` block (see `remix.py`) reshapes the face and repaints skin, beard, hair, a durag or a beanie. Copy `characters/walt.json` or `nadine.json`. The eight originals' landmarks are in the neighbours' files. Headwear and recoloured hair want `HAIR_OWN` .72; plain hair keeps its original setting. `erase` takes away a tattoo that belongs to the first person. Eyes and brows stay recognisable close up, so don't stand two people from one scan together.
- A scan that came bald (the police heads) gets its hair from `hair.py`: `"hair": { "cut": "grown", "style": ... }`. Copy `characters/police-*.json`; the three scans' landmarks and fit are in there. Set `WARDROBE.skin` to the printed skin tone times `REMIX.tone`.
- Touch-ups per character: `NAPE` (bull necks), `SPECKS` (stray dark flecks), `HAIR_OWN` (brown flecks in black hair), `PART` (a bleached parting), `INK` (neck tattoos), `INK_FROM` / `INK_FIT` / `INK_AT` (redraw smudged tattoos from the front or side picture), `FINE` and `NAPE_OUT` (coarse or slim necks), `TIPS` / `LIPS` (colour off its reference). See the top of `bust.py`.
- `GAPS` repairs stray lines in braids and long hair. Women are built the same way on the A01 body; their shape comes from `FIGURES` (softer shoulders: `build.slope`, narrower: `shoulder`).
- Leave colours you don't use out of `WARDROBE`: an empty one (`null`) blackens the hands.
- `lighten.mjs` thins the head to FACES triangles and drops base clothes he never wears (DROP).
- Shoulders come straight down onto the body. Pulling them to the nearest skin bunches them on the back of the neck.
- Check both rear three-quarter views, the throat, and arms beside neck, standing and running.

## The MC's nape and hands (2026-12-26)

Run on `hero/MC-scan.glb` after a rebuild, in this order (each reads the file once, so start from the graft's output):

1. `python3 tools/wardrobe/bare.py`: bare shoulders whose collar meets his neck (`NECK`).
2. `python3 tools/mc-likeness/nape.py in.glb out.glb`: slopes the grown neck into the shoulders and repaints its strip of the
   head's picture from the skin right above it, without grain (the strip is 280 pixels round, so grain turns to blotches).
3. `python3 tools/mc-likeness/hand.py in.glb out.glb`: hands sculpted round Astra's finger joints, with nails and their own
   1024 picture (4,600 triangles each). The joints do not move, and the gripping side stays at the distances
   `character/3/grip.js` counts on, so grips and aims are unchanged. Everyone has had this
   hand since 2026-12-26: `hand.py --all file.glb ...` changes files in place, keeps each person's own skin tone and brings the
   plain tee's forearm to the hand's outline. A new character built from an old source file needs it run once at the end.
   `hero/MC-03-original.glb` keeps Astra's hand, because the script measures everyone against it.

## A scan in a hoodie, or cut off at the hairline: skirt.py

`bust.py` needs bare skin down to the collarbones. When a scan wears a hoodie (Mookie, Lil Deuce, Baby Canon) or stops
under the hairline (Justice), set `"SKIRT": 1`. `skirt.py` then runs first: it cuts the neck along its lowest skin,
drops the hoodie and grows skin from there down onto the body. No new scan needed. `SKIRT_INK` carries neck tattoos on
past the edge; `SKIRT_SCARF`, `SKIRT_HOOD` and `SKIRT_WRAP` are for a bandana that stays on (Baby Canon). Options are at
the top of the file. Use it instead of `prep_head.py` + `graft2.py`, which cut the hair straight across the back.
