# Motion Lab II

Run `npm run dev` and visit `/character/2/`. The original benchmark remains at `/character/`. Both entries use the same local Three.js dependency. Generation 2 retains the original visual identity, procedural head and footwear, with a new physical simulation and body renderer. Neither motion demonstration requests an external character or animation file.

## Comparing responses

1. Reset on Studio, then tap Push. The default 190 N·s impulse is directed along world −X. Observe the loss of support and return to standing.
2. Tap Studio and choose Barrier. Push again. The near arm can intercept the wall before support is lost. Rotate the camera with a drag on empty space.
3. Under settings, lower the impulse to 80 N·s and repeat in Studio. Compare the step and displacement. Reset keeps the settings. Restore defaults resets the physics.
4. Turn on Rig. Blue points and links show the physical skeleton. Orange is mass centre, pink is the projected capture point. The rings and percentages estimate stance loading from support and mass position. They do not measure contact force.
5. Replay retains at most six seconds of poses, sampled at 40 Hz. Scrub to pause or tap +1 for 25 ms steps. Leaving replay resumes the original simulation. Recording stays in memory.
6. On Steps move left in the initial view. Try a reversal on Ice, then on Studio. Shuttle has a laterally moving surface. Pull individual joints slowly or flick for an impulse. On a keyboard use WASD and Space.

## Runtime

The standalone controller in `src/labs/character/second/human.ts` uses metres, seconds, world Y up and a fixed 120 Hz tick. Give `Human.step` a horizontal unit-disc intent. The controller owns the joints. Read them after each tick and apply inputs via `push`, `jump`, `crouch` and `grab`. The independent body renderer consumes that state.

Sixteen weighted particles use position-based distance projections, minimum flexion spans, ground contacts and damped target-relative motors. The gait planner predicts alternating placements from velocity and foot support. Motor targets come from analytic two-link solves, turn anticipation, breathing and stance transfer. During a fall the controller releases posture motors, maintains a short protective reach, then ramps the motors back toward a compressed stance. A sustained capture error triggers loss of support. The barrier reaction requires a reachable target and proximity from the simulated wrist. Muscular effort and recovery are approximated through strength and fatigue.

## Limits

This is a hybrid controller. Upright locomotion uses a driven root, and standing back up uses timed assistance. The solver does not enforce anatomical limits in every axis or general body self-collision. Limbs may intersect during falls or extreme pulls. Course geometry uses simplified contacts. The stairs are a height field, the barrier is a single support plane and the shuttle is an effectively infinite moving belt. Ground response, grip, soft tissue, muscle bulging and cloth folds are approximations. The surface is continuous across elbows and knees, with separate garments and extremities. Hair follows the head. Test performance on device before choosing a mobile quality target.

Run `npm test` for controller regressions and `VITE_BASE_PATH=/BHLab/ npm run build` for the Pages build.
