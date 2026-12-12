import { it, expect } from "vitest";
import {
  Human,
  axis,
  links,
  type Course,
} from "../../src/labs/character/second/human";
import { Vector3 as V } from "three";
const still = new V();
function trial(course: Course, push = 0) {
  const h = new Human(course),
    states = new Set<string>();
  let error = 0,
    low = 2;
  for (let i = 0; i < 720; i++) {
    if (i === 80 && push) h.push(new V(-push, 0, 0));
    h.step(
      course === "Steps" && i < 420
        ? axis(-Math.PI / 2).multiplyScalar(0.54)
        : still,
    );
    states.add(h.state);
    low = Math.min(low, h.joints[0].y);
    for (const [a, b, l] of links)
      error = Math.max(
        error,
        Math.abs(h.joints[a].distanceTo(h.joints[b]) - l),
      );
  }
  expect(error).toBeLessThan(0.025);
  return { states, h, low };
}
it("intercepts the same disturbance with the barrier or falls and stands again", () => {
  const open = trial("Studio", 190),
    wall = trial("Barrier", 190);
  expect(open.states.has("Falling")).toBe(true);
  expect(open.states.has("Rising")).toBe(true);
  expect(open.low).toBeLessThan(0.18);
  expect(open.h.joints[0].y).toBeGreaterThan(0.94);
  expect(wall.states.has("Bracing")).toBe(true);
  expect(wall.low).toBeGreaterThan(0.85);
  expect(trial("Studio", 80).states.has("Falling")).toBe(false);
});
it("steps onto the upper landing and follows a translating platform", () => {
  const stair = trial("Steps").h,
    deck = trial("Shuttle").h;
  expect(stair.joints[0].y).toBeGreaterThan(1.58);
  expect(stair.feet[0].p.y).toBeCloseTo(0.675);
  expect(Math.abs(deck.p.x - deck.drift)).toBeLessThan(0.2);
});
it("traction affects stopping distance", () => {
  function slide(course: Course) {
    const h = new Human(course);
    for (let i = 0; i < 240; i++) h.step(axis(0));
    const start = h.p.z;
    for (let i = 0; i < 240; i++) h.step(still);
    return h.p.z - start;
  }
  expect(slide("Ice")).toBeGreaterThan(slide("Studio") * 2);
});
it("transmits wrist displacement to the shoulder and keeps ankle support", () => {
  const h = new Human(),
    w = h.joints[15].clone(),
    shoulder = h.joints[13].clone();
  h.grab = { index: 15, target: w.clone().add(new V(0.36, 0.48, 0)) };
  for (let i = 0; i < 40; i++) h.step(still);
  expect(h.joints[15].distanceTo(w)).toBeGreaterThan(0.23);
  expect(h.joints[13].distanceTo(shoulder)).toBeGreaterThan(0.025);
  expect(Math.min(h.joints[6].y, h.joints[12].y)).toBeCloseTo(0.096, 1);
});
it("mass changes takeoff and flight is followed by load absorption", () => {
  function leap(mass: number) {
    const h = new Human();
    h.config.mass = mass;
    h.jump();
    let peak = 0,
      compression = 0;
    for (let i = 0; i < 240; i++) {
      h.step(still);
      peak = Math.max(peak, h.air);
      if (peak && !h.air) compression = Math.max(compression, h.compression);
    }
    expect(compression).toBeGreaterThan(0.065);
    expect(h.air).toBe(0);
    return peak;
  }
  expect(leap(62)).toBeGreaterThan(leap(101));
});
