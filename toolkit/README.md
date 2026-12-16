# Black House Asset Production Toolkit (`bh-asset`)

Production infrastructure that **judges finished glTF 2.0 assets**. It does not make them. It inspects an asset, calibrates it without touching the source, audits it, gates it and reports in JSON that any coding agent can read.

- **V1 covers human characters.** The core knows nothing about humans: the skeleton specification, the check battery, its limits and the ledger are all data files.
- **Standalone.** This folder has its own `package.json` and runs from a checkout of this folder alone. It imports nothing from BH Lab's `src/` or `showcase/`; `test/boundary.test.ts` fails on any such import.
- **No Blender, no engine.** It needs Node 22.18 or newer (TypeScript runs on Node's type stripping, with no build step). three.js 0.170.0, BH Lab's pin, does the math, skinning and animation sampling.

## Run

```sh
cd toolkit
npm ci
npm test                       # type check + every contract, fixture and boundary test

node bin/bh-asset.mjs inspect   model.glb                     # what the asset is, measured (JSON to stdout)
node bin/bh-asset.mjs calibrate model.glb --out out/ --height 1.8
node bin/bh-asset.mjs audit     model.glb --out out/ --height 1.8
node bin/bh-asset.mjs gate      model.glb --out out/ --height 1.8
node bin/bh-asset.mjs next      out/report.json
```

`npm run bh-asset -- <command> …` does the same. The input is either:
- a bare `.glb`, which plays the clips named exactly `Idle`, `Walk` and `Run` inside it; or
- a subject file (`schemas/bh-asset-subject.schema.json`). It declares:
  - where each clip comes from (`{ "file": "anims.glb", "name": "Walk" }`);
  - the target height;
  - hidden prop nodes;
  - a modular head;
  - an embedded wardrobe key.

| Command | What it does | Writes |
| --- | --- | --- |
| `inspect` | Role mapping against the humanoid specification, standing height, lowest foot vertex at rest and in idle, segment lengths and ratios, mesh classes (body, head, garment, prop, whole), triangles, materials and their maps, texture sizes, joints, morph targets, clips present and per role | JSON to stdout or `--out` |
| `calibrate` | Scale to the target height, ground offset (lowest foot vertex to y = 0), yaw (+Z forward, from the hip line) and pivot (ankle midpoint). Written as a declarative stack in `sidecar.json`, applied to a derived copy, and re-inspected to prove it held | `sidecar.json`, `<id>.calibrated.glb` |
| `audit` | Calibrates, then runs every check of the battery on the derived copy. Always exits 0 | `report.json`, `evidence/` |
| `gate` | Same as `audit`. Exits 0 only if every tier 1 check passes; only then writes a `technically-validated` status | `report.json`, `evidence/`, `status.json` |
| `next` | Prints the ledger's known fix for every failed or unmeasured check in a report | stdout |

To re-run the corpus page from the repository root's manifest:

```sh
npm run corpus -- ../public/projects/hood-hero/manifest.json ../public/toolkit/corpus --cache .cache/corpus
npm run fixtures    # regenerate the synthetic defect fixtures (tests fail if they drift)
```

## Rules for agents

1. **Run `gate` on every asset you hand over.** A handover without a gate report did not happen.
2. **Read `next` before you debug.** The ledger already knows the cause and fix of every code it has seen.
3. **A new failure mode gets a ledger code in the same change.** That means:
   - an entry in `ledger/ledger.json`;
   - a check in `batteries/`;
   - a fixture that trips it.

   `test/data.test.ts` fails if a check has no ledger entry.
4. **Never loosen a gate.** Limits may be tightened freely. A limit is loosened only with evidence, and the evidence is recorded in its `limitSource`.
5. **Every limit records its source:**
   - `measured-corpus`, a measured value;
   - `documented`, an existing documented limit (with `ref`);
   - `provisional`, with a `reason`.

   Hood Hero results are never a source.
6. **Never guess.** A missing role, clip or file is reported by name and never substituted.
7. **Agents never set an owner status.** The toolkit writes `technically-validated` only. `approved-experimentation`, `approved-production` and `rejected-superseded` belong to the owner (milestones M3 and M6). A status is void as soon as the asset's hash differs from the one it names.
8. **The source is never modified.** Corrections live in the sidecar's stack; derived files are built from it and record the source hash and toolkit version.
9. **No Hood Hero character work is a standard, a baseline or a reference.** Hood Hero assets are test inputs whose known faults the toolkit must flag.

## Layout

```
bin/bh-asset.mjs                      CLI entry
src/                                  glb (container, hashing), load (three.js, raw weights kept), profile (role mapping),
                                      asset (build, classes, sampling), inspect, calibrate, audit, gate, next, schema, synthetic
profiles/humanoid/bh-humanoid-v1.json Black House Humanoid Specification v1 (compatibility, not anatomy)
profiles/humanoid/aliases/            input rigs: Meshy 24-bone, Mixamo, Rigify game rig, Hood Hero humanoid_v1 (no special status)
batteries/bh-humanoid-v1-m2.json      checks, tiers, limits and limit sources
ledger/ledger.json                    failure codes: detection, observed cause, known fix, applied by, status
schemas/                              bh-asset-report, -sidecar, -ledger, -status, -package (shape only), -subject; each format + version 1
fixtures/defects/                     one synthetic GLB per known defect; each must trip its code
fixtures/synthetic/box-figure.glb     the same figure without defects; it passes every check
fixtures/schemas/                     valid and invalid examples of every format
corpus/regression-cases.json          the brief's regression cases and their known faults
scripts/corpus.ts                     gate every subject of a BH Lab subject manifest; write the page's data
```

## The humanoid specification (M1)

`profiles/humanoid/bh-humanoid-v1.json` defines compatibility, not anatomy.

**Required roles:**
- root (a joint, or the armature node above the top joint);
- pelvis;
- a spine chain of one or more joints (found by structure);
- neck;
- head;
- per side: clavicle, upper arm, forearm, hand, thigh, calf and foot.

**Optional tiers:**
- fingers (3 joints × 5 digits);
- twist joints;
- volume helpers (by name pattern);
- toes;
- face;
- auxiliary joints (by prefix).

**Hierarchy rules** say which role descends from which; exact bone counts are not specified.

**Axes:** +Y up, +Z forward, metres.

**Rest pose:** a T-pose or A-pose with straight legs. These tolerances are provisional.

**Skinning:** at most four influences per vertex.

**Clip contract:**
- `idle`, `walk` and `run`, matched by exact name;
- locomotion clips are in place.

**Classes:**

| Class | Meaning |
| --- | --- |
| `conforming` | Specification names, every required role, fingers and toes complete |
| `conforming-reduced-tier` | Specification names, every required role, a tier absent |
| `mappable` | Every required role resolves through an alias map |
| `non-conforming` | A required role is missing, named, or a hierarchy rule is broken |

The format supports project profiles, which let a game add stricter rules; none exist yet.

## What M2 measures, and how

- **Skin weights.** Read raw, before three.js normalises them on load:
  - influences per vertex, and a second joint set;
  - unweighted vertices (raw sum below 0.5);
  - sums off 1.
- **Normals:**
  - a primitive without `NORMAL`;
  - vertex normals more than 120° from the area-weighted normal of their own faces (zero-length normals count too).

  The region is named by the dominant joint's role. The vertex list goes to `evidence/`.
- **Materials.** A drawn material with a base colour map must also have a normal map and a roughness/metallic map. Flat materials are reported at tier 2.
- **Motion, on the asset's own clips.** Joint positions are sampled at 60 fps:
  - **Float and sink:** lowest ankle and toe in walk and run, against the idle contact height.
  - **Skate:** stance-foot slide against ground speed.
    - The stance foot is the lower foot, within a 3 cm band of its lowest point.
    - Ground speed is the median stance sweep for in-place clips, and pelvis travel for root-motion clips.
  - **Hip bob:** pelvis vertical range.
  - **Arm flare:** upper arm out of the sagittal plane.
  - **In-place:** pelvis net travel.

  The method follows Hood-Hero-Lab `docs/research/LOCOMOTION_QUALITY_TEST.md` and `scripts/measure-foot-speed.mjs`. Only the method is used, none of its results.
- **Idle:**
  - lowest foot vertex against the floor across the idle;
  - hands clear of the thighs: a hand vertex more than 5 mm behind the nearest thigh surface point. The surface normal comes from the face winding, carried in the thigh joint's frame.
- **Calibration held:** height, ground, yaw and pivot error on the derived copy.
- **Proportions** (tier 2 warning): limb segment lengths against Drillis & Contini fractions of stature, ±20%.

## Not measured yet, and still provisional

These are also listed on the corpus page (`/toolkit/` in BH Lab).

**Not measured in M2:**
- Look:
  - rendering, lighting and shading;
  - irregular materials and hems;
  - texture quality.
- Clothing integration, poke-through and deformation under stress poses.
- The game's declared ground speed. Skating is judged against each clip's own sweep.
- Retargeting. Clips from another file are bound by joint name only.
- Budgets: triangles, materials and textures are reported, not judged.
- On-device frame rate.

**Provisional limits:**
- every motion limit: float, sink, skate, hip bob, arm flare and idle floor contact;
- hands in thighs;
- the normals angle cut-off;
- the weight-sum tolerance;
- the rest-pose angles;
- in-place travel;
- the proportion band;
- the calibration tolerances.

None of them was measured on a known-good asset: none exists yet. Each has its reason in the battery file.
