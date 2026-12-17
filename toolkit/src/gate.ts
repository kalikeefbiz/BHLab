// bh-asset gate: inspect, calibrate, re-inspect the derived copy, audit it, write report.json and, only when
// every tier 1 check passes, a "technically-validated" status. Agents never write any other status.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { buildAsset } from "./asset.ts";
import { inspect, type Inspection } from "./inspect.ts";
import { buildDerived, calibrationHeld, computeCalibration, type HoldResult, type Sidecar } from "./calibrate.ts";
import { audit } from "./audit.ts";
import { loadBattery, type CheckResult } from "./battery.ts";
import { sha256 } from "./glb.ts";
import { TOOLKIT_VERSION } from "./version.ts";
import type { Subject } from "./subject.ts";

export const STATUSES = ["technically-validated", "approved-experimentation", "approved-production", "rejected-superseded"] as const;
export type StatusValue = (typeof STATUSES)[number];
export interface Status { format: "bh-asset-status"; version: 1; status: StatusValue; assetHash: string; toolkitVersion: string; setBy: string; date: string; note: string }

/** The only status the toolkit can write. */
export function technicalStatus(assetHash: string, date: string, note: string): Status {
  return { format: "bh-asset-status", version: 1, status: "technically-validated", assetHash, toolkitVersion: TOOLKIT_VERSION, setBy: "bh-asset gate", date, note };
}
/** A status holds only for the exact file it names; a technical status also only for the toolkit version that set it. */
export function statusHolds(s: Status, assetHash: string, toolkitVersion = TOOLKIT_VERSION): { holds: boolean; reason?: string } {
  if (s.assetHash !== assetHash) return { holds: false, reason: `asset hash ${assetHash} differs from the status's ${s.assetHash}: void` };
  if (s.status === "technically-validated" && s.toolkitVersion !== toolkitVersion) return { holds: false, reason: `set by toolkit ${s.toolkitVersion}, now ${toolkitVersion}: re-run the gate` };
  return { holds: true };
}

export interface Summary { passed: number; failed: number; notMeasured: number }
export interface Report {
  format: "bh-asset-report"; version: 1;
  subject: { id: string; label?: string; knownFaults?: string[]; provenance?: Record<string, unknown> };
  assetHash: string; derivedHash: string | null; toolkitVersion: string; profiles: string[]; createdAt: string;
  classification: { class: string; family: string | null; familyLabel: string | null; missingRequired: string[]; tiers: Record<string, string>; unmappedJoints: string[] };
  inspect: { source: InspectSummary; derived: InspectSummary | null };
  calibration: { sidecar: string; stack: Sidecar["stack"]; held: HoldResult | null };
  checks: CheckResult[];
  summary: { tier1: Summary; tier2: Summary; gatePassed: boolean };
  status: string | null;
}
type InspectSummary = Omit<Inspection, "roleMapping" | "textures"> & { roles: Record<string, string> };

const summarise = (i: Inspection): InspectSummary => {
  const { roleMapping, textures: _t, ...rest } = i;
  void _t;
  return { ...rest, roles: roleMapping.names };
};
const tally = (cs: CheckResult[]): Summary => ({ passed: cs.filter((c) => c.pass === true).length, failed: cs.filter((c) => c.pass === false).length, notMeasured: cs.filter((c) => c.pass === null).length });

export interface GateRun { report: Report; sidecar: Sidecar; passed: boolean }

export async function runGate(subject: Subject, outDir: string, opts: { now?: string; writeStatus?: boolean; derivedDir?: string } = {}): Promise<GateRun> {
  const now = opts.now ?? new Date().toISOString();
  mkdirSync(join(outDir, "evidence"), { recursive: true });
  const battery = loadBattery();
  const src = await buildAsset(subject);
  const srcIns = inspect(src);
  const sidecar = computeCalibration(src, srcIns, subject.targetHeightM, now);
  const derivedDir = opts.derivedDir ?? outDir;
  mkdirSync(derivedDir, { recursive: true });
  const derivedPath = join(derivedDir, `${subject.id}.calibrated.glb`);
  const derived = buildDerived(subject.model, sidecar);
  writeFileSync(derivedPath, derived);
  sidecar.derived = { path: relative(outDir, derivedPath), hash: sha256(derived) };
  writeFileSync(join(outDir, "sidecar.json"), JSON.stringify(sidecar, null, 1));

  const cal = await buildAsset(subject, { modelPath: derivedPath });
  const calIns = inspect(cal);
  const held = calibrationHeld(calIns, sidecar);
  const results = audit(cal, calIns, battery, { hold: held, sidecar });
  for (const [key, ev] of results.evidence) writeFileSync(join(outDir, "evidence", `${key}.json`), JSON.stringify(ev));

  const t1 = results.checks.filter((c) => c.tier === 1), t2 = results.checks.filter((c) => c.tier === 2);
  const passed = t1.every((c) => c.pass === true);
  const report: Report = {
    format: "bh-asset-report", version: 1,
    subject: { id: subject.id, ...(subject.label ? { label: subject.label } : {}), ...(subject.knownFaults ? { knownFaults: subject.knownFaults } : {}), ...(subject.provenance ? { provenance: subject.provenance } : {}) },
    assetHash: src.file.hash, derivedHash: sidecar.derived.hash, toolkitVersion: TOOLKIT_VERSION, profiles: [src.spec.id, battery.id], createdAt: now,
    classification: { class: src.mapping.class, family: src.mapping.family, familyLabel: src.mapping.familyLabel, missingRequired: src.mapping.missingRequired,
      tiers: Object.fromEntries(Object.entries(src.mapping.tiers).map(([k, t]) => [k, t.status])), unmappedJoints: src.mapping.unmappedJoints },
    inspect: { source: summarise(srcIns), derived: summarise(calIns) },
    calibration: { sidecar: "sidecar.json", stack: sidecar.stack, held },
    checks: results.checks,
    summary: { tier1: tally(t1), tier2: tally(t2), gatePassed: passed },
    status: null,
  };
  if (passed && opts.writeStatus !== false) {
    writeFileSync(join(outDir, "status.json"), JSON.stringify(technicalStatus(src.file.hash, now, `every tier 1 check of ${battery.id} passed`), null, 1));
    report.status = "status.json";
  }
  writeFileSync(join(outDir, "report.json"), JSON.stringify(report, null, 1));
  return { report, sidecar, passed };
}
