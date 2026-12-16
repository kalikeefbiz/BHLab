// Writes the synthetic fixtures the ledger names: one per known defect, plus the defect-free box figure.
//   node scripts/make-fixtures.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { CLEAN_FIXTURE, DEFECTS, syntheticFigure } from "../src/synthetic.ts";
import { TOOLKIT_ROOT } from "../src/version.ts";

for (const { defect, file } of [{ defect: "none" as const, file: CLEAN_FIXTURE }, ...DEFECTS]) {
  const p = join(TOOLKIT_ROOT, file);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, syntheticFigure(defect));
  console.log(file);
}
