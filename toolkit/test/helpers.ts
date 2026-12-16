import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
export const tmp = (name: string) => mkdtempSync(join(tmpdir(), `bh-asset-${name}-`));
