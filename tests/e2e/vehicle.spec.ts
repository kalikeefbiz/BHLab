import { test, expect } from "@playwright/test";
import { collectErrors, isPhone, noHorizontalOverflow } from "./helpers";

test("@gl vehicle: the cruiser loads at full quality, and its lights and roof bar work", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("vehicle/?v=police-cruiser");
  await expect(page.locator(".lib-card").first()).toContainText("61,794 triangles", { timeout: 60_000 });
  await noHorizontalOverflow(page);
  if (isPhone(page)) for (const b of await page.locator(".veh-row button").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.getByRole("button", { name: "Night" }).click();
  await page.getByRole("button", { name: "Roof light bar" }).click();
  expect(await page.evaluate(() => (window as any).__vehicle.roof.parent?.name)).toContain("RoofSocket");
  await page.getByRole("button", { name: "Flash lights" }).click();
  await page.waitForFunction(() => Object.values((window as any).__vehicle.lamps).some((s: any) => [...s].some((m: any) => m.emissiveIntensity > 0)));
  for (const v of ["Side", "Rear", "Badge", "Front"]) await page.getByRole("button", { name: v, exact: true }).click();
  expect(errors).toEqual([]);
});
