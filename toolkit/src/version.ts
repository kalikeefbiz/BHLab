// Toolkit identity: every output records this version.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const TOOLKIT_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const TOOLKIT_VERSION: string = JSON.parse(readFileSync(join(TOOLKIT_ROOT, "package.json"), "utf8")).version;
export const TOOLKIT_ID = `bh-asset-toolkit@${TOOLKIT_VERSION}`;
