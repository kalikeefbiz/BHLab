// bh-asset: inspect, calibrate, audit, gate, next. Run `bh-asset help` for usage.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildAsset } from "./asset.ts";
import { inspect } from "./inspect.ts";
import { buildDerived, calibrationHeld, computeCalibration } from "./calibrate.ts";
import { runGate, type Report } from "./gate.ts";
import { nextSteps } from "./next.ts";
import { readSubject, subjectFromModel, type Subject } from "./subject.ts";
import { sha256 } from "./glb.ts";
import { validate } from "./schema.ts";
import { TOOLKIT_ID } from "./version.ts";

const USAGE = `${TOOLKIT_ID}
usage:
  bh-asset inspect   <model.glb | subject.json> [--height m] [--out file.json]
  bh-asset calibrate <model.glb | subject.json> --out <dir> [--height m]
  bh-asset audit     <model.glb | subject.json> --out <dir> [--height m]
  bh-asset gate      <model.glb | subject.json> --out <dir> [--height m]
  bh-asset next      <report.json>

  A bare .glb plays the clips named Idle, Walk and Run inside it (the specification's accepted names).
  A subject file (format bh-asset-subject) declares clip sources, target height, hidden nodes, a modular head.
  gate exits 0 only when every tier 1 check passes, and only then writes status.json (technically-validated).`;

function parse(argv: string[]) {
  const [cmd, input, ...rest] = argv;
  const opts: Record<string, string> = {};
  for (let i = 0; i < rest.length; i++) if (rest[i].startsWith("--")) opts[rest[i].slice(2)] = rest[++i];
  return { cmd, input, opts };
}
function loadSubject(input: string, height?: string): Subject {
  const s = input.endsWith(".json") ? readSubject(input) : subjectFromModel(input);
  if (input.endsWith(".json")) {
    const errs = validate("bh-asset-subject", JSON.parse(readFileSync(input, "utf8")));
    if (errs.length) throw new Error(`subject file invalid: ${errs.join("; ")}`);
  }
  if (height !== undefined) {
    const h = Number(height);
    if (!(h > 0)) throw new Error(`--height must be a positive number of metres, got "${height}"`);
    s.targetHeightM = h;
  }
  return s;
}

export async function main(argv: string[]): Promise<number> {
  const { cmd, input, opts } = parse(argv);
  if (!cmd || cmd === "help" || cmd === "--help") { console.log(USAGE); return cmd ? 0 : 2; }
  if (!input) { console.error(USAGE); return 2; }
  const now = new Date().toISOString();
  switch (cmd) {
    case "inspect": {
      const a = await buildAsset(loadSubject(input, opts.height));
      const out = JSON.stringify(inspect(a), null, 1);
      if (opts.out) writeFileSync(opts.out, out); else console.log(out);
      return 0;
    }
    case "calibrate": {
      if (!opts.out) { console.error("calibrate needs --out <dir>"); return 2; }
      const s = loadSubject(input, opts.height);
      const src = await buildAsset(s);
      const sidecar = computeCalibration(src, inspect(src), s.targetHeightM, now);
      mkdirSync(opts.out, { recursive: true });
      const derivedPath = join(opts.out, `${s.id}.calibrated.glb`);
      const derived = buildDerived(s.model, sidecar);
      writeFileSync(derivedPath, derived);
      sidecar.derived = { path: `${s.id}.calibrated.glb`, hash: sha256(derived) };
      writeFileSync(join(opts.out, "sidecar.json"), JSON.stringify(sidecar, null, 1));
      const held = calibrationHeld(inspect(await buildAsset(s, { modelPath: derivedPath })), sidecar);
      console.log(JSON.stringify({ sidecar: join(opts.out, "sidecar.json"), derived: derivedPath, stack: sidecar.stack, held }, null, 1));
      return 0;
    }
    case "audit":
    case "gate": {
      if (!opts.out) { console.error(`${cmd} needs --out <dir>`); return 2; }
      const run = await runGate(loadSubject(input, opts.height), resolve(opts.out), { now, writeStatus: cmd === "gate" });
      const t1 = run.report.summary.tier1, t2 = run.report.summary.tier2;
      for (const c of run.report.checks) console.log(`${c.pass === true ? "pass" : c.pass === false ? "FAIL" : "n/m "}  t${c.tier} ${c.code}${c.clip ? `(${c.clip})` : ""}  ${JSON.stringify(c.value)}`);
      console.log(`tier 1: ${t1.passed} passed, ${t1.failed} failed, ${t1.notMeasured} not measured; tier 2: ${t2.passed} passed, ${t2.failed} failed, ${t2.notMeasured} not measured`);
      console.log(`report: ${join(resolve(opts.out), "report.json")}${run.report.status ? `; status: ${join(resolve(opts.out), "status.json")}` : ""}`);
      if (cmd === "audit") return 0;
      console.log(run.passed ? "GATE PASSED" : "GATE FAILED: run `bh-asset next` on the report before debugging");
      return run.passed ? 0 : 1;
    }
    case "next": {
      const report = JSON.parse(readFileSync(input, "utf8")) as Report;
      const errs = validate("bh-asset-report", report);
      if (errs.length) { console.error(`not a valid bh-asset-report: ${errs.join("; ")}`); return 2; }
      const { lines, unknownCodes } = nextSteps(report);
      console.log(lines.join("\n"));
      return unknownCodes.length ? 1 : 0;
    }
    default:
      console.error(`unknown command "${cmd}"\n${USAGE}`);
      return 2;
  }
}
