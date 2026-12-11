// The Character Lab's standard: the eleven-test suite, the gate and the report, and the parity comparator.
import { describe, expect, it } from "vitest";
import { SUITE, CLOTHING_SEQUENCE, testById } from "../../src/labs/character/suite";
import { gateOf, reviewKey, REPORT_FORMAT, type TestRecord } from "../../src/labs/character/report";
// @ts-expect-error plain ES module script
import { compareReports } from "../../scripts/parity.mjs";
import { readFileSync } from "node:fs";

describe("standard suite", () => {
  it("has the eleven gate tests, numbered 1 to 11, in order", () => {
    expect(SUITE.map((t) => t.id)).toEqual(["squat", "bicep", "overhead", "twist", "fist", "idle", "sprint", "stop", "seated", "clothing", "runtime"]);
    expect(SUITE.map((t) => t.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });
  it("every test says what the reviewer judges and has a camera", () => {
    for (const t of SUITE) { expect(t.checks.length, t.id).toBeGreaterThan(20); expect(t.cameras.length, t.id).toBeGreaterThan(0); }
  });
  it("pose tests have poses, clip tests have clips, the clothing test replays real poses", () => {
    for (const t of SUITE.filter((x) => x.kind === "pose")) expect(t.pose?.length, t.id).toBeGreaterThan(0);
    for (const t of SUITE.filter((x) => x.kind === "clip")) expect(t.clips?.length, t.id).toBeGreaterThan(0);
    for (const id of CLOTHING_SEQUENCE) expect(testById(id)?.kind).toBe("pose");
  });
});

describe("gate and report", () => {
  const rec = (id: string, verdict: TestRecord["verdict"]): TestRecord => ({ id, n: 1, name: id, source: "", status: "measured", readouts: [], verdict, note: "", verdictAt: null });
  it("is complete only when every test has a verdict, and lists failures", () => {
    expect(gateOf([rec("a", "PASS"), rec("b", null)])).toEqual({ complete: false, failed: [], unreviewed: ["b"] });
    expect(gateOf([rec("a", "PASS"), rec("b", "FAIL"), rec("c", "N/A")])).toEqual({ complete: true, failed: ["b"], unreviewed: [] });
  });
  it("keeps verdicts per project and subject, never under a game save key", () => {
    expect(reviewKey("hood-hero", "mc")).toBe("bh-lab:character:v1:hood-hero:mc");
    expect(REPORT_FORMAT).toBe("bh-lab-character-report");
  });
});

describe("parity comparator", () => {
  const ref = JSON.parse(readFileSync(new URL("../fixtures/hood-hero-baseline/mc.json", import.meta.url), "utf8"));
  it("finds a report identical to itself", () => expect(compareReports(ref, structuredClone(ref))).toEqual([]));
  it("catches a changed readout", () => {
    const c = structuredClone(ref);
    c.tests[0].readouts[0].value = "changed";
    expect(compareReports(ref, c).length).toBe(1);
  });
});
