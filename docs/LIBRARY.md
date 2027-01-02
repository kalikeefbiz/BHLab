# The library

**Live:** https://kalikeefbiz.github.io/BHLab/library/

BH Lab's one list of approved assets: bodies, characters, animations, vehicles and places. If it isn't approved here, don't build on it as if it were. The page also plays any animation on any character, so a new one can be judged on every body at once.

| File | What it is |
| --- | --- |
| `public/library/library.json` | The list: every asset, its file, its status and Keith's words |
| `public/library/moves/` | The animations, one file each |
| `library/clip.js` | Plays an animation over the live motion. The part a game copies |
| `library/index.html`, `main.js`, `stage.js` | The page |
| `library/people.js` | Each character's own build, clothes and heading, read from `bodies/types.js` and `wardrobe/` |
| `tools/library/` | The commands below, the importer and the checks |

## Statuses

- **Approved:** Keith approved it. The entry says when and what he said, and keeps a fingerprint of the file.
- **In review:** built, and waiting for Keith.
- **Needs changes:** Keith turned it down. The note says why.

Only Keith approves. An agent records his approval and never gives one, and passing the checks is not approval. If an approved file changes, `npm test` fails until it goes back in review or Keith approves the new version.

```sh
npm run library -- list
npm run library -- approve <id> --by Keith --date 2026-12-22 --note "What he said"
npm run library -- needs-changes <id> --note "What is wrong"
npm run library -- review <id>
```

## Adding an animation to everyone

Every body has the same 68 joints, with the same names, order and rest pose. So an animation is converted **once**, and every character has it.

1. **Get the file:** `.fbx`, `.glb` or `.bvh`. Check that the licence lets us ship it.
   - From Mixamo, choose **FBX Binary**, **With Skin**, **30 fps** and keyframe reduction **none**. Without the skin the file loses its rest pose. With reduced keys the arms can flip.
2. **Add it:**
   ```sh
   npm run library -- add-move lean.fbx --id lean-wall --name "Lean on a wall" --source "Mixamo, Leaning"
   ```
   - `--loop`: it repeats, like a walk.
   - `--in-place`: remove the travel, because the game moves the character.
   - `--clip <name>`: which one, if the file holds several.
   - `--facing 180`: it faces backwards.
   - `--credit "..."`: the licence asks for a credit.
3. **Read the checks.** It measures feet going through the floor, joints bent too far, single-frame flips and sliding feet. `LOOK` means look at it. `FAIL` stops it being saved.
4. **Look at it** on the page, on a skinny, a heavy, a short and a female body. `node tools/female/check-types.mjs <id>` measures hands sinking into hips and feet leaving the floor on all 13 (run `npm install --prefix tools/female` once).
5. **Open a pull request and send Keith the link:** `library/?m=lean-wall&tab=moves`. Record what he says.

The importer knows our own 68 joints (a file posed in Blender on one of our characters comes through as posed), Mixamo, Hood Hero's older skeleton, Meshy's and Rigify's. For another one, add its joint names to `toolkit/profiles/humanoid/aliases/`.

### The player's moves

The vault, climb and jumps are written in Hood-Hero-Lab (`src/strip/player/moves.ts`), because in the game they adjust to each fence. The library holds one take of each. Refresh them after they change there:

```sh
node --experimental-transform-types tools/library/bake-city.mjs ../Hood-Hero-Lab
```

A take that comes out different goes back in review.

## Adding a character or a body

Add a row to `library.json` in the same pull request, with status `in-review`. A character names its model file and the body it stands on, and its head must pass [the head check](handoff/gemini-head-qa.md) first. `npm test` fails if anyone in `wardrobe/gangs.js` has no row. Approval covers the model file, not the clothes worn over it, so changing an outfit doesn't put anyone back in review. A body is defined in `bodies/types.js` ([guide](../bodies/README.md)); its row here only holds the status, and `npm test` fails if the two lists differ.

## Adding a vehicle

Put the full quality file in `public/vehicle/`, facing -X with +Y up, and add a row to `vehicles` in `library.json` with status `in-review`. Send Keith `vehicle/?v=<id>`. A second scene in the file is an optional roof kit, fitted to the empty node whose name ends in `RoofSocket`.

## Using an animation in a game

```js
layer.restore(rig)                    // before the motion's next step
motion.tick(dt, input)
layer.apply(rig, dt, ground, heading)
body.follow(rig)                      // BodyRig, bodies/fit.js: fits it to this character's body
                                      // then weapon poses, on body
```

Start one with `layer.play(new Clip(json))`. It eases in, and a one-shot eases out by itself.

**In the city:** Hood Hero's `scripts/sync-astra.mjs` copies `library/clip.js`, `bodies/` and the library files the city plays. The first is `gun-draw`, which everybody uses to pull a gun (`src/strip/player/gunDraw.ts` there). To add another, name its file in that script and give it something that plays it.
