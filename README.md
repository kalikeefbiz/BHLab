# BH Lab

**Black House's technology development, validation and demonstration platform.** BH Lab belongs to the
studio, not to any single game. Each laboratory owns one discipline, and every Black House project supplies
subjects to it through the same manifest interface.

| Route | What |
| --- | --- |
| `/` | Studio home: the laboratories, subject providers and the shared standard (Studio Mode) |
| [`/library/`](https://kalikeefbiz.github.io/BHLab/library/) | **Library**: every body, character, animation and place, with Keith's verdict on each, and any animation played on any character ([how things get in](docs/LIBRARY.md)) |
| `/character/` | **Motion Lab** (procedural athlete, [controls and implementation](docs/MOTION.md)). [Validation studio](character/?studio) for anatomy, rigging, skinning, deformation, clothing and animation. Eleven-test production gate (Studio Mode) |
| [`/character/somatic/`](https://kalikeefbiz.github.io/BHLab/character/somatic/) | **Somatic** physically simulated human character engine ([`src/somatic/`](src/somatic/index.ts), [architecture & agent usage guide](docs/SOMATIC.md)): 16-segment XPBD body, capture-point balance, staged get-up, reflexes and physique-driven SDF skinning |
| `/showcase/` | Curated showcase of validated technology (Showcase Mode, a separate bundle) |
| [`/toolkit/`](https://kalikeefbiz.github.io/BHLab/toolkit/) | **Asset Production Toolkit** gate reports for every corpus asset ([toolkit/README.md](toolkit/README.md): `bh-asset` inspect, calibrate, audit, gate, next) |
| [`/heartwell/`](https://kalikeefbiz.github.io/BHLab/heartwell/) | **Heartwell** inspection, operational replay and [reusable game assets](heartwell/README.md) |

[Motion Lab II](character/2/) adds a physical skeleton, interactive balance trials and replay. See the [experiment guide](docs/MOTION-II.md).
[Motion Lab III](character/3/) is the independent Astra human foundation. See the [interactive milestone archive](https://kalikeefbiz.github.io/BHLab/astra/), [integration guide](docs/MOTION-III.md), [validation record](public/astra/REPORT.md) and [complete package](https://kalikeefbiz.github.io/BHLab/astra/Astra.zip).
[H01 heavy male](https://kalikeefbiz.github.io/BHLab/character/3/?body=H01) adds an alternate body in Motion Lab III. [Source and runtime files](https://kalikeefbiz.github.io/BHLab/astra/H01/H01.zip) · [Integration notes](docs/H01.md)
[Body types](https://kalikeefbiz.github.io/BHLab/bodies/): thirteen NPC bodies on Astra's skeleton, all playing the same motion ([guide](bodies/README.md)).
[Somatic](https://kalikeefbiz.github.io/BHLab/character/somatic/) is the zero-clip physically simulated human character lab and reusable engine ([`src/somatic/`](src/somatic/index.ts), [guide](docs/SOMATIC.md)).

Laboratories:
- **Character:** active.
- **Vehicle:** active. One page to inspect the vehicles in the library (`vehicle/`).
- **World, Simulation, Performance, Experimental:** planned, as architectural direction only.

Hood Hero's characters are the first test subjects. They load from Hood Hero's published assets, pinned to a commit.

## Run

Node 22 or newer.

```sh
npm ci
npm run dev                 # http://localhost:5173/
npm run build               # type-check and build to dist/
npm test                    # unit contracts
npm run test:e2e            # browser regression (desktop + iPhone 13)
```

The Character Lab loads subjects over the network, from the asset base in each project's manifest.

## Documentation

- [Architecture and repository decision](docs/ARCHITECTURE.md)
- [Integrating a project (subject manifests)](docs/INTEGRATION.md)
- [Design system](docs/DESIGN_SYSTEM.md)
- [Character Lab](docs/CHARACTER_LAB.md)
- [Library: approved assets and adding animations](docs/LIBRARY.md)
- [Testing and parity](docs/TESTING.md)

## Deploy

On `main`, `.github/workflows/deploy.yml` builds with `VITE_BASE_PATH=/<repository>/` and publishes to GitHub
Pages. For any other static host, upload `dist/` and set `VITE_BASE_PATH` at build time.
