import { test, expect } from "@playwright/test";
import { collectErrors, noHorizontalOverflow } from "./helpers";

test("studio home: six laboratories, three active, the project index and the standard", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("./");
  await expect(page.locator("h1")).toHaveText("BH Lab");
  await expect(page.locator(".bh-mode")).toHaveText("Studio");
  await expect(page.locator(".home-lab")).toHaveCount(6);
  await expect(page.locator("a.home-lab.active")).toHaveCount(3);
  await expect(page.locator("a.home-lab.active").first()).toHaveAttribute("href", /character\/$/);
  await expect(page.locator("a.home-lab.active").nth(1)).toHaveAttribute("href", /vehicle\/$/);
  await expect(page.locator("a.home-lab.active").nth(2)).toHaveAttribute("href", /experimental\/$/);
  await expect(page.locator(".home-project").first()).toContainText("Hood Hero");
  await expect(page.locator(".home-project").first()).toContainText("24 subjects");
  await expect(page.locator(".home-standard li")).toHaveCount(9);
  await noHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test("showcase: a separate mode that shows only validated work, with no studio tools", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("showcase/");
  await expect(page.locator(".bh-mode")).toHaveText("Showcase");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "showcase");
  await expect(page.locator(".show-empty")).toContainText("No technology has completed validation");
  await expect(page.locator(".bh-modules, .bh-dock, .bh-inspector")).toHaveCount(0);
  expect(await page.evaluate(() => "__lab" in window)).toBe(false);
  await noHorizontalOverflow(page);
  expect(errors).toEqual([]);
});
