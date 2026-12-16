// Runs the gate on every subject of a BH Lab subject manifest (format bh-lab-subject-manifest v1) and writes
// one report folder per subject plus an index. The manifest is read as data; nothing from BH Lab's code is used.
//
//   node scripts/corpus.ts <manifest.json> <out-dir> [--cache <dir>] [--only id,id]
//
// Files are taken from --cache (same relative paths as the manifest's assetBase) or fetched from assetBase into it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { runGate } from "../src/gate.ts";
import type { Subject } from "../src/subject.ts";
import { CLEAN_FIXTURE, DEFECTS } from "../src/synthetic.ts";
import { TOOLKIT_ROOT, TOOLKIT_VERSION } from "../src/version.ts";

interface ManifestSubject { id: string; label: string; model: string; clips: Record<string, string>; heightM: number; hiddenNodes?: string[]; head?: string; headMeshName?: string;
  embeddedWardrobe?: string; skin?: string; mannequin?: string; retarget?: string; yawOffset?: number; clipLibraries?: string[] }
const args = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
const cacheDir = resolve(flag("--cache") ?? join(TOOLKIT_ROOT, ".cache/corpus"));
const only = flag("--only")?.split(",");
const [manifestPath, outArg] = args;
if (!manifestPath || !outArg) { console.error("usage: node scripts/corpus.ts <manifest.json> <out-dir> [--cache dir] [--only ids]"); process.exit(2); }
const out = resolve(outArg);
const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { assetBase: string; project: { id: string; name: string }; source?: Record<string, string>; subjects: ManifestSubject[] };
const cases = JSON.parse(readFileSync(join(TOOLKIT_ROOT, "corpus/regression-cases.json"), "utf8")).cases as { subject: string; knownFaults: string[]; expectCodes: string[]; notMeasurableInM2: string[] }[];

const fetchFailures: string[] = [];
async function local(rel: string): Promise<string | null> {
  const p = join(cacheDir, rel);
  if (existsSync(p)) return p;
  try {
    const res = await fetch(manifest.assetBase + rel);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, Buffer.from(await res.arrayBuffer()));
    return p;
  } catch (e) { fetchFailures.push(`${rel}: ${(e as Error).message}`); return null; }
}

