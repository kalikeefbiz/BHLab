// Runs Character Lab subjects through the full suite in a headless browser and writes each one's report (the
// same JSON "Export report" produces, with no verdicts) to <outDir>/<id>.json, plus index.json.
//
//   npm run build && npx vite preview --port 4310 &
//   node scripts/character-baseline.mjs [baseUrl] [project] [outDir] [id,id,...]
//
// Frame rate is not recorded: a container's software renderer says nothing about an iPhone.
// PW_CHROMIUM may name a Chromium binary if the installed Playwright has no browser of its own.
import { chromium, devices } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const base = process.argv[2] ?? "http://127.0.0.1:4310/";
const project = process.argv[3] ?? "hood-hero";
const out = process.argv[4] ?? `baseline/${project}`;
const only = process.argv[5]?.split(",");
mkdirSync(out, { recursive: true });

export async function launch() {
  return chromium.launch({
    executablePath: process.env.PW_CHROMIUM || undefined,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
}

const browser = await launch();
const page = await browser.newPage({ ...devices["iPhone 13"], deviceScaleFactor: 1 });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const open = async (q) => {
  await page.goto(`${base}character/?${q}`);
  await page.waitForFunction(() => window.__lab?.ready() || document.querySelector('.bh-state[data-kind="error"]'), null, { timeout: 180_000 });
  const failed = await page.evaluate(() => document.querySelector('.bh-state[data-kind="error"]')?.textContent);
  if (failed) throw new Error(failed);
};
await open(`p=${project}`);
const all = await page.evaluate(() => window.__lab.characters());
const index = [];
for (const c of all.filter((x) => !only || only.includes(x.id))) {
  const t0 = Date.now();
  errors.length = 0;
  await open(`p=${project}&c=${c.id}&t=squat`);
  const check = await page.evaluate(() => window.__lab.selfCheck());
  const info = await page.evaluate(() => window.__lab.info());
  const report = await page.evaluate(() => window.__lab.report());
  report.device = { userAgent: "baseline run (headless Chromium, software GL): no frame-rate figures", pixelRatio: 1, screen: "390x844", gpu: "software" };
  report.selfCheck = check;
  report.nativeHeightM = info.nativeHeight;
  writeFileSync(join(out, `${c.id}.json`), JSON.stringify(report, null, 2) + "\n");
  index.push({ id: c.id, label: c.label, group: c.group, rig: report.character.rig, selfCheck: check, errors: [...errors], seconds: Math.round((Date.now() - t0) / 1000) });
  console.log(`${c.id}: rig ${report.character.rig}, self-check ${check.min.toFixed(4)}–${check.max.toFixed(4)}, ${errors.length} errors, ${index.at(-1).seconds} s`);
}
if (!only) writeFileSync(join(out, "index.json"), JSON.stringify({ generatedAt: new Date().toISOString(), project, characters: index }, null, 2) + "\n");
await browser.close();
