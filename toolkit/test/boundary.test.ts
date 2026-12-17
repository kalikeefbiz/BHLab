// Hard rule 1: the toolkit is standalone. Nothing in it may import BH Lab's runtime (src/), the showcase, or
// any file outside toolkit/. Bare imports must be Node built-ins or the toolkit's own dependencies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { builtinModules } from "node:module";
import { TOOLKIT_ROOT } from "../src/version.ts";

const pkg = JSON.parse(readFileSync(join(TOOLKIT_ROOT, "package.json"), "utf8"));
const allowedBare = new Set([...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})]);

export function importViolations(file: string, code: string, root = TOOLKIT_ROOT): string[] {
  const out: string[] = [];
  const specs = [...code.matchAll(/(?:import|export)\s[^'"]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s+["']([^"']+)["']|require\(\s*["']([^"']+)["']\s*\)/g)]
    .map((m) => m[1] ?? m[2] ?? m[3] ?? m[4]);
  for (const s of specs) {
    if (s.startsWith(".") || s.startsWith("/")) {
      const target = resolve(dirname(file), s);
      const rel = relative(root, target);
      if (rel.startsWith("..") || rel.split(sep)[0] === "node_modules") out.push(`${relative(root, file)} imports ${s} (outside toolkit/)`);
    } else if (s.startsWith("node:") || builtinModules.includes(s)) continue;
    else {
      const name = s.startsWith("@") ? s.split("/").slice(0, 2).join("/") : s.split("/")[0];
      if (!allowedBare.has(name)) out.push(`${relative(root, file)} imports package ${s}, not a toolkit dependency`);
    }
    if (/(^|\/)(src\/labs|showcase|src\/platform|src\/engine|src\/providers)(\/|$)/.test(s) && !s.startsWith("./")) out.push(`${relative(root, file)} imports BH Lab code: ${s}`);
  }
  return out;
}

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    if (n === "node_modules" || n === ".cache" || n.startsWith(".")) return [];
    const p = join(dir, n);
    return statSync(p).isDirectory() ? sources(p) : /\.(ts|mts|mjs|js|cjs)$/.test(n) ? [p] : [];
  });
}

test("no toolkit source imports anything outside toolkit/ (BH Lab src/, showcase/ or elsewhere)", () => {
  const files = sources(TOOLKIT_ROOT);
  assert.ok(files.length > 10, "found the toolkit sources");
  const v = files.flatMap((f) => importViolations(f, readFileSync(f, "utf8")));
  assert.deepEqual(v, []);
});

test("the boundary check catches a planted violation", () => {
  // Built at run time so this file's own text holds no import of BH Lab code.
  const I = ["im", "port"].join("");
  const f = join(TOOLKIT_ROOT, "src", "planted.ts");
  assert.ok(importViolations(f, `${I} { LabRig } from "../../src/labs/character/rig";`).length >= 1);
  assert.ok(importViolations(f, `${I} x from "../../showcase/main.ts";`).length >= 1);
  assert.ok(importViolations(f, `const m = await ${I}("../../src/platform/modules.ts");`).length >= 1);
  assert.ok(importViolations(f, `${I} vite from "vite";`).length >= 1);
  assert.equal(importViolations(f, `${I} * as THREE from "three"; ${I} { x } from "./glb.ts";`).length, 0);
});

test("the toolkit has its own package and lockfile", () => {
  assert.equal(pkg.name, "bh-asset-toolkit");
  assert.ok(statSync(join(TOOLKIT_ROOT, "package-lock.json")).isFile());
  assert.equal(pkg.dependencies.three, "0.170.0", "three.js pinned to BH Lab's version");
});
