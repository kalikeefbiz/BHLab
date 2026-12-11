import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { lab, openLab } from "./helpers";
// @ts-expect-error plain ES module script
import { compareReports } from "../../scripts/parity.mjs";

// Regression: BH Lab measures exactly what Hood Hero's own Lab measured (its committed baseline, at the same
// pinned commit), for one subject of every rig family and loading feature. The full 24-subject run is
// `npm run parity` (docs/TESTING.md).
const SUBJECTS = ["mc", "justice", "mr-lewis", "mega", "round5", "quanny-board", "body-male-adult-lean"];
test.describe.configure({ mode: "parallel" });
for (const id of SUBJECTS) {
  test(`@gl parity with Hood Hero's baseline: ${id}`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-chromium", "geometry is viewport-independent: checked once");
    test.setTimeout(240_000);
    const ref = JSON.parse(readFileSync(new URL(`../fixtures/hood-hero-baseline/${id}.json`, import.meta.url), "utf8"));
    await openLab(page, `p=hood-hero&c=${id}&t=squat`);
    const report = await lab(page, "report");
    report.selfCheck = await lab(page, "selfCheck");
    expect(compareReports(ref, report)).toEqual([]);
  });
}
