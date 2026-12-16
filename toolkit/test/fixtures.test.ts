// Seeded ledger: every known defect is a fixture that must trip its code; the defect-free figure passes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runGate } from "../src/gate.ts";
import { CLEAN_FIXTURE, DEFECTS, syntheticFigure } from "../src/synthetic.ts";
import { TOOLKIT_ROOT } from "../src/version.ts";
import { tmp } from "./helpers.ts";

const gate = (file: string, id: string) => runGate({ id, model: join(TOOLKIT_ROOT, file), targetHeightM: 1.8 }, tmp(id), { now: "2026-12-16T00:00:00.000Z", writeStatus: false });

test("committed fixtures match the generator (no drift)", () => {
  for (const { defect, file } of [{ defect: "none" as const, file: CLEAN_FIXTURE }, ...DEFECTS]) {
    assert.ok(readFileSync(join(TOOLKIT_ROOT, file)).equals(syntheticFigure(defect)), `${file} is stale: run npm run fixtures`);
  }
});

test("the defect-free synthetic figure passes every check", async () => {
  const { report, passed } = await gate(CLEAN_FIXTURE, "clean");
  const bad = report.checks.filter((c) => c.pass !== true).map((c) => `${c.code}${c.clip ? `/${c.clip}` : ""}`);
  assert.deepEqual(bad, []);
  assert.equal(passed, true);
});

for (const d of DEFECTS) {
  test(`${d.defect} trips ${d.mustTrip.join(", ")} and nothing else at tier 1`, async () => {
    const { report, passed } = await gate(d.file, d.defect);
    const failed = report.checks.filter((c) => c.pass === false);
    for (const code of d.mustTrip) assert.ok(failed.some((c) => c.code === code), `${code} did not trip`);
    assert.deepEqual([...new Set(failed.filter((c) => c.tier === 1).map((c) => c.code))].sort(), [...d.mustTrip].sort());
    assert.equal(passed, false);
  });
}

test("inverted normals are located at the inner thighs and under the arms", async () => {
  const { report } = await gate("fixtures/defects/inverted-normals.glb", "inv");
  const c = report.checks.find((x) => x.code === "NORMALS_INVERTED")!;
  const regions = c.region!.join(" ");
  for (const r of ["thigh.l", "thigh.r", "upperArm.l", "upperArm.r"]) assert.ok(regions.includes(r), `region ${r} in ${regions}`);
  assert.ok(c.evidence && c.vertexSet && c.vertexSet.count === c.value);
});
