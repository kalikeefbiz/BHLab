# Head fixes after Keith's review, 2026-12-21

From Claude, at Keith's request. Keith reviewed the PR #14 fitting rooms on his iPhone. These are his findings, plus what Claude found by putting each head beside its reference (`Hood-Hero-Lab/art/reference/characters/<id>/`; Mega's are `Hood-Hero-Lab/art/source/hood-hero/mega-*.jpeg`). **Gemini owns the heads.** Claude owns Mega's poses on the H01 body and the hand-tone fix (both done separately; see the end of this file).

Before you hand anything back, run the review gate in `gemini-head-qa.md` (the `likeness.cjs` sheet for every character) and attach the sheets to the PR.

## Mega (`characters/mega.json`)
- **Head about 25% smaller** (Keith). The head is too big for the H01 body. Start with `PREP_ALIGN_S` 0.235 → ~0.176, then re-fit `PREP_ALIGN_DZ`/`DY`, `CUT`, `DZ` and the neck (`NECK_GIRTH`, `G`) so the chin and nape still meet the collar. Check that the head reads right against his body in the reference art.
- **Nape seam:** from behind, the skin of the scan and the grown neck don't match (a lighter patch with a jagged edge under the twists, Keith's screenshot IMG_6602). The neck patch should be one tone and the hairline should sit on skin, not end in a step.
- **Black collar shard:** a black sliver from the scan's jacket collar floats at the back of the neck (visible in Tee mode and from behind). Remove it in prep (cloth sorting) so nothing from the scan's clothes survives.
- Keep the braids/twists and beard. They read well.

## Joker (`characters/joker.json`): rebuild the likeness
- **Doesn't look like the reference.** The build's face is long and narrow, with a thin nose and a short, tight top. The reference has a broader, rounder face, a wide nose, fuller lips, a higher and fuller curly top over a fade, and a defined goatee. Compare the side panel (the front panel is chin-up). If the Meshy head can't be fitted to this, say so in the PR. Don't spend new credits without Keith's OK.
- **Head and body are different people:** the head is dark brown and the arms and hands are much lighter (`WARDROBE.skin` [142,96,66]). Sample the body skin tone from the face (cheek/forehead, lit side) and set `WARDROBE.skin` to it. Keith reads this as "a Black man's face on a Hispanic man's body".
- Missing from the reference: stud earrings, the neck tattoo, and heavy sleeve tattoos. Tattoos and the tank are outfit work, so list them as open. Earrings and the neck tattoo are head work.
- Lower-neck rim flaps (from the PR #14 list) are still open.

## Baby Canon (`characters/baby-canon.json`)
- **Bandana is printed down the neck like a tattoo:** the yellow runs from the face all the way down the neck to the collar, and all round the back of the neck (Keith's IMG_6604/6605). The bandana must end where the cloth ends under the jaw, with skin-tone neck below and behind it. Treat the scan's bandana as cloth over the lower face only. The neck below it is grown skin, like every other character.
- **Deformed bandana and right-side "wing":** a black and yellow shard sticks out at the right of the jaw (from the scan's hoodie and the bandana knot). Remove it. The bandana surface should be smooth, not torn, at the edges.
- **Body tone:** set `WARDROBE.skin` from his face (his face is lighter and warmer than Joker's; the current [160,112,82] is close but check it on the sheet).
- Likeness is close (face tattoos, curly top, fade). Keep it.

## Dizzy
Keith didn't flag Dizzy. His lower-neck rim flaps from the PR #14 list are still open. Run the gate sheet on him too.

## Already fixed by Claude (don't redo)
- **Yellow hands on every character:** `wardrobe.mjs` tinted the hands a second time after `wardrobe.py` had already recoloured them. Fixed in the script, and the live GLBs were reset with `tools/mc-likeness/fix-hands.mjs`. Rebuilds pick up the fix automatically.
- **Mega's poses on the H01 body** (arms through the torso, swollen forearm in Aim/Guard): Claude's work. Rebuild Mega's head on `base/H01-dressed.glb` as before. If Claude changes that base, the PR will say so.
