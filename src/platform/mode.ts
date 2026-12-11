// Studio Mode and Showcase Mode.
//
// The separation is architectural, not a toggle: each page declares its mode once, at its entry point
// (`declareMode`), and the mode never changes at runtime. Studio pages (/, /character/) carry every
// diagnostic, experimental and validation tool. The showcase (/showcase/) is a separate entry that imports
// no lab module and renders only entries from showcase/entries.json that pass `showcaseEligible`: a
// validated status, a validation record and a statement of what was validated. Nothing experimental can
// reach it by a URL parameter, because the showcase bundle doesn't contain the studio tools at all.
export type Mode = "studio" | "showcase";

let declared: Mode | null = null;
export function declareMode(m: Mode) {
  if (declared && declared !== m) throw new Error(`BH Lab: mode already declared as ${declared}`);
  declared = m;
  document.documentElement.dataset.mode = m;
}
export const currentMode = (): Mode => declared ?? "studio";

/** One curated showcase entry. */
export interface ShowcaseEntry {
  id: string;
  title: string;
  lab: string;
  project: string;
  /** What is demonstrated, in plain terms. */
  summary: string;
  /** Only "validated" entries are shown. */
  status: "validated" | "experimental" | "in-review";
  /** The validation record (a committed report) this entry rests on. */
  validation?: { report: string; date: string; reviewer: string; scope: string };
  /** Media or a presentation route. */
  media?: string;
}

/** The showcase's single gate: validated, with a record and a stated scope. */
export function showcaseEligible(e: ShowcaseEntry): boolean {
  return e.status === "validated" && !!e.validation?.report && !!e.validation.date && !!e.validation.reviewer && !!e.validation.scope;
}
