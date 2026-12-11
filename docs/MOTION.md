# Motion Lab

Open `/character/` for the real-time experiment. The existing asset validation suite remains available at `/character/?studio` and through project and subject deep links. The motion entry loads no provider, character files or animation clips.

## Using the controller

Import `Human` from `src/labs/character/dynamics.ts`. Coordinates are metres, Y up, facing +Z. Supply a world-space horizontal intent of length 0–1 to `step(1/120, intent)` from a fixed-step accumulator. Call `push` with a horizontal impulse in N·s. Set mass in kg, toggle crouch, or call jump. Enable wall and set wallX to the vertical plane's X coordinate on the positive side of the actor.

The controller integrates a force-limited root, a damped torso response, ballistic flight and a compressive suspension. During recovery the horizontal acceleration includes a linear inverted pendulum approximation around the mean support position. The swing planner predicts touchdown from velocity, stance width and lean. Stance feet stay in world coordinates. The state label is observational and never selects an animation.

Call `athlete(group)` once on an identity Three.js group and invoke the returned pose function with the simulated human after stepping. It generates geometry from cross sections, solves two-link legs against ankle goals and directs the arms toward a nearby wall. The controller runs without a renderer. The pose layer can be replaced independently.

## Limits

Single-plane wall and level floor only. The wall constrains the root, with visual hand placement. There is no hand friction solver or fall-to-ragdoll transition. Very large impulses can stretch leg segments beyond normal reach. Surface pieces overlap at joints. Muscle and fabric response are approximated through pose-dependent dimensions. Hair follows the head. The vectors indicate horizontal velocity and lean direction with scaled lengths.
