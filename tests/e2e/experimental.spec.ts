import { test, expect } from "@playwright/test";
import { collectErrors, noHorizontalOverflow } from "./helpers";

test("@gl experimental lab: loads modular Heartwell complex, verifies live water-blade splash gating and zero console errors", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("experimental/?paused&q=0");
  await expect(page.locator("body")).toHaveAttribute("data-ready", "all", {timeout:60000});
  await page.getByRole("link", {name:/V3 Prototype/}).click();
  await expect(page).toHaveURL(/experimental\/v3\//);
  await expect(page.locator(".bh-mode")).toHaveText("Studio");
  await expect(page.locator(".bh-state")).toBeHidden({ timeout: 25_000 });
  await expect(page.locator(".bh-hud-title")).toContainText("Heartwell Complex");

  // Telemetry reports all 11 modular parts loaded and active blade-water splash at normal 76% ravine water
  const tNorm = await page.evaluate(() => (window as unknown as { __lab: { telemetry: { partsLoaded: number; splashActive: boolean; submersionM: number } } }).__lab.telemetry);
  expect(tNorm.partsLoaded).toBe(11);
  expect(tNorm.submersionM).toBeGreaterThan(0.5);
  expect(tNorm.splashActive).toBe(true);

  // Draining ravine to 0% must dry out the turbine blades and suppress water splash emission
  await page.evaluate(() => (window as unknown as { __lab: { applyPreset: (w: number, s: number, e: number, p: number) => void } }).__lab.applyPreset(0, 0.85, 0.25, 0.25));
  await page.waitForTimeout(350);
  const tDry = await page.evaluate(() => (window as unknown as { __lab: { telemetry: { splashActive: boolean; submersionM: number } } }).__lab.telemetry);
  expect(tDry.submersionM).toBe(0);
  expect(tDry.splashActive).toBe(false);

  await noHorizontalOverflow(page);
  expect(errors).toEqual([]);
});
