# The wardrobe

Clothes and jewelry are separate from the characters. Nothing here is part of a character's own model, so a piece can come off, go to somebody else, or stay on when a head is rebuilt.

| File | What it is |
| --- | --- |
| `wardrobe/items.js` | Every piece (`ITEMS`) and who wears what (`OUTFITS`) |
| `wardrobe/wear.js` | `Closet`: puts pieces on a character and takes them off, also while they move |
| `wardrobe/fit.js` | Reshapes a piece cut on the athletic body for any of the 13 [body types](../bodies/README.md) |
| `wardrobe/makers.js` | Pieces built in code to fit the wearer: chains, watch, cap |
| `wardrobe/chain.js`, `drape.js`, `metal.js` | Links and pendants, how a chain hangs, and the gold and stones |
| `wardrobe/rack.js` | What the main character can choose from, in which colours, and what goes with what |
| `wardrobe/cloth.js` | Colours, and which layer wins where two touch, for someone who changes clothes |
| `closet/` | The main character's wardrobe page |
| `tools/wardrobe/` | The scripts that make the files, and `npm run test:wardrobe` |

```js
const closet = new Closet(model, skin => adapt(skin, rig, palette, follow), { fit: fitTo('male-heavy') })
await closet.outfit(OUTFITS.mega)
await closet.remove('mega-chain')      // stolen
await closet.wear('mega-chain')        // returned; or call it on somebody else's closet
closet.tick(dt, rig)                   // every frame, after the pose: pendants swing
```

What a piece has to be: [the clothing standard](CLOTHING_STANDARD.md).

## Someone who changes clothes

The main character's closet is made with `swap: true`. The clothes baked into his model are never shown, his own are pieces like any other, and every piece can be mixed with every other:

```js
const closet = new Closet(model, draw, { fit: fitTo('male-athletic'), swap: true })
let look = tidy(saved, owned)                                  // rack.js
const { look: next, notes } = put(look, 'legs', 'joker-cargos:olive')
await closet.change(pieces(next))                              // all at once, when everything has loaded
```

- **Layers:** two pieces that weren't made for each other cross by a few millimetres when he moves. Each layer is drawn as if a little nearer the camera than the one under it, and a top under a jacket is only drawn in the jacket's opening.
- **Colours:** a dye keeps the cloth's own folds, fade and weave.
- **Skin:** his hands and arms are matched to his neck.

## Chains

A chain has no model file. When it goes on, it is dropped round that person's neck and settles on what they are wearing, and its length is worked out for them. So one entry fits every body, man or woman, and any shirt. It lies inside an open jacket. For an outer piece worn shut, set `closed: true` on that piece and the chain lies on top.

See them on everyone: `/bodies/?chain=mega-chain`, then **Chains**.

**Add a chain:** one row in `items.js`.

```js
'thick-rope': { slot: 'neck', label: 'Thick rope', make: 'chain', spec: { link: 'rope', width: 0.012, drop: 0.1 } },
```

- `link`: `cuban`, `rope` or `tennis`. `iced: true` sets stones in Cuban links.
- `width`: across the chain. `drop`: how far the front hangs below the pit of the neck. Both in metres.
- `metal`: `gold` (default), `white`, `rose`, `black`, or a colour.
- `lift`: stands the chain a few millimetres further off the cloth. Chains under 9 mm need about 0.0055, or they sink into a moving shirt.
- `pendant`: `{ shape, width, depth }`, where `shape` is a file in `wardrobe/pendants/`.

**Wear several at once:** `make: 'set'` takes a list of `[maker, spec]` and wears them as one piece. `dizzy-chains` layers three chains; `iced-wrists` is a watch on the left and a bracelet (a `watch` with no `face`) on the right.

**Other pendants:** `tools/wardrobe/charms.py` draws the ones that are not names (Joker's crest, Dizzy's medal).

**Add a name pendant:**

```sh
pip install fonttools shapely
python3 tools/wardrobe/name_pendant.py <script font> "Quanny" wardrobe/pendants/quanny.json
```

Use a font whose licence allows it. Mega's is Lobster (SIL Open Font License).

## Clothes

Cut every piece on the athletic A01 body, on Astra's 68 joints. `fit.js` does the rest. All clothes are cut and draped as real cloth: a new pair of trousers is one entry in `tools/wardrobe/outfits.py`, a new jacket or hoodie one in `tools/wardrobe/jackets.py`, both explained in `tools/wardrobe/README.md`. Mega's cap is made in code (`makers.js`) with a print from `tools/wardrobe/mega_cloth.py`.

The print on Mega's jacket and cap is our own M lattice. The artwork shows a real designer's pattern, which we don't copy.

## Not done

- The city does not use this yet. `Hood-Hero-Lab` needs `wardrobe/` and `bodies/` beside its copy of the runtime in `src/astra/`, and the story's record of who holds Mega's chain should call `wear` and `remove`.
- Taking one chain out of a set: a set goes on and off together, as there is one `neck` slot.

## Gangs

`wardrobe/gangs.js` lists the five hoods and their colours, what every gang has in its colour (a hoodie, shoes and a
bandana), and each member's look. For now all gangs share one wardrobe, dyed; outfits of their own come later.

- **Add a member:** build the scan with `tools/mc-likeness/build-bust.sh` into `gang/people/<id>.glb`, add his build to
  `FIGURES` in `bodies/types.js`, and one line to `PEOPLE`. `':hood'` in a look becomes his gang's colour.
- **See them:** `gang/#boogie`, and `gang/?hood=angels#boogie` for the same clothes in another hood's colour.
- Any new piece that takes dye works in every hood as soon as it is on the rack.

