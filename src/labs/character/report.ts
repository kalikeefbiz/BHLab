// Character Lab: the reviewer's verdicts and the exported report (the production-gate record,
// docs/CHARACTER_LAB.md "Report format"). Ported from Hood Hero's in-game Lab; the report keeps every field
// of Hood Hero's "hood-hero-character-lab-report" v1 and adds `project` and `lab`. Verdicts live in this
// browser's localStorage under BH Lab's own key per project and subject, never a game save key.
import type { Readout } from "./measure";

export type Verdict = "PASS" | "FAIL" | "N/A";
export interface TestVerdict { verdict: Verdict; note: string; at: string }
export interface StoredReview { reviewer: string; tests: Record<string, TestVerdict> }

export const REPORT_FORMAT = "bh-lab-character-report";
export const REPORT_VERSION = 1;
export const reviewKey = (project: string, id: string) => `bh-lab:character:v1:${project}:${id}`;

/** The reviewer's verdicts for a subject; falls back to an earlier tool's key (same origin) when BH Lab has none. */
export function loadReview(project: string, id: string, legacyKey?: string): StoredReview {
  try {
    const raw = localStorage.getItem(reviewKey(project, id)) ?? (legacyKey ? localStorage.getItem(legacyKey) : null);
    if (raw) {
      const r = JSON.parse(raw) as Partial<StoredReview>;
      return { reviewer: r.reviewer ?? "", tests: r.tests ?? {} };
    }
  } catch { /* storage unavailable or corrupt: start empty */ }
  return { reviewer: "", tests: {} };
}
export function saveReview(project: string, id: string, r: StoredReview) {
  try { localStorage.setItem(reviewKey(project, id), JSON.stringify(r)); } catch { /* private mode: keep in memory only */ }
}

export interface TestRecord {
  id: string;
  n: number;
  name: string;
  /** What ran: the clip used, MISSING CLIP, or the procedural pose. */
  source: string;
  status: "measured" | "missing-clip" | "not-applicable" | "not-run";
  readouts: Readout[];
  verdict: Verdict | null;
  note: string;
  verdictAt: string | null;
}

export interface LabReport {
  format: typeof REPORT_FORMAT;
  version: typeof REPORT_VERSION;
  generatedAt: string;
  build: string;
  /** The laboratory and the project whose subject this is. */
  lab: "character";
  project: { id: string; name: string; manifest: string; sourceCommit?: string };
  device: { userAgent: string; pixelRatio: number; screen: string; gpu: string };
  character: { id: string; label: string; group: string; usedIn: string; model: string; rig: string; bones: number; heightM: number; clips: string[]; note?: string };
  reviewer: string;
  /** PASS only when every test has a reviewer verdict and none is FAIL; otherwise what's outstanding. */
  gate: { complete: boolean; failed: string[]; unreviewed: string[] };
  weights: Readout[];
  runtime: Readout[];
  tests: TestRecord[];
}

export function gateOf(tests: TestRecord[]) {
  return {
    complete: tests.every((t) => t.verdict),
    failed: tests.filter((t) => t.verdict === "FAIL").map((t) => t.id),
    unreviewed: tests.filter((t) => !t.verdict).map((t) => t.id),
  };
}

export function download(name: string, text: string) {
  const blob = new Blob([text], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
