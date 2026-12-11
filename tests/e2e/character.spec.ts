import { test, expect } from "@playwright/test";
import { collectErrors, isPhone, lab, noHorizontalOverflow, openLab } from "./helpers";

// The ported Hood Hero Lab check, on BH Lab's shell: a subject loads, measures exactly at rest, runs the
// whole suite and keeps a verdict.
test("@gl character lab: the MC loads, measures exactly at rest, runs the suite and keeps a verdict", async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await openLab(page, "p=hood-hero&c=mc&t=squat");
  const info = await lab(page, "info");
  expect(info.rig).toBe("canonical");
  expect(info.project).toBe("hood-hero");
  expect(info.clips).toContain("game:idle");
  const check = await lab(page, "selfCheck");
  expect(check.min).toBeGreaterThan(0.999);
  expect(check.max).toBeLessThan(1.001);
  expect(check.probeWorst).toBeLessThan(0.001);

  // Eleven tests in the dock; on the phone each is a 44 px touch target.
  const tests = page.locator("#tests button");
  await expect(tests).toHaveCount(11);
  if (isPhone(page)) for (let i = 0; i < 11; i++) expect((await tests.nth(i).boundingBox())!.height).toBeGreaterThanOrEqual(44);

  const squat = await lab(page, "measure", "squat");
  expect(squat.status).toBe("measured");
  expect(squat.readouts.find((r: any) => r.key === "volume.knee L").raw).toBeLessThan(0);
  for (const id of ["bicep", "overhead", "twist", "fist", "idle", "sprint", "stop", "seated", "clothing", "runtime"]) {
    expect((await lab(page, "measure", id)).status, id).toBe("measured");
  }

  // The reviewer gives a verdict; it survives a reload and goes into the report.
  if (isPhone(page)) await page.locator("#camBtn").waitFor();
  await page.evaluate(() => document.querySelector<HTMLButtonElement>('[data-tab="validation"]')!.click());
  await page.locator("#note").fill("knees fold cleanly");
  await page.locator('[data-verdict="PASS"]').click();
  await expect(page.locator('[data-verdict="PASS"]')).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await page.waitForFunction(() => (window as any).__lab?.ready(), null, { timeout: 180_000 });
  const report = await lab(page, "report");
  expect(report.format).toBe("bh-lab-character-report");
  expect(report.project.id).toBe("hood-hero");
  expect(report.project.sourceCommit).toMatch(/^[0-9a-f]{40}$/);
  expect(report.tests).toHaveLength(11);
  const s = report.tests.find((t: any) => t.id === "squat");
  expect(s.verdict).toBe("PASS");
  expect(s.note).toBe("knees fold cleanly");
  expect(report.gate.complete).toBe(false);
  await expect(page.locator('#tests [data-test="squat"] .bh-dot.PASS')).toHaveCount(1);

  // Every inspection view switches without errors.
  for (const v of ["wire", "bones", "weights", "influences", "strain", "shaded"]) await lab(page, "view", v);
  await page.waitForTimeout(300);
  await noHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test("@gl character lab: a missing clip and a rig without fingers are reported, not faked", async ({ page }) => {
  await openLab(page, "p=hood-hero&c=flacco&t=stop");
  await expect(page.locator("#status")).toContainText("Missing clip");
  expect((await lab(page, "measure", "stop")).status).toBe("missing-clip");
  expect((await lab(page, "measure", "fist")).status).toBe("not-applicable");
  expect((await lab(page, "info")).rig).toBe("rigify");
});

test("@gl character lab: verdicts given in Hood Hero's in-game Lab carry over", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => localStorage.setItem("hh-character-lab-v1:justice", JSON.stringify({ reviewer: "Owner", tests: { idle: { verdict: "FAIL", note: "arms behind thighs", at: "2026-12-11T00:00:00Z" } } })));
  await openLab(page, "p=hood-hero&c=justice&t=idle");
  const report = await lab(page, "report");
  expect(report.reviewer).toBe("Owner");
  expect(report.tests.find((t: any) => t.id === "idle").verdict).toBe("FAIL");
  expect(report.gate.failed).toEqual(["idle"]);
});

test("character lab: an unusable manifest shows the error state with a way to retry", async ({ page }) => {
  await page.goto("character/?manifest=/projects/does-not-exist.json");
  const state = page.locator('.bh-state[data-kind="error"]');
  await expect(state).toBeVisible({ timeout: 30_000 });
  await expect(state).toContainText("The subject manifest couldn't be used");
  await expect(state.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("@gl character lab: layout keeps the viewport first and every panel reachable", async ({ page }) => {
  const errors = collectErrors(page);
  await openLab(page, "p=hood-hero&c=body-male-v1");
  const vp = page.viewportSize()!;
  const dock = (await page.locator(".bh-dock").boundingBox())!;
  expect(dock.y + dock.height).toBeLessThanOrEqual(vp.height);
  const stage = (await page.locator(".bh-stage").boundingBox())!;
  if (isPhone(page)) {
    // Phone: the stage is the whole screen under the bar; rail and inspector are hidden until asked for.
    expect(stage.width).toBe(vp.width);
    await expect(page.locator(".bh-rail")).toBeHidden();
    await expect(page.locator(".bh-inspector")).toBeHidden();
    expect(dock.height).toBeLessThan(140); // two compact rows
    await page.getByRole("button", { name: "Subjects" }).click();
    await expect(page.locator(".bh-rail")).toBeVisible();
    await expect(page.locator('.bh-list a[aria-current="true"]')).toHaveText(/Body male v1/);
    await page.getByRole("button", { name: "Close subjects" }).click();
    await expect(page.locator(".bh-rail")).toBeHidden();
    await page.getByRole("button", { name: "Inspector (I)" }).click();
    await expect(page.locator(".bh-inspector")).toBeVisible();
    await page.getByRole("tab", { name: "Diagnostics" }).click();
    await expect(page.locator("#readouts .bh-readout").first()).toBeVisible();
    // Playback stays in reach above the sheet.
    const sheet = (await page.locator(".bh-inspector").boundingBox())!;
    const dock2 = (await page.locator(".bh-dock").boundingBox())!;
    expect(dock2.y + dock2.height).toBeLessThanOrEqual(sheet.y + 1);
    await page.getByRole("button", { name: "Close inspector" }).click();
    await expect(page.locator(".bh-inspector")).toBeHidden();
  } else {
    // Desktop: subject rail, stage and a persistent inspector side by side.
    await expect(page.locator(".bh-rail")).toBeVisible();
    await expect(page.locator(".bh-inspector")).toBeVisible();
    expect(stage.width).toBeGreaterThan(vp.width * 0.5);
    await expect(page.locator(".bh-modules a[aria-current=page]")).toHaveText(/Character/);
    await expect(page.locator(".bh-modules [aria-disabled=true]")).toHaveCount(5);
    // Keyboard: next test, grid on.
    await page.locator(".bh-viewport").focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator('#tests [data-test="bicep"]')).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("g");
    await expect(page.getByRole("button", { name: "Measurement grid (G)" })).toHaveAttribute("aria-pressed", "true");
  }
  await noHorizontalOverflow(page);
  expect(errors).toEqual([]);
});
