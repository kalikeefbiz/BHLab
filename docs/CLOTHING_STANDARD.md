# The clothing standard

What a piece of clothing has to be before anyone in Hood Hero wears it: the main character, the cast and the neighbors. The look comes from Joker's second fit (BHLab PR #30), which Keith liked on 2026-12-23. How pieces are made is in [tools/wardrobe/README.md](../tools/wardrobe/README.md); how they are worn is in [WARDROBE.md](WARDROBE.md).

**See it on the main character:** https://kalikeefbiz.github.io/BHLab/closet/

## 1. It looks like real clothing

- **Cut bigger than the body and draped on it.** Folds come from cloth that hangs, stacks and bunches, never from a tube with folds painted on. (`cut.py`, `drape.py`)
- **A clear shape.** Someone should know what it is from its outline: a baggy leg stacks on the shoe, a tank pulls from the chest, a jacket stands off the body.
- **Sewn.** Seams, hems, pockets, belt loops and cuffs have depth and stitching you can see close up.
- **Shadow sits in the folds**, warm and soft, painted into the colour. (`shade.py`)
- **It matches its neighbors.** Cloth, skin and hair are seen together, so nothing is glossy plastic next to matte cotton, and bare skin is one tone from neck to hands.
- **Our own designs.** No real brand's logo, print or lettering.

## 2. It fits everyone and goes with everything

- Cut on the athletic body (A01), on Astra's 68 joints. `fit.js` reshapes it for the other 12 body types.
- It is one piece in one slot, never part of a character's own model:

| Player picks | Slot | Can be empty |
| --- | --- | --- |
| Tops | `top` | no |
| Jackets | `outer` | yes |
| Pants | `legs` | no |
| Shoes | `feet` | no |
| Hats | `head` | yes |
| Chains | `neck` | yes |
| Wrists | `wrist` | yes |
| Extras (bandana) | `waist` | yes |

- **Any mix works.** A player's pick always goes on. If it can't be worn with something, that other piece gives way and the player is told why. The only two clashes today: a thick top doesn't go under a jacket, and a bandana needs a belt.
- **Plain cloth comes in colours.** One piece in five colours costs a phone the same as one, so paint the cloth in one even colour and let `rack.js` dye it. Make it in a mid tone, such as heather grey or blue denim: dye keeps the cloth's light and dark, and black cloth has none to keep. Belts, soles and prints keep their own.

## 3. It is light enough for a phone

| | At most |
| --- | --- |
| Triangles in one piece | 24,000 |
| File | 2.2 MB |
| Colour picture | 2048 px |
| Bump (normal) picture | 1024 px |

A phone keeps what he is wearing plus the last three pieces taken off. The rest is let go.

## 4. It is checked

1. `npm run test:wardrobe`: joints, weights, sizes, every colour, every pair of choices.
2. `node tools/wardrobe/mix.mjs --all`: wears it with everything it touches, standing, walking and running, from eight sides, and lists where a lower layer shows through. Look at each one it lists.
3. Look at it close up, front, side and back, and in motion. For a character's likeness, beside the reference.
4. Keith looks at it on his iPhone. Only he approves.

## Add a piece to the main character's rack

1. Build it, and add it to `ITEMS` in `wardrobe/items.js`.
2. Add one row to `RACK` in `wardrobe/rack.js`: its name, its colour, others it can be dyed, and for a top the skin that shows with it.
3. `npx vite --port 5173 & node tools/wardrobe/thumbs.mjs <piece>` for its picture.
4. Run the checks above.

## What the game uses

`wardrobe/rack.js` holds the rules and has no drawing in it. `put(look, slot, piece)` changes a look, `tidy(saved, owned)` makes a saved one safe and leaves out what the player doesn't own, and `closet.change(pieces(look))` puts it on. A look is plain text, one entry per slot (`"legs": "joker-cargos:olive"`), so it can sit in a save.

Not connected yet: Hood-Hero-Lab's player still wears one fixed outfit, and its wardrobe state (`src/systems/Wardrobe.ts`) lists the older Round 5 clothes. Its four slots `top`, `bottom`, `footwear` and `outerwear` are `top`, `legs`, `feet` and `outer` here.

## Still to come

- The main character's own tee, zip hoodie and jeans are made to this standard (`tools/wardrobe/mc.py`). The rest of the rack is shared with Joker, Dizzy, Baby Canon and Mega.
- The tank was cut to be tucked into the baggy cargos. Over other trousers its hem shows a grey shadow.
