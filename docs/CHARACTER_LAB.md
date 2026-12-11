# Character Lab

**Route:** `/character/` · **Code:** `src/labs/character/` · **Origin:** Hood Hero's Character Validation Lab
(`Hood-Hero-Lab/character-lab.html`).

The Character Lab is the production gate for characters from any Black House project.
1. A character is loaded from its project's manifest.
2. It is put through eleven standard deformation and motion tests.
3. The reviewer gives each test PASS, FAIL or N/A, on the iPhone or at a desk.

The Lab measures; it never fixes. It does not edit, re-export or re-weight any model, skeleton or clip, and it
adds no corrective shapes or bones.

## What carried over from Hood Hero, unchanged

The suite, procedural poses, rig roles, probes, edge strain, skin-weight checks, motion indicators, runtime
cost, verdicts and report are Hood Hero's code, ported as is. These files keep their Hood Hero origin in their headers:
- `suite.ts`;
- `rig.ts`;
- `measure.ts`;
- the measuring half of `main.ts`;
- `retarget.ts`.

`npm run parity` proves the result: every one of Hood Hero's 24 characters gives the same readouts, flags,
clips and costs as Hood Hero's committed baseline (docs/TESTING.md).

What changed:
- **Loading.** Characters come from a project manifest through `subject.ts` (docs/INTEGRATION.md), not Hood Hero's player `Avatar`. The loader reproduces what that class shows at rest: modular head and skin, embedded wardrobe, hidden props, retargeting, mannequin colour, scale to height and yaw. Parity confirms the result is identical.
- **Presentation.** The studio viewport replaces the debug stage (docs/DESIGN_SYSTEM.md). This changes only what you see, never what is measured.
- **Report.** The format is `bh-lab-character-report` v1: every field of Hood Hero's report, plus `lab` and `project`. Verdicts are stored per project and subject (`bh-lab:character:v1:<project>:<id>`). Verdicts already given in Hood Hero's Lab carry over through `legacyReviewKey`, because both sites share an origin on GitHub Pages.

## Using it

**Subjects** (the left rail; on the phone, **Subjects** opens it):
- choose the project;
- choose a subject;
- read its card: where it's used, rig, height, meshes and clips.

Changing subject reloads the page, which frees the last subject's GPU memory (iPhone Safari is tight).

**Tool dock** (bottom of the viewport):
- the eleven tests, each showing its verdict dot;
- play or pause, the scrub bar and speed (1×, ½×, ¼×, 0.1×);
- the test's camera presets, aimed at the joint under test and following it. Touching the view hands the camera back to you.

**Viewport tools** (top right):
- frame the subject (`F`);
- measurement grid (`G`);
- height ruler (`R`);
- inspector (`I`, below desktop width).

**Inspector:**
- **Inspect:**
  - view modes: Shaded (as shipped), Wireframe, Bones, Weights (the chosen bone's heatmap), Influences (bones per vertex, magenta for stray weights) and Strain (edge stretch at the last measurement);
  - studio views: front, ¾, side, back;
  - keyboard shortcuts.
- **Diagnostics:**
  - what the test judges;
  - the test's readouts;
  - the character's skin-weight facts.

  Readouts are indicators, not verdicts.
- **Validation:**
  - PASS, FAIL or N/A, a note and the reviewer's name;
  - the gate bar;
  - **Export report** and **Copy**.
- **Performance:**
  - live frame rate, frame time, draws, triangles and pixel ratio;
  - the runtime test (**Measure 6 s**, **Crowd ×8**);
  - the character's cost: triangles, draw calls, vertices, bones, morph targets and texture memory.

Desktop keyboard:

| Key | Action |
| --- | --- |
| Space | Play or pause |
| ← → | Previous or next test |
| F | Frame the subject |
| 1–4 | Front, ¾, side, back |
| V | Next view mode |
| G, R | Grid, ruler |
| I | Inspector |
| [ ] | Slower, faster |

## The gate

1. **Load.** Load the character in the Lab.
2. **Review.** Play each test, look at the joints, read the indicators and give a verdict with a note.
3. **Export.** Commit the report with the character's change.
4. **Owner review.** A character enters production only after the owner reviews its report. A FAIL goes back to the pipeline step that caused it; the fix is never lowering a check.

The report's `gate` field says whether every test has a verdict, and lists any FAIL. It records the review; it approves nothing.

## The tests

| # | Test | What runs | What the reviewer judges |
| --- | --- | --- | --- |
| 1 | Deep squat | Pose: thighs 115° forward, knees 140° | Hips, knees and thighs keep their volume |
| 2 | Bicep flex | Pose: elbows at 145° | The inner elbow folds without passing through; the point of the elbow holds |
| 3 | Overhead reach | Pose: arms straight up | The shoulder cap stays round; the armpit stretches without tearing |
| 4 | Torso rotation | Pose: about 65° twist, forearms pronated | An even twist with no candy-wrapping |
| 5 | Closed fist | Pose: fingers curled, thumb across | Knuckles hold their shape. N/A without finger bones |
| 6 | Standing idle | Clip: the game's idle | Breathing, balance, weight shift, planted feet |
| 7 | Sprint | Clip: `Sprint`, else the game's Run | Full flexion, arm drive, no pops |
| 8 | Sudden stop | Clip: the game's `Stop` | Momentum, compensation, no skating |
| 9 | Seated posture | Pose: 90° hips and knees on a seat | Hip compression, the lap, clothing at the hips |
| 10 | Clothing | Poses 1–4 and 9 in turn | No poke-through, floating or tearing. N/A without garment meshes |
| 11 | Runtime | The game's Run, live | Frame rate alone and in a crowd of eight (on the device), plus the character's cost |

The thresholds, probes and limits are unchanged from Hood Hero:
- static poses don't drive volume helpers;
- poke-through is judged by eye;
- hidden geometry still counts;
- frame rate is only real on the device.

The runtime readout notes that it was measured in the BH Lab studio, whose key-light shadow pass costs more
than one character in a game scene would.

## Changing a test

Tests, poses, probes and cameras are data in `suite.ts`. A change to a test changes every subject's gate in every project, so:
- raise the bar, don't lower it;
- say why;
- rerun `npm run parity`, and update the Hood Hero fixture only when Hood Hero's own baseline changes with it.
