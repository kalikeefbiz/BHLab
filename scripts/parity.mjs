// Parity check: BH Lab's Character Lab measures exactly what Hood Hero's in-game Lab measured.
//
//   node scripts/parity.mjs <reference dir> <candidate dir> [id,id,...]
//
// Compares two baseline runs report by report: the rig, bone count, height, clip set, every skin-weight
// readout, and for every test its status, source and each readout's key, value and flag. Device frame
// timings are not compared (there are none in a baseline). Exits 1 on any difference.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

export function compareReports(ref, cand) {
  const diffs = [];
  const eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push(`${what}: expected ${JSON.stringify(a)}, got ${JSON.stringify(b)}`); };
  eq("rig", ref.character.rig, cand.character.rig);
  eq("bones", ref.character.bones, cand.character.bones);
  eq("heightM", ref.character.heightM, cand.character.heightM);
  eq("clips", [...ref.character.clips].sort(), [...cand.character.clips].sort());
  const rows = (rs) => rs.map((r) => `${r.key}|${r.label}|${r.value}|${r.flag}`);
  eq("weights", rows(ref.weights), rows(cand.weights));
  // Runtime: the character's static cost (frame timings excluded).
  const stat = (rs) => rows(rs.filter((r) => !["fps", "frameP95", "frameDevice", "frameStudio"].includes(r.key)));
  eq("runtime", stat(ref.runtime), stat(cand.runtime));
  for (const t of ref.tests) {
    const c = cand.tests.find((x) => x.id === t.id);
    if (!c) { diffs.push(`test ${t.id}: missing`); continue; }
    eq(`test ${t.id} status`, t.status, c.status);
    eq(`test ${t.id} source`, t.source, c.source);
    eq(`test ${t.id} readouts`, (t.id === "runtime" ? stat : rows)(t.readouts), (t.id === "runtime" ? stat : rows)(c.readouts));
  }
  if (ref.selfCheck && cand.selfCheck) {
    if (!(cand.selfCheck.min > 0.999 && cand.selfCheck.max < 1.001 && cand.selfCheck.probeWorst < 0.001)) diffs.push(`self-check out of tolerance: ${JSON.stringify(cand.selfCheck)}`);
  }
  return diffs;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [refDir, candDir, onlyArg] = process.argv.slice(2);
  const ids = onlyArg ? onlyArg.split(",") : JSON.parse(readFileSync(join(refDir, "index.json"), "utf8")).characters.map((c) => c.id);
  let failed = 0;
  for (const id of ids) {
    const cp = join(candDir, `${id}.json`);
    if (!existsSync(cp)) { console.log(`${id}: no candidate report`); failed++; continue; }
    const diffs = compareReports(JSON.parse(readFileSync(join(refDir, `${id}.json`), "utf8")), JSON.parse(readFileSync(cp, "utf8")));
    console.log(`${id}: ${diffs.length ? `${diffs.length} difference(s)` : "identical"}`);
    for (const d of diffs.slice(0, 6)) console.log(`  - ${d.slice(0, 300)}`);
    if (diffs.length) failed++;
  }
  console.log(failed ? `${failed} of ${ids.length} subjects differ` : `all ${ids.length} subjects identical`);
  process.exit(failed ? 1 : 0);
}
