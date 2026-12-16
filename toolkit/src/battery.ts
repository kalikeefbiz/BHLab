// Batteries and the ledger are data. This module loads them and shapes check results.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TOOLKIT_ROOT } from "./version.ts";
import type { LimitSource } from "./profile.ts";

export interface BatteryCheck { code: string; tier: 1 | 2; title: string; unit: string; limit: Record<string, unknown>; limitSource: LimitSource }
export interface Battery { id: string; profile: string; checks: BatteryCheck[] }
export interface LedgerEntry { code: string; detection: string; observedCause: string; knownFix: string; appliedBy: string | null; status: "open" | "claimed" | "fixed"; fixture?: string }
export interface Ledger { format: "bh-asset-ledger"; version: 1; entries: LedgerEntry[] }

export const loadBattery = (id = "bh-humanoid-v1-m2"): Battery => JSON.parse(readFileSync(join(TOOLKIT_ROOT, "batteries", `${id}.json`), "utf8"));
export const loadLedger = (): Ledger => JSON.parse(readFileSync(join(TOOLKIT_ROOT, "ledger/ledger.json"), "utf8"));

export interface CheckResult {
  code: string;
  tier: 1 | 2;
  title: string;
  clip?: string;
  value: number | string | null;
  unit: string;
  limit: Record<string, unknown>;
  limitSource: LimitSource;
  /** true / false; null when the check could not be measured (a tier 1 null blocks the gate). */
  pass: boolean | null;
  region?: string[];
  vertexSet?: { mesh: string; count: number; evidenceKey: string };
  evidence?: string;
  note?: string;
}

export class Results {
  readonly checks: CheckResult[] = [];
  readonly evidence = new Map<string, unknown>();
  readonly battery: Battery;
  private byCode: Map<string, BatteryCheck>;
  constructor(battery: Battery) { this.battery = battery; this.byCode = new Map(battery.checks.map((c) => [c.code, c])); }
  def(code: string): BatteryCheck {
    const d = this.byCode.get(code);
    if (!d) throw new Error(`check ${code} is not in battery ${this.battery.id}`);
    return d;
  }
  add(code: string, r: { value: number | string | null; pass: boolean | null; clip?: string; region?: string[]; note?: string; limit?: Record<string, unknown>; evidence?: unknown; vertexSet?: { mesh: string; count: number } }) {
    const d = this.def(code);
    const key = `${code}${r.clip ? `.${r.clip}` : ""}`;
    if (r.evidence !== undefined) this.evidence.set(key, r.evidence);
    this.checks.push({
      code, tier: d.tier, title: d.title, ...(r.clip ? { clip: r.clip } : {}),
      value: typeof r.value === "number" ? Math.round(r.value * 1e5) / 1e5 : r.value, unit: d.unit,
      limit: r.limit ?? d.limit, limitSource: d.limitSource, pass: r.pass,
      ...(r.region?.length ? { region: r.region } : {}),
      ...(r.vertexSet ? { vertexSet: { ...r.vertexSet, evidenceKey: key } } : {}),
      ...(r.evidence !== undefined ? { evidence: `evidence/${key}.json` } : {}),
      ...(r.note ? { note: r.note } : {}),
    });
  }
}
