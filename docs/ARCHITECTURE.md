# BH Lab architecture

BH Lab is Black House's permanent technology development, validation and demonstration platform. It belongs
to the studio, not to a game: every Black House project can bring subjects to it, and no laboratory depends on
any project's code.

## 1. Repository decision

**Decision: a dedicated repository, `kalikeefbiz/BHLab`, deployed on its own, linked from the official Black
House website.**

Evaluation of the existing repositories (2026-12-11):

| Repository | What it is | As BH Lab's home |
| --- | --- | --- |
| `Hood-Hero-Lab` | Hood Hero's active game repository; hosts today's Character Validation Lab (`character-lab.html`, `src/strip/lab/`). Public; GitHub Pages. | **No.** The Lab there loads through Hood Hero's player `Avatar` and lives inside the game's build, its three-agent ownership rules (AGENTS.md) and its release cadence. A studio platform inside one game's repository is what this assignment exists to end. The Lab stays there, untouched, as Hood Hero's in-game gate until the owner retires it. |
| `BlackHouse` | The official website (static HTML/CSS/JS, Cloudflare Pages, private). | **No, as the source.** The site has no bundler, no WebGL stack and a publishing-house release gate; a three.js application inside it would couple site releases to lab releases. **Yes, as the front door:** the site links to BH Lab. |
| `-Crownfall-Arena-Unity`, `Almond-Valley` | Game projects (Unity; web). | No: game-specific, and repurposing them would overwrite game work. |
| Inactive repos (`Zero-Claim`, `Crossfeed-`, `Centre-Court`, `Ricochet-Zero`, …) | Older prototypes. | Possible with owner approval; the owner chose a new repository instead (`BHLab`, created 2026-12-11). |

Why dedicated:
- **Independent.** Its own build, tests, CI and deployment. A lab release never waits on a game release, and the reverse.
- **No game logic.** Nothing in the repository imports a game. Projects reach it only through data: a subject manifest (section 3).
- **One URL for the studio.** `https://kalikeefbiz.github.io/BHLab/` serves the studio home, each lab and the showcase. That is the same origin as Hood Hero's Pages site, so verdicts a reviewer gave in Hood Hero's in-game Lab carry over (`legacyReviewKey`).

Preserved during the migration: Hood Hero's in-game Character Validation Lab is not modified or removed. BH Lab
ports its suite, rig, measurements and report unchanged. An automated parity check (docs/TESTING.md) proves
that BH Lab measures every Hood Hero character exactly as the in-game Lab did.

## 2. Layers

```
src/
  platform/    studio shell, design tokens and components, icons, lab registry, Studio/Showcase modes
  engine/      the studio viewport (light, floor, shadows, grid, ruler, camera) and frame timing
  providers/   subject manifests: the one way any project hands subjects to a lab
  labs/
    character/ Character Lab: subject loading, suite, rig, measurements, report, UI
  home/        studio home (Studio Mode)
  showcase/    curated showcase (Showcase Mode), a separate entry point
public/
  projects/    registered projects (index.json) and their manifests
  showcase/    showcase entries (validated only)
  basis/       KTX2 transcoder
```

The dependency rule runs one way: `labs → engine, providers, platform`; `engine, providers → platform` (types only); `platform` depends on nothing. A lab never imports another lab. `showcase` imports only `platform`.

### Laboratories

`platform/modules.ts` registers six disciplines. The studio bar, the home page and the tests read it.

| Lab | Status | Scope |
| --- | --- | --- |
| Character | **Active** | Anatomy, rigging, skinning, deformation, clothing, animation |
| Vehicle | Active, inspection only | `vehicle/` shows the vehicles listed in the library at full quality. Mechanical components and physical behaviour are still to come. Precedent: HellMaw's modular tank showcase |
| World | Planned | Environments, lighting, weather, environmental rendering |
| Simulation | Planned | Autonomous agents, population behaviour, world simulation |
| Performance | Planned | Rendering efficiency, optimisation, device benchmarking |
| Experimental | Planned | Emerging technology, research prototypes |

Planned labs are direction only: no route, no implementation. Opening one is a scoped assignment.

What a new lab gets for free (section 5 of the brief):
- the studio bar;
- the workspace from `labShell()`: subject rail, stage with HUD and tool dock, inspector with tabs, state overlay;
- the `StudioViewport`;
- `FrameMonitor`;
- manifest loading;
- every component in `components.css`.

What it adds:
- its subject type, e.g. `VehicleSubject extends SubjectBase`;
- its loader;
- its tests and readouts;
- its own tool controls, built from the shared components.

The Vehicle Lab began as one inspection page on the library's layout. Growing it into a full lab means:
1. Add `labs/vehicle/` with a subject type, a loader and its tests.
2. Register at least one project manifest with `discipline: "vehicle"`.

No shell, viewport or design-system change is needed.

### Studio Mode and Showcase Mode

- **Studio Mode** (`/`, `/character/`): every diagnostic, experimental and validation tool.
- **Showcase Mode** (`/showcase/`): a separate entry point that imports no lab, engine or diagnostic code, so none of it is in its bundle. It renders only entries in `public/showcase/entries.json` that pass `showcaseEligible`:
  - `status: "validated"`;
  - a committed validation report;
  - date, reviewer and scope.

Experimental work therefore cannot reach the showcase through a URL parameter or a flag. Mode is declared once per page (`declareMode`) and shown in the studio bar. The showcase is deliberately empty until something passes validation.

## 3. Subjects come from manifests

A project describes its subjects in a JSON manifest: format `bh-lab-subject-manifest`, version 1. It contains:
- the project;
- where its assets live (`assetBase`, CORS-enabled);
- named data files (skeleton profiles);
- groups;
- subjects.

BH Lab validates the envelope (`providers/manifest.ts`) and the lab validates each subject (`characterSubjectProblems`). Registered projects are listed in `public/projects/index.json`. An unregistered manifest can be reviewed in Studio Mode with `?manifest=<url>`.

The full contract and a worked example are in [INTEGRATION.md](INTEGRATION.md).

Hood Hero is the first provider:
- `scripts/export-hood-hero-manifest.mjs` reads Hood Hero's own Lab registry and writes `public/projects/hood-hero/manifest.json`. This script is the only place the two meet, and it only reads.
- Assets are pinned to the exported commit on `raw.githubusercontent.com`. A report therefore names exactly which build it measured, and the regression baseline cannot drift as Hood Hero moves on.

## 4. Deployment

- **Build:** `npm run build` writes a static site to `dist/`, with `VITE_BASE_PATH` as its subpath.
- **CI:** `.github/workflows/ci.yml` runs type checks, unit tests, the build and the browser regression suite on every push and pull request.
- **Deploy:** `.github/workflows/deploy.yml` publishes `main` to GitHub Pages at `/<repository>/`.
- **Website:** the BlackHouse site links to the deployed studio.
- **No server.** Nothing is stored server-side: verdicts live in the reviewer's browser until exported, as before.
