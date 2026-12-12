# Heartwell · Ashes × Aether

[Inspect the machine](https://kalikeefbiz.github.io/BHLab/heartwell/) · [Almond Valley](https://kalikeefbiz.github.io/BHLab/heartwell/?scene=canyon) · [Download the kit](https://kalikeefbiz.github.io/BHLab/heartwell/kit/Heartwell-kit.zip) · [Model manifest](https://kalikeefbiz.github.io/BHLab/heartwell/kit/manifest.json)

The editable asset is a set of procedural Three.js modules. The inspection page owns the camera, lighting, inputs and replay. Games can use the asset independently. Construction details outside the supplied views, including hidden connections and the shape of the aquifer, are interpretations.

## Inspect

Drag to orbit, pinch or scroll to zoom, and use two fingers or the right mouse button to pan. Tap a housing or choose a module from the list. On a phone, tap the current module name for the list. The sun button switches between the canyon and studio. Use the download button for the selected GLB or the full archive.

- **Controls → Operation** supplies local test signals. Try Overdrive, or lower the aquifer in the bore section. The aquifer, coolant basins and treated reserve have separate levels.
- **Condition** lets you change wear and trip or repair a single component. A red lamp signals failure. Amber indicates a warning. The pump has a reduced bypass even when its plungers stop.
- **Upgrades** fits hardware at three levels. The two wheels share an upgrade level and run independently.
- **Replay** follows 96 quarter-hour samples from a staged day in Almond Valley. Scrub through the west turbine trip, repair and extraction crew change. Closing the controls keeps the replay running. Select Operation to return to manual values.

The viewer requires WebGL 2. Start with `?q=0` on constrained devices. Use `?paused` for a still view, `?part=turA` to link to a module or `?scene=canyon&part=drill` to combine settings. Space pauses motion, the arrow keys change modules, and Escape closes the active panel or returns to the assembly.

## Install in a game

Copy `machine.js`, `machine.d.ts` and `asset/` together. Use the host's Three.js 0.170.0 instance and WebGLRenderer. Supply environment lighting for the metals. The model owns no scene loop, DOM listeners or simulation clock.

```js
import { createHeartwell, fromSettlement } from './heartwell/machine.js'

const well = createHeartwell({ quality: 1, includeBore: true })
scene.add(well.root)

// Call after the host has advanced its existing Sim.
function renderWell(dtSeconds, sim) {
  well.update(dtSeconds, fromSettlement(sim))
}

// Call when unloading the settlement.
function removeWell() {
  well.dispose()
}
```

The origin is the foundation centre at grade. One unit is one metre, +Y is up and +Z faces the public nameplate. The aboveground assembly spans about 27 m. Use the bounds in `manifest.json` for placement. For a 24 m square plot, scale the root uniformly using 24 divided by the larger horizontal span. The optional bore extends 13.6 m below grade. Its standalone inspection version includes the exposed rock sample and water table.

| `part` | Assembly or module | Runtime handles |
| --- | --- | --- |
| `all` | Integrated aboveground complex, with optional shaft | `parts` indexed by module ID |
| `drill` | Extraction tower | `rig.auger`, `rig.chuck` |
| `bore` | Downhole cutaway | `rig.shaft`, `rig.table` |
| `turA`, `turB` | West and east turbines | `rig.turA`, `rig.turB` |
| `steam` | Paired boilers | `materials.steam` |
| `silo` | Four purification vessels | `materials.silo` |
| `pump` | Hydraulic ring | `rig.pistons` |
| `pool` | Treated water storage | `rig.water` |

Create individual machines with `createHeartwell({ part: 'pump' })`. Standalone installations have their own foundations and access hardware. The combined plant shares a foundation and routes its pipes through the common galleries. Use `well.parts` to address the installed versions. Geometry is batched per moving body and surface. Edit shapes and dimensions in the corresponding files under `asset/`. The finish palette and procedural shaders live in `asset/finishes.js`. Emblems and dials live in `asset/marks.js`.

Quality 0 reduces geometry and omits spray and steam particles for distant views. Quality 1 is the assembly default. Quality 2 adds close inspection detail and is the individual module default. Construct at load time, reuse the instance and dispose it once. Browsers supply Canvas for inscriptions. In another runtime pass a `canvas(width, height)` factory with a 2D context to retain the markings.

## Signals

Pass a full snapshot on each update. Missing loads default to nominal. A zero time step changes the displayed state without advancing the mechanisms. See `machine.d.ts` for the typed contract.

| Signal | Meaning |
| --- | --- |
| `ext`, `pur`, `pump` | Effective rates divided by 250, 240 and 520 units per game day respectively |
| `turA`, `turB` | Independent power outputs divided by 11 each |
| `fuel` | Boiler burn relative to nominal, 0 when unlit |
| `aquifer`, `coolant`, `reserve`, `heat` | Fractions from 0 to 1 |
| `broken`, `cond` | Failure flags and condition percentages for drill, turA, turB, silo and pump |
| `lv` | Levels 1 through 3 for ext, tur, pur and pool |
| `filters`, `overdrive` | Filter availability and operating mode. Effective rates already include overdrive. |

`fromSettlement(sim, HW, metered)` reads the existing Sim and accepts optional definitions from Almond Valley's data.js. The adapter reads effective power, available water, staffing, fuel, load, heat, failures and condition. The host remains responsible for gameplay, inventory changes and repairs. Without meters the adapter estimates flows from capacity, load and available feed. For measured throughput supply a third argument such as `{ ext: 190, pur: 155, pump: 148 }` in units per game day. These values override the corresponding estimates.

The inspection page runs locally and never changes a save. The replay was recorded with [Almond Valley](https://github.com/kalikeefbiz/Almond-Valley/tree/3c63b2d95777b20f65784a4a3e49ffda58e25ffd/src) using a fresh settlement, a partly discharged coolant loop and scripted operator events. Rebuild it from BHLab with `npm run heartwell:capture -- /path/to/Almond-Valley/src`.

## Interchange and Blender

The zip includes the integrated model and eight standalone GLBs, embedded metallic-roughness materials, PNG maps, source, type declarations, a Blender importer and a rebuild script. The manifest lists dimensions, triangles, animation names and SHA-256 hashes. The Level I assembly has separate clips for the two rotors, auger, crown and plungers. Play the relevant clips in your engine. Animated fluids, steam, changing wear and fitted upgrades use the Three.js runtime.

From the unpacked archive, import any GLB directly or use a fresh Blender process to build a packed library with one collection per model. Supply a destination that does not yet exist. To import only one module, append its ID to the command.

```sh
blender -b --factory-startup --python-exit-code 1 --python blender.py -- . Heartwell.blend
```

In the combined library the individual collections are hidden initially. Enable them in the Outliner to edit or append a separate machine. To regenerate the interchange files from the unpacked kit, use Node 22 or newer and run `npm install` followed by `npm run build`. The regenerated files appear under `dist/`.

## BHLab development

From the BHLab root run `npm ci`, `npm test` and `npm run build`. The build creates `dist/heartwell/kit/` after Vite compiles the inspection page. Run `npm run preview` to test the page with its downloads. The development server serves the editable viewer at `/heartwell/`. The other lab entry points remain independent.
