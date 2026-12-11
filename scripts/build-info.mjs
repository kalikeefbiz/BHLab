// Writes dist/build-info.json: the commit a deployed build came from (reports record it).
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
let commit = process.env.GITHUB_SHA || "dev";
try { commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { /* not a checkout */ }
writeFileSync("dist/build-info.json", JSON.stringify({ app: "BH Lab", commit, builtAt: new Date().toISOString() }) + "\n");
console.log(`build-info: ${commit}`);
