import { expect, type Page } from "@playwright/test";

export function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  return errors;
}
export async function openLab(page: Page, query: string) {
  await page.goto(`character/?${query}`);
  await page.waitForFunction(() => (window as any).__lab?.ready() || document.querySelector('.bh-state[data-kind="error"]'), null, { timeout: 180_000 });
  await expect(page.locator('.bh-state[data-kind="error"]')).toHaveCount(0);
}
export const lab = <T = any>(page: Page, fn: string, ...args: unknown[]) =>
  page.evaluate(([f, a]) => (window as any).__lab[f as string](...(a as unknown[])), [fn, args] as const) as Promise<T>;
export async function noHorizontalOverflow(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
}
export const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1440) < 900;
