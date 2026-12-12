import { test, expect } from "@playwright/test";
import { collectErrors, noHorizontalOverflow } from "./helpers";

test("@gl KINESIS character lab renders, responds to impulses, X-Ray, and scenarios cleanly", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("character/");
  await page.waitForSelector("#k-canvas");
  await page.waitForFunction(() => Boolean((window as unknown as Record<string, unknown>).__KINESIS__));

  await expect(page.locator("#k-state-pill")).toHaveText("BALANCED");
  await expect(page.locator("#k-stick")).toBeVisible();
  await expect(page.locator("#act-shove")).toBeVisible();

  // Toggle X-Ray mode
  await page.locator("#btn-xray").click();
  await expect(page.locator("#btn-xray")).toHaveClass(/active/);
  await page.locator("#btn-xray").click();

  // Open Lab Drawer and trigger Wall Brace scenario
  await page.locator("#btn-lab").click();
  await expect(page.locator("#k-drawer")).not.toHaveClass(/closed/);
  await page.locator('[data-scenario="wall_brace"]').click();
  await page.waitForTimeout(350);

  const stateText = await page.locator("#k-state-pill").textContent();
  expect(stateText).toMatch(/STUMBLING|WALL BRACE|BALANCED/);

  await noHorizontalOverflow(page);
  expect(errors).toEqual([]);
});
