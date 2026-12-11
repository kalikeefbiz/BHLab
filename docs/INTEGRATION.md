# Bringing a project's subjects into BH Lab

A project never adds code to BH Lab, and BH Lab never imports project code. A project publishes a **subject
manifest** and hosts its assets where a browser can fetch them. Registering the manifest makes its subjects
appear in the lab for that discipline.

## Requirements

1. **Assets reachable over HTTPS with CORS** (`Access-Control-Allow-Origin: *`). GitHub Pages and `raw.githubusercontent.com` both qualify.
2. **Pinned where possible.** Point `assetBase` at an immutable location, such as a commit on `raw.githubusercontent.com` or a versioned folder. Each report then records exactly what was measured.
3. **glTF 2.0 binary (`.glb`).** Meshopt and KTX2/Basis compression are supported; BH Lab ships the decoders. No Draco.
4. **A manifest** in the format below, committed to BH Lab under `public/projects/<project>/`, or hosted by the project and reviewed with `?manifest=<url>` first.
5. **An entry** in `public/projects/index.json`.

## Manifest (format `bh-lab-subject-manifest`, version 1)

```jsonc
{
  "format": "bh-lab-subject-manifest",
  "version": 1,
  "discipline": "character",                  // which lab reads it
  "project": { "id": "my-game", "name": "My Game", "studio": "Black House" },
  "source": {                                  // provenance, shown in the rail and the report
    "repository": "kalikeefbiz/My-Game", "commit": "<40-hex>", "generator": "scripts/export-bh-lab.mjs"
  },
  "assetBase": "https://raw.githubusercontent.com/kalikeefbiz/My-Game/<commit>/public/",
  "skeletons": { "humanoid-v1": "humanoid_v1.json" },   // data files, relative to the manifest
  "groups": [{ "id": "hero", "label": "Heroes" }],
  "subjects": [ /* one per subject, shape set by the discipline */ ]
}
```

Rules checked on load (a failure shows the lab's error state, naming the problem):
- the format and version match;
- the project id and name are present;
- `assetBase` is present;
- there is at least one subject;
- subject ids are unique;
- every subject's group exists.

## Character subjects

```jsonc
{
  "id": "hero", "label": "The Hero", "group": "hero",
  "usedIn": "Player avatar",                         // one line, carried into reports
  "note": "Optional: anything a reviewer must know",
  "model": "models/hero.glb",                        // relative to assetBase
  "clips": {                                          // what the game plays for each role
    "idle": "models/hero.glb#Idle", "walk": "models/hero.glb#Walk", "run": "models/hero.glb#Run",
    "stop": "models/hero.glb#Stop", "turnL": "…", "turnR": "…"
  },                                                  // "file.glb" means its first animation
  "clipLibraries": ["anims/extra.glb"],              // more files whose clips should be listed
  "heightM": 1.8,                                     // scaled to this standing height
  "retarget": "humanoid-v1",                          // clips authored on this skeleton profile
  "head": "heads/face-01.glb", "headMeshName": "head", // modular head bound by bone name
  "skin": "skins/complexion-01.ktx2",                 // KTX2 base colour replacing the body's
  "mannequin": "#8a8f9c",                             // flat stand-in colour for every material
  "yawOffset": 0,                                     // if the model's forward isn't +Z
  "hiddenNodes": ["Pistol"],                          // props the game keeps hidden at rest
  "embeddedWardrobe": "mc_wardrobe",                  // userData key: { meshes, covers }; all worn, covered skin hidden
  "legacyReviewKey": "my-game-lab:hero"               // earlier verdicts (same origin) to carry over
}
```

Only `id`, `label`, `group`, `usedIn`, `model`, `clips` (which may be empty) and `heightM` are required.

What the lab expects of the asset:
- One skinned humanoid.
- Bone names it can map to anatomical roles. It knows:
  - the canonical humanoid names (`pelvis`, `spine_01`, `thigh_l` …);
  - Meshy's 24-bone rig;
  - Rigify game rigs;
  - Mixamo-style names.

  For another naming scheme, add aliases to `src/labs/character/rig.ts` in a BH Lab change. A role the rig lacks is reported and left at rest, never guessed.
- Separate garment meshes, if the clothing test is to apply. Meshes are classed body, head, garment or prop by name (`measure.ts`).
- In-place clips. A missing role clip is reported as **MISSING CLIP**, never substituted.

## Generating a manifest

Write the manifest from the project's own registry so it never drifts by hand. Hood Hero's generator is the
reference: `scripts/export-hood-hero-manifest.mjs`.
- It loads Hood Hero's Lab registry through Vite's SSR loader.
- It writes the manifest and the skeleton profile.
- It pins `assetBase` to the checkout's commit, so that commit must be pushed.

Re-export whenever the project's characters change, then:
1. run `npm run parity` against the project's own baseline, if it has one;
2. commit the manifest.

## Reports

Export from **Validation → Export report**. The format is `bh-lab-character-report` version 1. It is Hood Hero's
`hood-hero-character-lab-report` v1 field for field, plus:
- `lab`;
- `project { id, name, manifest, sourceCommit }`.

Commit a report with the change it gates, for example `docs/character-lab/reports/<id>-<date>.json` in the project's repository.

## Future labs

Other disciplines use the same envelope with their own subject shape. The Vehicle Lab's subject would carry:
- an assembly (chassis and modules as GLB parts with attachment nodes);
- articulated parts (turret, tracks);
- physical parameters.

HellMaw's tank showcase is the first candidate provider.
