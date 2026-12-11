# BH Lab design system

BH Lab should feel like professional studio software: a darkened review room, an engineering instrument. It is
not a collection of debug pages. The system belongs to Black House, not to any game. No game's palette, type,
emblem or iconography appears in it.

Sources:
- tokens: `src/platform/tokens.css`;
- components and the shell: `src/platform/components.css`;
- icons: `src/platform/icons.ts`;
- the shell builder: `src/platform/shell.ts`.

A lab never hard-codes a value a token covers. A component another lab could use goes in `components.css`, not the lab's own stylesheet.

## Principles

1. **The subject is the hero.** The interface frames the viewport and steps back. Surfaces are matte, lines are hairlines, and the only saturated colour belongs to status lamps.
2. **One accent, used for one meaning.** Muted brass marks the current selection, focus and the single primary action in view. Nothing decorative is brass.
3. **Status is instrumentation.** ok, watch, high and info are small lamps beside measured values, never banners or colour floods. They point; the reviewer judges.
4. **Near-square geometry.** Radii are 2 to 5 px. No pills, glows, neon, gradients on controls, glassy chrome or futuristic HUD ornament. No crowns.
5. **Deliberate motion.** 120 to 360 ms with one ease, for panels arriving and state changes only, and none under `prefers-reduced-motion`.

## Tokens

| Group | Tokens | Notes |
| --- | --- | --- |
| Surfaces | `--bh-black`, `--bh-surface-0` to `-4`, `--bh-glass`, `--bh-scrim` | Graphite steps from matte black; glass only for viewport overlays |
| Lines | `--bh-line`, `--bh-line-strong`, `--bh-line-faint` | Hairlines; never a heavy border |
| Text | `--bh-text` (warm white `#ece6da`), `--bh-text-2` to `-4` | Four steps of emphasis |
| Accent | `--bh-brass`, `--bh-brass-strong`, `--bh-brass-wash`, `--bh-brass-line` | Selection, focus, primary action |
| Status | `--bh-ok`, `--bh-watch`, `--bh-high`, `--bh-info` (+ `-wash`) | Muted sage, amber and brick; info is grey-blue |
| Type | `--bh-font` (Inter), `--bh-mono` (IBM Plex Mono), `--bh-fs-*` | Mono for every measured value; caps labels at 10.5 px with 0.14 em tracking |
| Space | `--bh-1` to `--bh-12` | 4 px grid |
| Shape | `--bh-radius-sm`, `--bh-radius`, `--bh-radius-lg` | 2, 3 and 5 px |
| Motion | `--bh-ease`, `--bh-fast`, `--bh-med`, `--bh-slow` | Zeroed for reduced motion |
| Layout | `--bh-bar-h`, `--bh-touch` (44 px), `--bh-control-h`, `--bh-rail-w`, `--bh-inspector-w`, safe-area insets | `--bh-control-h` becomes 44 px on coarse pointers |

Both typefaces are self-hosted from npm (OFL), with no third-party font requests.

## Components

| Component | Class | Use |
| --- | --- | --- |
| Studio bar | `.bh-bar`, `.bh-mark`, `.bh-modules`, `.bh-mode` | Every page: home mark, lab navigation (planned labs shown, disabled), mode badge |
| Button | `.bh-btn` (`.primary`, `.quiet`, `.icon`, `.wide`) | `aria-pressed` for toggles; one `.primary` in view at most |
| Segmented | `.bh-seg` | One choice from 2 to 5 (speed, preset view) |
| Chips | `.bh-chips` | A wrap of option buttons |
| Field | `.bh-field`, `.bh-input`, `.bh-select`, `.bh-textarea`, `.bh-range` | 16 px text on touch so iOS doesn't zoom |
| Panel | `.bh-panel-h`, `.bh-section`, `.bh-prose`, `.bh-kv`, `.bh-note` | Inspector and rail content |
| Tabs | `.bh-tabs` | Inspector tabs |
| Readout | `.bh-readouts`, `.bh-readout.{ok,watch,high,info}` | Label, value (mono) and a status lamp |
| Figures | `.bh-figures`, `.bh-figure` | A few large live numbers |
| Validation | `.bh-verdicts`, `.bh-gate`, `.bh-dot`, `.bh-tag` | Verdict buttons, the gate bar, verdict dots, status tags |
| Subject list | `.bh-list` | Grouped subjects with `aria-current` |
| Viewport overlays | `.bh-hud`, `.bh-hud-title`, `.bh-toolgroup` | Title and status top left, viewport tools top right |
| Tool dock | `.bh-dock`, `.bh-strip`, `.bh-transport` | The lab's tests and playback, bottom centre |
| States | `.bh-state[data-kind=loading/error/empty]`, `.bh-progress` | Through `StateOverlay`: same place, same words |

## Workspace layout

`labShell()` builds the regions and `components.css` lays them out per screen size. Desktop is a different
layout, not a stretched phone.

| Width | Layout |
| --- | --- |
| 1280 px and up (desktop) | Three columns: subject rail (272 px), stage, inspector (368 px). The inspector stays open. Keyboard shortcuts are listed in Inspect. |
| 900 to 1279 px (laptop, tablet) | Rail and stage; the inspector slides over from the right on demand (Inspector button, `I`). |
| Below 900 px (phone) | The stage fills the screen under a 44 px bar. The rail is a slide-over with a scrim. The inspector is a bottom sheet (58% of the height) with the transport row riding above it. The dock collapses to two rows: speed and camera become single cycling buttons. Every touch target is at least 44 px, and safe-area insets are respected. |

The viewport insets its picture: the camera's view offset centres the subject in the area the HUD and dock leave uncovered.

## The studio viewport

`engine/studio.ts` is the review room every lab inherits:
- **Tone mapping and environment:** Khronos PBR Neutral tone mapping, so materials read true, and a dim room environment for reflections.
- **Light:**
  - a warm-neutral key from high front-left, the only shadow caster, with soft PCF shadows;
  - a cool fill at about 1:3;
  - a rim behind.
- **Floor:** a matte graphite floor that fades into the CSS backdrop, with no horizon line, plus a shadow catcher and a soft contact shadow under the subject.
- **Optional aids:** a measurement grid (10 cm and 1 m lines, `G`) and a height ruler labelled in metres (`R`).
- **Camera:** damped orbit with framed presets (front, three-quarter, side, back). The lens is 36° on landscape stages and 50° on portrait.

## Copy

- Plain words; sentence case.
- Say what a value is and what to do about it.
- Indicators are never called verdicts.
- Missing data is named (MISSING CLIP, not applicable on this rig), never filled in.
