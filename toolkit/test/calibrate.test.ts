import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { readGlb, sha256, writeGlb } from "../src/glb.ts";
import { runGate } from "../src/gate.ts";
import { buildDerived } from "../src/calibrate.ts";
import { validate } from "../src/schema.ts";
import { CLEAN_FIXTURE } from "../src/synthetic.ts";
import { TOOLKIT_ROOT } from "../src/version.ts";
import { tmp } from "./helpers.ts";

/** The clean figure, turned 120° away from +Z, scaled ×0.013 (a centimetre-ish export) and moved off the origin. */
function misplaced(dir: string) {
  const glb = readGlb(readFileSync(join(TOOLKIT_ROOT, CLEAN_FIXTURE)));
  const j = glb.json;
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(120));
  j.nodes!.push({ name: "export_root", children: j.scenes![0].nodes, rotation: q.toArray(), scale: [0.013, 0.013, 0.013], translation: [2, -0.4, 5] });
  j.scenes![0].nodes = [j.nodes!.length - 1];
  const p = join(dir, "misplaced.glb");
  writeFileSync(p, writeGlb(glb));
  return p;
}

test("calibrate computes scale, ground, yaw and pivot, applies them to a derived copy, and they hold", async () => {
  const dir = tmp("cal");
  const src = misplaced(dir);
  const before = sha256(readFileSync(src));
  const { sidecar, report } = await runGate({ id: "misplaced", model: src, targetHeightM: 1.75 }, join(dir, "out"), { now: "2026-12-16T00:00:00.000Z" });
  assert.equal(sha256(readFileSync(src)), before, "the source file is never modified");
  assert.deepEqual(validate("bh-asset-sidecar", sidecar), []);
  assert.equal(sidecar.sourceHash, before);
  const yaw = sidecar.stack.find((c) => c.op === "yaw") as { degrees: number };
  assert.ok(Math.abs(Math.abs(yaw.degrees) - 120) < 0.01, `yaw ${yaw.degrees}`);
  const derived = report.inspect.derived!;
  assert.ok(Math.abs(derived.standingHeightM - 1.75) < 1e-3, `height ${derived.standingHeightM}`);
  assert.ok(Math.abs(derived.lowestFootVertex.restY!) < 1e-3);
  assert.ok(Math.abs(derived.facing.yawDeg!) < 0.01);
  const held = report.checks.find((c) => c.code === "CALIBRATION_HELD")!;
  assert.equal(held.pass, true, JSON.stringify(held));
  assert.equal(report.derivedHash, sidecar.derived!.hash);
  assert.equal(sha256(readFileSync(join(dir, "out", "misplaced.calibrated.glb"))), sidecar.derived!.hash);
  // The same motion verdicts as the clean figure: calibration changed placement, not the asset.
  assert.equal(report.summary.gatePassed, true);
});

test("the derived copy is rebuilt from the stack alone, and refuses a different source", async () => {
  const dir = tmp("cal2");
  const src = misplaced(dir);
  const { sidecar } = await runGate({ id: "m", model: src, targetHeightM: 1.75 }, join(dir, "out"), { writeStatus: false });
  assert.equal(sha256(buildDerived(src, sidecar)), sidecar.derived!.hash, "deterministic from the declarative stack");
  assert.throws(() => buildDerived(join(TOOLKIT_ROOT, CLEAN_FIXTURE), sidecar), /does not match/);
});
