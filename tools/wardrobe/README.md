# Wardrobe

Every piece of clothing is its own file, put on when the page opens. It is never baked into a character's GLB, so a
piece can come off, and a new head never touches an outfit.

| File | What |
| --- | --- |
| `wardrobe/items.js` | Every piece (slot, file, what it hides) and who wears what |
| `wardrobe/wear.js` | `Closet`: puts pieces on and takes them off, also while the character is moving |
| `wardrobe/<piece>.glb` | The pieces |
| `tools/wardrobe/outfits.py` | Builds everyone's trousers and sneakers, and Joker's tank and bandana, as draped cloth |
| `tools/wardrobe/jackets.py` | Builds Dizzy's tee and jacket, Baby Canon's hoodie and Mega's track jacket, draped the same way |
| `tools/wardrobe/mc.py` | Builds the main character's tee, zip hoodie and jeans, with the same builders |
| `tools/wardrobe/drop01.py` | Builds Vesper's Drop 01: graphic tees, jeans, hoodies, varsity, velour set |
| `tools/wardrobe/drop02.py` | Builds Vesper's Drop 02: angel tee, puffer, pullovers, letterman jacket, five trousers, five sneakers |
| `tools/wardrobe/drop03.py` | Builds Vesper's Drop 03, for the people of the city: 15 pieces for men and 15 for women |
| `tools/wardrobe/prints.py` | Lifts prints, patches and stones off a clothing sheet (`prints/*.png`), and lays them on cloth |
| `tools/wardrobe/pieces.py` | Tattooed skin, and what the builders share |
| `tools/wardrobe/cloth.py` | Mesh tools: cut, weld, skinning transfer, unwrap, bake, write |
| `tools/wardrobe/art.py` | Original artwork: paisley, tattoo sleeves, skyline print |

`?base` on a character's page shows the base clothes instead of the outfit.

## Build

    pip install numpy scipy pillow xatlas
    cd tools/wardrobe && python3 jackets.py dizzy-tee     # one piece; no name builds all
    DRAFT=1 python3 jackets.py dizzy-tee                  # half-size images, for trying things

Build `joker-cargos` before `joker-tank` and `joker-bandana`, which lie on them. Never commit a `DRAFT` build.

## Draped clothes: the way we make clothing now

Keith picked this over the first outfits on 2026-12-23. Clothes are cut bigger than the body and hung on it by a cloth
solver, so the folds are real. Make new pieces this way. 

    pip install numpy scipy pillow xatlas numba embreex
    cd tools/wardrobe && python3 outfits.py dizzy-jeans        # one piece; no name builds all

**A new pair of trousers** is one `dict` in `outfits.py`; nothing else changes. Copy the nearest one:

```python
DIZZY_JEANS = dict(
    name='dizzy-jeans', kind='jeans',                      # scooped and patch pockets; leave out for slash and welt
    cut=dict(girths=(.62, .56, .475, .44, .43, .43),       # round the leg from the fork to the hem, metres
             rows=75, hem=.100, cuff=0, bag=None, slack=.055, seat=.97),
    cloth=..., worn=..., thread=..., shade=..., soft=2., art=washed)
```

- `rows`: length in 12 mm steps. An open hem reaches the shoe at 71; 74 to 79 gives a stack. With `cuff=3`, 85 is baggy.
- `bag`: the cargo pocket, as rows and columns. `waist='elastic'`, or `belt='leather'` or `'plate'`.
- `art`: a function that paints this pair's own wash, tears or piping by row and column. `washed` and `piped` are examples.

**New sneakers** are one line in `SHOES`: five colours, and `blocks` when the overlays differ. The shape is our own.

A sneaker with its own panels, sole or cords is a few functions in `drop01_shoes.py`: `web` and `panels` draw raised strands
from a side view, `chunky` makes a sculpted sole, `lashing` runs a cord over the upper. Keep the heel under 53 mm and the
pull loop close, or they come through the back of long trousers. Under 24,000 triangles.

A flatform is `sole=tower(drop)` in `drop03.py`, with the same figure as `raise` in `items.js`. `shearling_boots` there is a boot
without laces. Drop 03's long trousers have `clear=.024`, enough for any boot or high-top we have.

A jacket shorter than the shirt under it needs `crop` in `items.js` (the height of its hem), or only a tab of the shirt shows below
the zip. `Cut(tall=None)` leaves a jacket's neck bare for `police.fold_collar`. On women, open a closed tee's neckline
(`tee_hang(wide=, low=)`): cut for the man's neck, it rides up theirs.

