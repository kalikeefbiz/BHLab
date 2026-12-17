// JSON Schema validation for every toolkit format (format name + version 1).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { TOOLKIT_ROOT } from "./version.ts";

export const FORMATS = ["bh-asset-report", "bh-asset-sidecar", "bh-asset-ledger", "bh-asset-status", "bh-asset-package", "bh-asset-subject"] as const;
export type Format = (typeof FORMATS)[number];

const ajv = new Ajv2020({ allErrors: true, strict: false });
const validators = new Map(FORMATS.map((f) => [f, ajv.compile(JSON.parse(readFileSync(join(TOOLKIT_ROOT, "schemas", `${f}.schema.json`), "utf8")))]));

export function validate(format: Format, data: unknown): string[] {
  const v = validators.get(format)!;
  if (v(data)) return [];
  return (v.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message}`);
}
