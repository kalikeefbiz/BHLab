import { test, expect, type Page } from "@playwright/test";
import { collectErrors, noHorizontalOverflow } from "./helpers";

const ready = (page: Page) => expect(page.locator("#status")).toHaveCount(0, { timeout: 60_000 });
const worn = (page: Page) => page.evaluate(() => [...(window as any).wardrobe.closet.worn.keys()] as string[]);
const card = (page: Page, name: string) => page.locator("#rail button", { hasText: name });

test("@gl wardrobe: he changes clothes, the rules are explained, and the fit is still there next time", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("./closet/");
  await ready(page);
  await noHorizontalOverflow(page);
  expect(await worn(page)).toEqual(expect.arrayContaining(["mc-tee", "mc-hoodie", "mc-jeans", "mega-shoes"]));

  // A thick top takes the jacket off, and says so.
  await card(page, "Heavy pullover").click();
  await expect(page.locator("#note")).toContainText("jacket");
  await expect.poll(() => worn(page), { timeout: 30_000 }).toContain("canon-hoodie");
  expect(await worn(page)).not.toContain("mc-hoodie");

  await page.locator("#places button", { hasText: "Pants" }).click();
  await card(page, "Baggy cargos").click();
  await page.getByRole("button", { name: "Olive" }).click();
  await expect.poll(() => worn(page), { timeout: 30_000 }).toContain("joker-cargos");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("hood-hero-wardrobe-v1") ?? "")).toContain("joker-cargos:olive");

  await page.reload();
  await ready(page);
  expect(await worn(page)).toEqual(expect.arrayContaining(["canon-hoodie", "joker-cargos"]));
  expect(errors).toEqual([]);
});

test("@gl wardrobe: clothes that don't load leave him as he was, and trying everything on doesn't fill the phone", async ({ page }, info) => {
  test.skip(info.project.name !== "iphone-chromium", "the same code on both: checked once, as a phone");
  test.setTimeout(300_000);      // it puts on every piece on the rack twice, so it takes longer as the rack grows
  await page.goto("./closet/");
  await ready(page);
  await page.route(/canon-hoodie.*\.glb/, (r) => r.abort());
  await card(page, "Heavy pullover").click();
  await expect(page.locator("#note")).toContainText("didn’t load");
  expect(await worn(page)).toEqual(expect.arrayContaining(["mc-tee", "mc-hoodie"]));
  await page.unroute(/canon-hoodie.*\.glb/);
  await card(page, "Heavy pullover").click();
  await expect.poll(() => worn(page), { timeout: 30_000 }).toContain("canon-hoodie");

  const textures = await page.evaluate(async () => {
    const w = (window as any).wardrobe, plain = { top: "mc-tee", outer: null, legs: "mc-jeans", feet: "mega-shoes", head: null, neck: null, wrist: null, waist: null };
    w.hold(true);
    const counts: number[] = [];
    for (let round = 0; round < 2; round++) {
      for (const id of Object.keys(w.RACK)) { await w.wear({ ...plain, [w.ITEMS[id].slot]: id }); w.draw(); }
      counts.push(w.renderer.info.memory.textures);
    }
    return counts;
  });
  expect(textures[1] - textures[0]).toBeLessThanOrEqual(1);
  expect(textures[1]).toBeLessThan(32);
});