const index: Record<string, unknown>[] = [];
for (const s of manifest.subjects) {
  if (only && !only.includes(s.id)) continue;
  const model = await local(s.model);
  const kc = cases.find((c) => c.subject === s.id);
  const entry: Record<string, unknown> = { id: s.id, label: s.label, knownFaults: kc?.knownFaults ?? [], expectCodes: kc?.expectCodes ?? [], notMeasurableInM2: kc?.notMeasurableInM2 ?? [] };
  if (!model) { index.push({ ...entry, error: `model ${s.model} could not be fetched` }); continue; }
  const clips: Subject["clips"] = {};
  const missingFiles: string[] = [];
  for (const [role, ref] of Object.entries(s.clips)) {
    const [file, name] = ref.split("#");
    const p = await local(file);
    if (!p) { missingFiles.push(file); continue; }
    clips[role] = { file: p, ...(name ? { name } : {}) };
  }
  const head = s.head ? await local(s.head) : null;
  const notApplied = [s.skin && "skin texture (KTX2 base colour swap)", s.mannequin && "mannequin colour", s.retarget && `clip retargeting from skeleton profile "${s.retarget}" (clips are bound by joint name)`,
    s.yawOffset && "yawOffset (calibration measures facing itself)"].filter(Boolean);
  const subject: Subject = {
    id: s.id, label: s.label, model, clips, targetHeightM: s.heightM, hiddenNodes: s.hiddenNodes, wardrobeKey: s.embeddedWardrobe,
    ...(head ? { head: { file: head, meshName: s.headMeshName } } : {}),
    knownFaults: kc?.knownFaults,
    provenance: { manifest: `${manifest.project.id} (${manifest.source?.repository ?? "?"}@${manifest.source?.commit ?? "?"})`, model: manifest.assetBase + s.model,
      clips: s.clips, ...(notApplied.length ? { notAppliedInM2: notApplied } : {}), ...(missingFiles.length ? { filesNotFetched: missingFiles } : {}),
      testInputOnly: "Test input only, never a reference, benchmark or baseline." },
  };
  const t0 = Date.now();
  try {
    // Corpus subjects are test inputs only: no status is written for them, whatever the gate says.
    const run = await runGate(subject, join(out, s.id), { derivedDir: join(cacheDir, "..", "derived"), writeStatus: false });
    const failed = run.report.checks.filter((c) => c.pass === false).map((c) => c.code);
    const nm = run.report.checks.filter((c) => c.pass === null).map((c) => c.code);
    index.push({ ...entry, report: `${s.id}/report.json`, gatePassed: run.passed, class: run.report.classification.class, family: run.report.classification.family,
      summary: run.report.summary, failedCodes: [...new Set(failed)], notMeasuredCodes: [...new Set(nm)],
      expectedDetected: (kc?.expectCodes ?? []).filter((c) => failed.includes(c)), expectedMissed: (kc?.expectCodes ?? []).filter((c) => !failed.includes(c)),
      seconds: Math.round((Date.now() - t0) / 100) / 10 });
    console.log(`${s.id}: ${run.passed ? "PASS" : "FAIL"} ${[...new Set(failed)].join(" ")} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  } catch (e) {
    index.push({ ...entry, error: (e as Error).message });
    console.log(`${s.id}: ERROR ${(e as Error).message}`);
  }
}
// The seeded ledger fixtures, gated the same way, so the page shows each known defect tripping its code.
const fixtures: Record<string, unknown>[] = [];
for (const { defect, file, mustTrip } of [{ defect: "none", file: CLEAN_FIXTURE, mustTrip: [] as string[] }, ...DEFECTS]) {
  const id = `fixture-${defect === "none" ? "clean" : defect}`;
  const run = await runGate({ id, label: defect === "none" ? "Synthetic box figure, no defect" : `Synthetic box figure: ${defect}`, model: join(TOOLKIT_ROOT, file), targetHeightM: 1.8,
    provenance: { fixture: `toolkit/${file}`, generator: "toolkit/src/synthetic.ts", testInputOnly: "Procedural test input, not a reference body." } },
    join(out, "fixtures", id), { derivedDir: join(cacheDir, "..", "derived"), writeStatus: false });
  const failed = [...new Set(run.report.checks.filter((c) => c.pass === false).map((c) => c.code))];
  fixtures.push({ id, file: `toolkit/${file}`, mustTrip, failedCodes: failed, tripped: mustTrip.every((c) => failed.includes(c)), gatePassed: run.passed, report: `fixtures/${id}/report.json` });
  console.log(`${id}: ${failed.join(" ") || "no failures"}`);
}
mkdirSync(out, { recursive: true });
// The page reads the ledger and battery beside the reports.
writeFileSync(join(out, "ledger.json"), readFileSync(join(TOOLKIT_ROOT, "ledger/ledger.json")));
writeFileSync(join(out, "battery.json"), readFileSync(join(TOOLKIT_ROOT, "batteries/bh-humanoid-v1-m2.json")));
writeFileSync(join(out, "index.json"), JSON.stringify({ format: "bh-asset-corpus-index", version: 1, toolkitVersion: TOOLKIT_VERSION, createdAt: new Date().toISOString(),
  manifest: { project: manifest.project, source: manifest.source, assetBase: manifest.assetBase }, rule: "Every subject is a test input only, never a reference, benchmark or baseline. A subject passing a check proves nothing about quality.",
  statusWritten: false, fetchFailures, subjects: index, fixtures }, null, 1));
if (fetchFailures.length) console.log(`could not fetch:\n  ${fetchFailures.join("\n  ")}`);
