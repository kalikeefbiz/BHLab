import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FORMATS, validate, type Format } from "../src/schema.ts";
import { TOOLKIT_ROOT } from "../src/version.ts";

const dir = join(TOOLKIT_ROOT, "fixtures/schemas");
const files = readdirSync(dir);
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), "utf8"));

test("every schema has a format name and version 1", () => {
  for (const f of FORMATS) {
    const s = JSON.parse(readFileSync(join(TOOLKIT_ROOT, "schemas", `${f}.schema.json`), "utf8"));
    if (f === "bh-asset-subject") { assert.equal(s.properties.format.const, f); assert.equal(s.properties.version.const, 1); continue; }
    assert.equal(s.properties.format.const, f, `${f} format const`);
    assert.equal(s.properties.version.const, 1, `${f} version const`);
  }
});

for (const f of files) {
  const [kind, verdict] = f.split(".");
  test(`fixture ${f} is ${verdict}`, () => {
    const errs = validate(`bh-asset-${kind}` as Format, read(f));
    if (verdict === "valid") assert.deepEqual(errs, []);
    else assert.ok(errs.length > 0, "expected schema errors");
  });
}

test("every format has a valid fixture; the ledger validates", () => {
  for (const f of FORMATS) {
    if (f === "bh-asset-ledger") continue;
    assert.ok(files.includes(`${f.replace("bh-asset-", "")}.valid.json`), `${f} has a valid fixture`);
  }
  assert.deepEqual(validate("bh-asset-ledger", JSON.parse(readFileSync(join(TOOLKIT_ROOT, "ledger/ledger.json"), "utf8"))), []);
});

test("the status schema has exactly the four statuses", () => {
  const s = JSON.parse(readFileSync(join(TOOLKIT_ROOT, "schemas/bh-asset-status.schema.json"), "utf8"));
  assert.deepEqual(s.properties.status.enum, ["technically-validated", "approved-experimentation", "approved-production", "rejected-superseded"]);
});
