# Motion Lab III

The Human Standard is an independent character study for Black House Lab. Each milestone has a frozen showroom, a source package and a record of measured limits. The [current showroom](../character/3/) receives further work. The archived builds retain their original controllers, assets and timing behavior.

## 02 · Turns, foot contact and replay

**14 December 2026** · Build `dd995df` · Development milestone

[Play 02](releases/02/) · [Source kit](releases/02/astra/Astra.zip) · [Blender file](releases/02/astra/Astra.blend) · [Animated GLB](releases/02/astra/Astra.glb) · [Validation](releases/02/astra/report.html) · [Checksums](releases/02/manifest.json)

**What changed.** A continuous turning arc and better anticipation of rising steps address ankle reversals and sudden knee bends. Heel lift, foot pivots, hand release and arm swing have been retimed. This build adds interpolated slow motion, exact frame stepping, skinned foot contacts and estimated center of mass.

**Try it.** Select Terrain and change direction after descending the ramp. Enable the pulse icon, pause and step through the recording with the speed menu. Watch the support outline change as a foot lifts. Switch between the Mobile and Studio meshes in Settings.

**Evidence.** The largest one-tick terrain joint change fell from 114.4° to 26.3°. A 300-interval running replay at 0.1× went from 270 repeated positions to zero. All 23 controller and asset tests passed. [Compare motion measurements](releases/02/astra/report.html) or inspect the [walk](evidence/02/walk.jpg), [sprint](evidence/02/sprint.jpg), [stairs](evidence/02/stairs.jpg), [vault](evidence/02/vault.jpg), [climb](evidence/02/climb.jpg) and [roll](evidence/02/roll.jpg) frame by frame.

**Next decision.** The measured gains warrant keeping the new controller. The sprint hand comes close to the hip, the vault holds the leg tuck too long and fast upper-body movement during the roll needs attention. Lateral disturbances, character art and performance on a physical phone remain open.

## 01 · First playable foundation

**14 December 2026** · Build `8a11b1b` · Development milestone

[Play 01](releases/01/) · [Source kit](releases/01/astra/Astra.zip) · [Blender file](releases/01/astra/Astra.blend) · [Animated GLB](releases/01/astra/Astra.glb) · [Original report](releases/01/astra/REPORT.md) · [Checksums](releases/01/manifest.json)

**What changed.** An original continuous body, two mesh densities, 68 articulated nodes, 13 corrective channels and 19 reusable clips now work together across seven controllable test areas. The kit includes an editable Blender scene and a standalone integration example.

**Try it.** Reverse a sprint. Interrupt a climb with F or Settings → Apply disturbance. Compare recovery by the wall and in open space. Tilt the two-handed case and inspect it with the hand camera. Pause, scrub and replay with contact markers enabled.

**Evidence.** All 18 controller and integrity tests passed in the checkout and in the independently extracted kit. The three GLBs passed Khronos validation. A Blender reload checked 6,460 joint positions. The measured maximum position error was under 0.003 mm. The moving grip sequences showed up to 1.10 mm overlap with modeled handles.

**Performance after publication.** Chromium 156 with SwiftShader on Linux took 230.824 seconds for 60 simulated seconds at the iPhone 13 viewport size. We recorded 654 frame intervals, 2.83 FPS overall, 316.7 ms median and 683.3 ms at the 95th percentile. Median simulation and recording time per batch was 1.5 ms. This is slower than the 4.12 FPS pre-release pilot. Rendering cost needs further investigation. Physical iPhone 13 performance is unknown. [Summary](evidence/device-M01.json) · [Frame samples, GZIP](evidence/device-M01.json.gz)

**Next decision.** Contact tuning already reduced the worst measured handle overlap from about 32 mm. Remaining gaps include the stepwise display at very slow rates, limited lateral reactions, artist review of joint shapes and validation on physical iPhone 13 hardware. These warrant another iteration. No production sign-off has been issued.

## Comparing builds

Start with the same area, gait and camera in both builds. Use Settings → Device test for the same 60 seconds of simulated activity. Keep the tab visible, record the browser and device, and export results after each pass. For sustained tests, use 15 laps. Measured wall time can exceed simulated time. A desktop browser using a phone viewport cannot validate iOS rendering performance.