A high-top is `make=dict(high=True, rows=24)` with `holes=(.175, 8)` (see `mono-highs` in `drop02.py`). Its collar reaches 150 mm, so
trousers worn with it need `clear` of .014 to .020, or the eyelets come through the hem.

**Puffers** (`gloss-puffer`): `quilt` says where the tubes are and `stuffed` fills them after the cloth has hung. Little spare cloth
(`blouse`, `push`, `wide`), or the tubes buckle.

**Bare legs** (`drop01_bare.py`): shorts and skirts carry the legs under them as a mesh called `Skin`, which `wear.js` tints to
the wearer. A platform sole reaches below the ground; `raise` in `items.js` stands the wearer that much higher.

**A new jacket or hoodie** is one `Cut` in `jackets.py` and a function that paints it:

```python
MEGA = Cut('mega-jacket', end=.80, cuff=.085,              # the sleeve stops at 80% of the arm, with that much ribbing
           hood=False,                                     # a stand collar instead
           body=.026, arms=.020, blouse=.060, push=.130,   # room off the skin; spare length over the hem and down the sleeve
           front=(heights, half_widths),                   # an open zip; leave out for a pullover
           under=lambda: standoff(...), clear=.026)        # the layer beneath, and how far to stay off it
```

- The sheet is one piece round the trunk and arms, in even cells, so it folds the same way everywhere.
- Neckline, zip edge and ribbing are held; the rest hangs. Keep the room under the arms small, or a web of cloth grows there
  and turns inside out when the arm comes down.
- Under a jacket, only the strip of the tee in its opening is drawn (`under` in `wardrobe/cloth.js`).
- Paint gets places in the cut, not where the cloth ended up, so seams and prints follow the folds.
- A cropped jacket: `up` in its `Cut`, and `crop` (the height of its hem) in `items.js`, so the top shows whole below it.
- A tee worn inside the trousers: `tuck=True` in `tee_hang`, and `tucks: 'always'` in `rack.js`.
- After changing a top, run `node tools/wardrobe/mix.mjs --all`, then `node tools/wardrobe/thumbs.mjs <piece>`.

| File | What |
| --- | --- |
| `tops.py` | The sheet for a top, how it hangs, and its folds and shadow |
| `trousers.py` | Builds a pair of trousers from its `dict` |
| `cut.py` | The trousers' cut: a woven grid, its real lengths, and its place on the flat pattern |
| `drape.py` | The cloth solver and the body it falls on |
| `shade.py` | Soft shadow in the folds, painted into the colour |
| `shoe.py` | The low-top sneaker |

- Fold size comes from `fold` (bigger number, softer cloth), the spare length, `slack` (uneven wear) and `grav`. Low gravity
  and high friction keep folds spread out; high gravity drops them all to the hem.
- The solver runs on 12 mm cloth, then 6 mm. The game gets the 12 mm mesh with the fine one's normals and shadow.
- An open hem is held while the leg folds, then let go onto the shoe. It takes part of the shoe's weights, and the top of
  the sock takes the shin's, or a lifted heel comes through the cloth.
- Loose cloth spreads the knee's bend over a wider stretch (`knee_slack`), or it creases into itself behind the knee.
- The base suit's legs are left out under file trousers (`wear.js`), so nothing shows through them.
- `swing` on an item lets hanging cloth lag behind the leg (`sway` in `wardrobe/makers.js`).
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

## Stixx City Police

`python3 police.py <piece>` makes the four uniforms Keith approved on 2026-12-28 (patrol, tactical, narcotics, detective). The
city's own made-up police shield and lettering are the one exception to "no brand marks or lettering"; `python3 police_art.py`
draws them into `prints/`. `kit.py` holds the hard things on a belt or vest: pouches, holster, radio, torch, camera, buckles.
In `wardrobe/rack.js` the pieces are `for: 'police'`, so the main character's closet doesn't offer them.

Ten officers wear them (`police-*` in `wardrobe/gangs.js`), all out of three bald scans: `tools/mc-likeness/characters/police-*.json`.
For one more, copy a file there, give it other hair, skin and shape, and add a line in `gangs.js` and `bodies/types.js`.
`gang/people/mannequin.glb` (`python3 mannequin.py`) can still stand in for somebody whose head isn't made: `model: 'mannequin'`.

To update the badge, save it as `prints/police-badge-art.png` (cut out, upright), run `python3 police_art.py`, then rebuild `patrol-shirt`,
`tactical-shirt`, `tactical-vest` and `narcotics-jacket` with `police.py`. The same master supplies the peaked cap and
both badge chains. `police_art.py` writes their prints into `wardrobe/prints`. The leather holder in `wardrobe/pendants/badge.json` comes from `charms.py`.
