import { describe, expect, it } from "vitest";
import { Box3, Mesh, Scene, Vector3 } from "three";
import { createHeartwell, fromSettlement, type Settlement } from "../../heartwell/machine.js";
import tape from "../../heartwell/shift.json";

describe("Heartwell", () => {
  it("reads Sim without changing it or applying staffing or overdrive twice", () => {
    const sim: Settlement = {
      S: {
        hw: {
          staff: { ext: 2, tur: 3, pur: 3 },
          overdrive: true,
          aq: 8000,
          coolant: 60,
          raw: 93,
          lv: { ext: 2, pur: 1, pool: 1, tur: 1 },
          broken: { turA: true },
          cond: { turA: 22, turB: 91 },
        },
        res: { wood: 23, water: 1650 },
      },
      C: { waterCap: 2200 },
      hwRates: { ext: 250, pur: 162, pump: 130 },
      hwLoad: 0.45,
      turOut: { turA: 0, turB: 13.2 },
      h: 0.56,
    };
    const copy = structuredClone(sim);
    const input = fromSettlement(sim);
    expect(input).toMatchObject({
      ext: 0.45,
      turA: 0,
      turB: 1.2,
      pur: 0.675,
      fuel: 1.4,
      reserve: 0.75,
      coolant: 0.5,
      pump: 0.25,
      heat: 0.56,
    });
    input.cond!.turA = 100;
    input.broken!.turA = false;
    expect(sim).toEqual(copy);
    sim.S.hw.aq = 0;
    sim.S.hw.raw = 0;
    sim.S.res.wood = 0;
    expect(fromSettlement(sim)).toMatchObject({ ext: 0, pur: 0, fuel: 0 });
    expect(fromSettlement(sim, undefined, { pur: 60, pump: 52 })).toMatchObject({ pur: 0.25, pump: 0.1 });
  });
  it("keeps mechanisms, fault gates, water, upgrades and ownership independent", () => {
    const machine = createHeartwell({ quality: 0 });
    const { root, parts, rig, update } = machine;
    const stage = new Scene();
    stage.add(root);
    expect(Object.keys(parts).sort()).toEqual(["drill", "pool", "pump", "silo", "steam", "turA", "turB"]);
    let triangles = 0;
    root.traverseVisible((o) => {
      if (o instanceof Mesh) triangles += o.geometry.index!.count / 3;
    });
    expect(triangles).toBeLessThan(100000);
    const size = new Box3().setFromObject(root).getSize(new Vector3());
    expect(size.x).toBeGreaterThan(24);
    expect(size.x).toBeLessThan(28);
    expect(size.y).toBeGreaterThan(17);
    const ram = rig.pistons![0];
    const initial = ram.position.y;
    update(0.35, {
      turB: 1.25,
      broken: { turA: true, drill: true },
      reserve: 0,
      lv: { ext: 2, tur: 1, pur: 3, pool: 1 },
    });
    expect(rig.turA!.rotation.z).toBeCloseTo(0, 9);
    expect(rig.turB!.rotation.z).toBeGreaterThan(0);
    expect(rig.auger!.rotation.y).toBeCloseTo(0, 9);
    expect(rig.water!.visible).toBe(false);
    expect(ram.position.y).not.toBe(initial);
    expect(root.getObjectByName("Booster race 2")?.visible).toBe(true);
    expect(root.getObjectByName("Stator 2")?.visible).toBe(false);
    expect(root.getObjectByName("Filter manifold 3")?.visible).toBe(true);
    expect(root.getObjectByName("Pressure jacket 2")?.visible).toBe(false);
    const held = ram.position.y;
    update(0.45, { broken: { pump: true }, lv: { tur: 2, pool: 3 }, reserve: 1 });
    expect(ram.position.y).toBe(held);
    expect(rig.turA!.rotation.z).toBeLessThan(0);
    expect(rig.auger!.rotation.y).toBeGreaterThan(0);
    expect(rig.water!.visible).toBe(true);
    expect(root.getObjectByName("Stator 2")?.visible).toBe(true);
    expect(root.getObjectByName("Pressure jacket 3")?.visible).toBe(true);
    machine.dispose();
    expect(stage.children.length).toBe(0);
  });
  it("gates spray and steam on motion and immersion, and never rotates the casing", () => {
    const w = createHeartwell({ part: "turA", quality: 1 });
    const spray = w.root.getObjectByName("turA / spray")!;
    const steam = w.root.getObjectByName("turA / steam")!;
    expect(w.parts.turB).toBeUndefined();
    w.update(0.16, { coolant: 0, turA: 1 });
    expect(spray.visible).toBe(false);
    expect(steam.visible).toBe(true);
    w.update(0.16, { coolant: 1, turA: 1 });
    expect(spray.visible).toBe(true);
    const q = w.rig.turA!.rotation.z;
    w.update(0.16, { coolant: 1, turA: 0 });
    expect(spray.visible).toBe(false);
    expect(steam.visible).toBe(false);
    expect(w.rig.turA!.rotation.z).toBe(q);
    expect(w.parts.turA!.rotation.z).toBeCloseTo(0, 9);
    w.dispose();
  });
  it("keeps every pump plunger inside the glands on both mounting frames", () => {
    for (const part of ["all", "pump"] as const) {
      const kit = createHeartwell({ part, quality: 0 });
      for (let i = 0; i < 19; i++) {
        kit.update(0.091, { pump: 1 });
        for (const plunger of kit.rig.pistons!) {
          const local = (plunger.position.y - (part === "pump" ? 2.123 : 0)) / plunger.scale.y;
          expect(local).toBeGreaterThan(0.785);
          expect(local).toBeLessThan(1.129);
        }
      }
      kit.dispose();
    }
  });
  it("includes an independent west trip, repair and extraction shift in the recorded day", () => {
    expect(tape).toHaveLength(96);
    expect(tape[32][9]).toBe(0);
    expect(tape[32][10]).toBeGreaterThan(0);
    expect(tape[48][9]).toBeGreaterThan(0);
    expect(tape[64][7]).toBe(0);
    expect(tape[79][3]).toBeGreaterThan(tape[64][3] as number);
    expect(tape[80][7]).toBeGreaterThan(0);
  });
  it("stops the downhole screw at depletion and keeps treated water separate", () => {
    const section = createHeartwell({ part: "bore", quality: 0 });
    section.update(0.5, { aquifer: 0.3, reserve: 0 });
    expect(section.rig.table!.visible).toBe(true);
    const angle = section.rig.shaft!.rotation.y;
    expect(angle).toBeLessThan(0);
    section.update(0.5, { aquifer: 0, reserve: 1 });
    expect(section.rig.table!.visible).toBe(false);
    expect(section.rig.shaft!.rotation.y).toBe(angle);
    section.dispose();
    const installed = createHeartwell({ includeBore: true, quality: 0 });
    expect(installed.parts.bore!.position.y).toBeCloseTo(-13.6);
    installed.update(0.5, { aquifer: 0, reserve: 1 });
    expect(installed.rig.water!.visible).toBe(true);
    expect(installed.rig.auger!.rotation.y).toBe(0);
    installed.dispose();
  });
});
