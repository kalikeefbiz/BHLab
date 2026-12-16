// bh-asset next: for each failed or unmeasured check of a report, the ledger's known fix. Read before debugging.
import { loadLedger } from "./battery.ts";
import type { Report } from "./gate.ts";

export function nextSteps(report: Report): { lines: string[]; unknownCodes: string[] } {
  const ledger = new Map(loadLedger().entries.map((e) => [e.code, e]));
  const lines: string[] = [];
  const unknownCodes: string[] = [];
  const failed = report.checks.filter((c) => c.pass !== true).sort((a, b) => a.tier - b.tier);
  lines.push(`${report.subject.id}: gate ${report.summary.gatePassed ? "PASSED" : "FAILED"} (asset ${report.assetHash.slice(0, 19)}…, toolkit ${report.toolkitVersion})`);
  if (!failed.length) { lines.push("Nothing to do: every check passed."); return { lines, unknownCodes }; }
  for (const c of failed) {
    const e = ledger.get(c.code);
    const head = `[tier ${c.tier}] ${c.code}${c.clip ? ` (${c.clip})` : ""}: ${c.pass === null ? "NOT MEASURED" : "FAIL"} value ${JSON.stringify(c.value)} vs limit ${JSON.stringify(c.limit)}`;
    lines.push(head);
    if (c.region?.length) lines.push(`    where: ${c.region.join("; ")}`);
    if (c.note) lines.push(`    note: ${c.note}`);
    if (!e) { unknownCodes.push(c.code); lines.push("    ledger: NO ENTRY. Add this code to toolkit/ledger/ledger.json in the same change."); continue; }
    lines.push(`    known fix: ${e.knownFix}`);
    lines.push(`    observed cause: ${e.observedCause} [ledger status: ${e.status}${e.appliedBy ? `, applied by ${e.appliedBy}` : ""}]`);
  }
  return { lines, unknownCodes };
}
