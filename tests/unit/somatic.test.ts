import { describe, expect, it } from "vitest";
import {
  DEFAULT_PHYSIQUE,
  MotorController,
  SEGMENTS,
  Skeleton,
  V3,
  World,
  type Intent,
  type Physique,
} from "../../src/somatic";

const DT = 1 / 120;
const idleIntent = (): Intent => ({
  move: new V3(),
  run: false,
  crouch: false,
  jump: false,
  lookAt: null,
});

function makeSim(physique: Physique = DEFAULT_PHYSIQUE) {
  const world = new World();
  const sk = new Skeleton(world, { ...physique });
  const ctrl = new MotorController(world, sk);
  return { world, sk, ctrl };
}

function stepFor(
  sim: ReturnType<typeof makeSim>,
  seconds: number,
  intentFor: (step: number) => Intent = idleIntent,
) {
  const n = Math.round(seconds / DT);
  const modes = new Set<string>();
  for (let i = 0; i < n; i++) {
    sim.ctrl.update(DT, intentFor(i));
    sim.world.step(DT);
    modes.add(sim.ctrl.mode);
  }
  return modes;
}

describe("somatic engine", () => {
  it("builds a 16-segment anthropometric skeleton and stands stably", () => {
    const sim = makeSim();
    expect(Object.keys(sim.sk.bodies)).toHaveLength(SEGMENTS.length);
    expect(sim.sk.totalMass).toBeCloseTo(DEFAULT_PHYSIQUE.mass, 0);

    stepFor(sim, 3);
    const t = sim.ctrl.telemetry();
    expect(t.mode).toBe("stand");
    expect(Number.isFinite(t.com.y)).toBe(true);
    expect(sim.sk.bodies.pelvis.pos.y).toBeGreaterThan(0.8);
    expect(t.speed).toBeLessThan(0.2);
  });

  it("walks forward and stops cleanly on zero intent", () => {
    const sim = makeSim();
    const walk: Intent = { move: new V3(0, 0, 1), run: false, crouch: false, jump: false, lookAt: null };
    stepFor(sim, 3, () => walk);
    const walkedZ = sim.sk.bodies.pelvis.pos.z;
    expect(walkedZ).toBeGreaterThan(2.0);
    expect(sim.ctrl.stepCount).toBeGreaterThan(1);

    stepFor(sim, 3);
    expect(sim.ctrl.telemetry().speed).toBeLessThan(0.25);
    expect(sim.sk.bodies.pelvis.pos.y).toBeGreaterThan(0.8);
  });

  it("recovers from a moderate lateral shove without falling", () => {
    const sim = makeSim();
    stepFor(sim, 0.5);
    sim.ctrl.push("chest", new V3(60, 0, 0));
    const modes = stepFor(sim, 4);
    expect(modes.has("fall")).toBe(false);
    expect(sim.ctrl.mode).toBe("stand");
    expect(sim.sk.bodies.pelvis.pos.y).toBeGreaterThan(0.8);
  });

  it("falls on knock-down and gets back up to standing", () => {
    const sim = makeSim();
    stepFor(sim, 0.5);
    sim.ctrl.push("chest", new V3(0, 0, -220));
    sim.ctrl.knockdown();
    const modes = stepFor(sim, 14);
    expect(modes.has("fall") || modes.has("down")).toBe(true);
    expect(modes.has("getup")).toBe(true);
    expect(sim.ctrl.mode).toBe("stand");
    expect(sim.sk.bodies.pelvis.pos.y).toBeGreaterThan(0.8);
  });

  it("scales skeleton proportions and mass with physique", () => {
    const light = makeSim({ height: 1.65, mass: 58, muscle: 0.35, fat: 0.2, strength: 0.9 });
    const heavy = makeSim({ height: 1.95, mass: 105, muscle: 0.85, fat: 0.3, strength: 1.3 });
    expect(heavy.sk.totalMass).toBeGreaterThan(light.sk.totalMass * 1.5);
    expect(heavy.sk.bodies.head.pos.y).toBeGreaterThan(light.sk.bodies.head.pos.y + 0.2);
  });
});
