import { it, expect } from "vitest";
import { Vector3 } from "three";
import { Human } from "../../src/labs/character/dynamics";
const tick = (h: Human, frames: number, input = new Vector3()) => {
  for (let i = 0; i < frames; i++) h.step(1 / 120, input);
};
it("scales impulse by mass and recaptures stance", () => {
  const h = new Human();
  h.mass = 90;
  h.push(new Vector3(180, 0, 0));
  expect(h.v.x).toBeCloseTo(2);
  tick(h, 360);
  expect(h.p.x).toBeGreaterThan(0.25);
  expect(h.speed).toBeLessThan(0.01);
  for (const f of h.feet) expect(f.p.distanceTo(h.p)).toBeLessThan(0.27);
});
it("loads, leaves ground and absorbs landing", () => {
  const h = new Human();
  h.jump();
  tick(h, 18);
  expect(h.compression).toBeGreaterThan(0.1);
  tick(h, 42);
  expect(h.p.y).toBeGreaterThan(0.4);
  tick(h, 45);
  expect(h.p.y).toBe(0);
  expect(h.compression).toBeGreaterThan(0.08);
  tick(h, 120);
  expect(h.compression).toBeCloseTo(0);
});
it("holds a support foot and respects the wall", () => {
  const h = new Human();
  h.wall = true;
  for (let i = 0; i < 240; i++) {
    const feet = h.feet.map((f) => f.p.clone());
    tick(h, 1, new Vector3(1, 0, 0));
    expect(h.p.x).toBeLessThanOrEqual(0.721);
    expect(h.feet.some((f, j) => f.p.equals(feet[j]))).toBe(true);
  }
  expect(h.contact).toBeGreaterThan(0);
});
