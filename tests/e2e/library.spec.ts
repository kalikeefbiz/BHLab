import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { collectErrors, isPhone, noHorizontalOverflow } from "./helpers";

const showing = (page: Page) => page.evaluate(() => (window as any).__library.showing);
const loaded = (page: Page, who: string, playing: string) =>
  page.waitForFunction(([w, m]) => { const s = (window as any).__library?.showing; return s?.loaded === w && s.playing === m; }, [who, playing] as const, { timeout: 90_000 });

// Verdicts change, so ask the registry what a card should say.
const registry = JSON.parse(readFileSync(new URL("../../public/library/library.json", import.meta.url), "utf8"));
const verdict = (id: string) => ({ approved: "Approved", "in-review": "In review", "needs-changes": "Needs changes" })[registry.characters.find((c: { id: string }) => c.id === id).status as string]!;
const wearing = (page: Page) => page.evaluate(() => [...(window as any).__library.stage.closet.worn.keys()] as string[]);

test("@gl library: one animation moves from character to character, with each one's verdict", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("library/");
  await loaded(page, "mc", "idle");
  await expect(page.locator(".lib-card")).toContainText(verdict("mc"));
  if (isPhone(page)) for (const b of await page.locator(".lib-tabs button, .lib-list button").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await noHorizontalOverflow(page);

  await page.getByRole("tab", { name: "Animations" }).click();
  await page.locator('[data-id="check-phone"]').click();
  await loaded(page, "mc", "check-phone");
  // The right hand has come up to the phone: the clip is on the body, not only in the list.
  await page.waitForFunction(() => { const r = (window as any).__library.stage.motion.rig.b; return r["hand.R"].p.y > r.lumbar.p.y; }, null, { timeout: 60_000 });

  await page.getByRole("tab", { name: "Bodies" }).click();
  await page.locator('[data-id="female-average"]').click();
  await loaded(page, "female-average", "check-phone");
  await expect(page.locator(".lib-card")).toContainText("Approved");

  await page.locator('[data-id="male-short"]').click();
  await loaded(page, "male-short", "check-phone");

  // Mega stands on the heavy body; the animation comes along.
  await page.getByRole("tab", { name: "Characters" }).click();
  await page.locator('[data-id="mega"]').click();
  await loaded(page, "mega", "check-phone");
  await expect(page.locator(".lib-card")).toContainText(verdict("mega"));
  expect(await wearing(page)).toContain("mega-jacket");

  // Two quick taps: only the second person arrives, on their own build and in their gang's clothes.
  await page.locator('[data-id="dooda"]').click();
  await page.locator('[data-id="boogie"]').click();
  await loaded(page, "boogie", "check-phone");
  expect(await wearing(page)).toContain("varsity-jacket");
  expect(await page.evaluate(() => (window as any).__library.stage.world.children.length)).toBe(2); // the fence and one person
  await page.locator('[data-id="mega"]').click();
  await loaded(page, "mega", "check-phone");
  expect((await showing(page)).who).toBe("mega");
  expect(errors).toEqual([]);
});
