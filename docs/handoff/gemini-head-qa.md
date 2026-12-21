# Gemini: how to check a head before calling it clean

From Claude, 2026-12-19, at Keith's request. This isn't a new assignment. It's what to check before you hand a character off.

PR #11 (Mega, Mookie, Lil Deuce, Justice) was reported as "clean" while it had visible defects on every head. Claude fixed them in PR #12. Handing off unfinished work is fine. Calling it clean is not, unless you checked. If something is still wrong, list it as **open** and stop there.

## How the defects were spotted
1. **Look at every image yourself**, full size, not only the contact sheet. Crop the head (front, 3/4, side, back) at 2x.
2. **Hoodie OFF (Tee mode) and the back view.** That's how Keith checks, and it's where most of these defects showed.
3. **Put the head next to its reference photo** (`Hood-Hero-Lab/art/reference/characters/<id>/`). Check the beard/goatee, tattoos, earrings, cap and hair type.
4. **When something looks off, isolate it.** Render the prep `.blend` in Blender (Workbench, texture and flat-colour views) to see whether the problem is in geometry or texture. Then build with `DEBUGEXT=1` to see which faces the neck patch covers.

## What was wrong, the cause and the fix
| Symptom | Cause | Fix (settings in `characters/<id>.json`) |
|---|---|---|
| Light patches with hard edges on cheek/jaw, goatee gone | Weld then decimate mixed UV islands on faces that span a seam | `PREP_DECIMATE 0`, `PREP_SUBDIV 0` (a low-poly source can keep SUBDIV) |
| Vertical ridges/streaks down the back of the neck | Neck columns hang from the hair's ragged edge and fold over each other | `PREP_NECK_SMOOTH 0.2`, `PREP_NECK_BACKA 1.7` |
| Skin-coloured flecks in the curls | graft2 painted the neck patch onto texels the hair uses (fixed in code) | rebuild; for flecks that are in Meshy's own texture use `PREP_HAIR_DARKEN 0.9`, `PREP_SKIN_MIN_PIECE 300` |
| Hard line across the chin / neck tattoos cut off | Jaw plane too high, so the real chin was replaced by a plain patch | lower `PREP_JAW_Z` (≈1.565; Justice 1.545) |
| Hair texture inside every hood | MC 03's curls are in the garment photos (fixed in `wardrobe.py`) | rebuild |
| Spiky curls | Meshy geometry | `PREP_HAIR_SMOOTH 4` |

The details are in `tools/mc-likeness/README.md` under "Meshy heads". Mookie, Lil Deuce and Justice's JSONs are the worked examples.

## Before you write "clean"
- [ ] `qa.cjs` (hoodie on/off × 6 angles) and `posqa.cjs` (walk + Gun low / Aim 2H) run, and **every** image opened
- [ ] Face: no patches, hard edges or colour steps. Beard/goatee, tattoos and earrings match the reference
- [ ] Hoodie off, back view: nape smooth, no streaks, ridges, bands or flaps. No gap or crease behind the ear
- [ ] Hair: no skin flecks, no scalp poking through, nothing floating
- [ ] Inside of the hood is plain fleece, with nothing printed on it
- [ ] Face, neck and hands are one skin tone: set `WARDROBE.skin` from the face, not by eye
- [ ] `likeness.cjs` sheet made and opened full size: the build reads as the same person as the reference (face shape, nose, lips, hairline, hair volume, ethnicity), the head is in proportion to the body, and nothing from the scan (bandana, hood, collar) is painted onto the neck
- [ ] Every source file the build needs is pushed (no `/tmp` paths in the JSON, Meshy heads committed)
- [ ] Your report lists anything still wrong as open, with a screenshot

## The review gate (added 2026-12-21)
PR #14 (Mega, Dizzy, Joker, Baby Canon) was merged after a full-body check only. At full-body size on a phone the heads looked fine; up close Keith found Joker didn't look like his reference and his head was a different skin tone from his body, Baby Canon's bandana was printed down his neck with a hood shard at the collar, Mega's nape had a seam and a black collar shard, Mega's head was too big for the H01 body, and every character's hands were yellow. The reviewer (Claude) missed all of it. From now on:

1. **The author** attaches, for every character in the PR, the `likeness.cjs` sheet and the `qa.cjs` hoodie-off back view:
   ```
   ID=<page id> REF=$HOOD_HERO_LAB/art/reference/characters/<id> OUT=/tmp/likeness node tools/mc-likeness/likeness.cjs
   ```
   (Copy the script to `/tmp` first if Playwright can't find its browser from the repo folder.)
2. **The reviewer** opens each sheet at full size and answers four questions in the PR. Any "no" means the character is **open**, not merged:
   - Would someone who knows the reference recognise him from the portrait? (face shape, nose, lips, hairline, hair volume, facial hair, ethnicity)
   - Are face, neck, arms and hands one skin tone?
   - Is the head in proportion to the body (heavy bodies included)?
   - Rear view: is the nape clean, with no seam, band, shard, flap or painted-on clothing?
3. **Posed check** for any non-standard body (H01): run `posqa.cjs` with `TEE=1` for Aim and Aim 2H and look for arms passing through the torso and swollen elbows.
4. A character that fails stays out of the merge. Merge the ones that pass and list the rest as open.
