import { describe, expect, it } from "vitest";
import {
  BONE_DEFS,
  ControlInput,
  KinesisEngine,
  TOTAL_REFERENCE_MASS,
  getStature,
  solveTwoBoneIK,
  v3,
} from "../../src/kinesis";

const IDLE_INPUT: ControlInput = {
  moveX: 0,
  moveZ: 0,
  sprint: false,
  crouch: false,
  jumpPressed: false,
  actionPressed: false,
  strikePressed: false,
};

function stepSeconds(engine: KinesisEngine, seconds: number, input: ControlInput = IDLE_INPUT): void {
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) {
    engine.update(1 / 60, {
      ...input,
      jumpPressed: i === 0 ? input.jumpPressed : false,
      actionPressed: i === 0 ? input.actionPressed : false,
      strikePressed: i === 0 ? input.strikePressed : false,
    });
  }
}

describe("KINESIS Biomechanical Human Engine", () => {
  it("constructs a 22-bone anthropometric skeleton with realistic stature and mass", () => {
    expect(BONE_DEFS.length).toBe(22);
    expect(TOTAL_REFERENCE_MASS).toBeGreaterThan(72);
    expect(TOTAL_REFERENCE_MASS).toBeLessThan(92);

    const engine = new KinesisEngine();
    const stature = getStature(engine.worldTransforms);
    expect(stature).toBeGreaterThan(1.65);
    expect(stature).toBeLessThan(1.95);
  });

  it("maintains stable, living idle balance with breathing & subtle posture modulation", () => {
    const engine = new KinesisEngine();
    stepSeconds(engine, 1.5);
    const tel = engine.getTelemetry();
    expect(tel.state).toBe("BALANCED");
    expect(tel.stabilityMargin).toBeGreaterThan(0);
    expect(tel.leftGrounded).toBe(true);
    expect(tel.rightGrounded).toBe(true);
    expect(engine.muscles.chest_breath).toBeGreaterThan(0.05);
  });

  it("solves analytical 2-bone IK cleanly within reach", () => {
    const res = solveTwoBoneIK(
      v3(0, 0.9, 0),
      { x: 0, y: 0, z: 0, w: 1 },
      v3(0, 0.25, 0.12),
      v3(0, 0, 1),
      0.435,
      0.42,
      false,
    );
    expect(res.reached).toBe(true);
    expect(res.lowerFlex).toBeGreaterThan(0.2);
    expect(res.lowerFlex).toBeLessThan(2.5);
  });

  it("locomotes forward with momentum and climbs stepped stairs cleanly", () => {
    const engine = new KinesisEngine();
    engine.reset(v3(4.0, 0.96, 0.9), Math.PI);
    const startY = engine.rootPos.y;
    stepSeconds(engine, 1.6, { ...IDLE_INPUT, moveZ: -0.85 });
    expect(engine.rootPos.z).toBeLessThan(-0.8);
    expect(engine.rootPos.y).toBeGreaterThan(startY + 0.35);
    expect(engine.state).toBe("BALANCED");
  });

  it("triggers Euphoria protective stepping & wall-brace when shoved near the brace wall", () => {
    const engine = new KinesisEngine();
    engine.reset(v3(-1.75, 0.96, 2.8), 0);
    engine.applyImpulse("chest", v3(-230, 20, 15));
    expect(engine.state).toBe("STUMBLING");

    let braced = false;
    for (let i = 0; i < 60; i++) {
      engine.update(1 / 60, IDLE_INPUT);
      if (engine.getTelemetry().braceHit !== null) braced = true;
    }
    expect(braced).toBe(true);
    expect(engine.getTelemetry().stumbleSteps).toBeGreaterThanOrEqual(1);
  });

  it("transitions to compliant active-ragdoll on leg sweep and autonomously gets back up", () => {
    const engine = new KinesisEngine();
    engine.applyImpulse("shin_l", v3(0, 120, 360));
    expect(engine.state).toBe("RAGDOLL");

    let sawGettingUp = false;
    for (let i = 0; i < 280; i++) {
      engine.update(1 / 60, IDLE_INPUT);
      if (engine.state === "GETTING_UP") sawGettingUp = true;
    }
    expect(sawGettingUp).toBe(true);
    expect(engine.state).toBe("BALANCED");
  });

  it("executes context-sensitive vault over barrier and vehicle entry/exit", () => {
    const engine = new KinesisEngine();
    // Vault barrier
    engine.reset(v3(0, 0.96, 1.55), 0);
    stepSeconds(engine, 0.1);
    expect(engine.getTelemetry().contextAction.kind).toBe("vault");
    stepSeconds(engine, 0.85, { ...IDLE_INPUT, actionPressed: true });
    expect(engine.rootPos.z).toBeGreaterThan(2.6);
    expect(engine.state).toBe("BALANCED");

    // Vehicle entry & exit
    engine.reset(v3(-3.35, 0.96, -4.5), -Math.PI * 0.5);
    stepSeconds(engine, 0.1);
    expect(engine.getTelemetry().contextAction.kind).toBe("vehicle_enter");
    stepSeconds(engine, 0.3, { ...IDLE_INPUT, actionPressed: true });
    expect(engine.state).toBe("IN_VEHICLE");
    stepSeconds(engine, 0.2, { ...IDLE_INPUT, actionPressed: true });
    expect(engine.state).toBe("BALANCED");
  });
});
