# Motion Lab III

The Human Standard is an independent character study for Black House Lab. Each milestone has a frozen showroom, a source package and a record of measured limits. The [current showroom](../character/3/) receives further work. The archived builds retain their original controllers, assets and timing behavior.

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
