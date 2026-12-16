// What the toolkit is asked to judge: one model file, the clip it should play for each role, and the few
// presentation facts a project declares (target height, hidden props, a modular head, an embedded wardrobe).
// Nothing here is guessed: a clip role with no declared source is looked up by the specification's exact
// accepted names, and reported by name if absent.
import { dirname, resolve } from "node:path";
import { readFileSync } from "node:fs";

export interface ClipSource { file: string; name?: string }
export interface Subject {
  format?: "bh-asset-subject";
  version?: 1;
  id: string;
  label?: string;
  model: string;
  clips?: Record<string, ClipSource>;
  targetHeightM?: number;
  hiddenNodes?: string[];
  head?: { file: string; meshName?: string };
  /** userData/extras key of an embedded wardrobe ({ meshes, covers }) */
  wardrobeKey?: string;
  /** Where the files came from (URL, commit), carried into reports. */
  provenance?: Record<string, unknown>;
  /** Known faults this subject is expected to show (test inputs only). */
  knownFaults?: string[];
}

/** Reads a subject file; relative paths resolve against the file's folder. */
export function readSubject(path: string): Subject {
  const s = JSON.parse(readFileSync(path, "utf8")) as Subject;
  const base = dirname(resolve(path));
  const abs = (p: string) => resolve(base, p);
  return {
    ...s,
    model: abs(s.model),
    clips: s.clips && Object.fromEntries(Object.entries(s.clips).map(([k, c]) => [k, { ...c, file: abs(c.file) }])),
    head: s.head && { ...s.head, file: abs(s.head.file) },
  };
}

/** A subject for a bare model file: clips by the specification's accepted names inside it. */
export function subjectFromModel(model: string, targetHeightM?: number): Subject {
  const id = model.replace(/^.*\//, "").replace(/\.glb$/i, "");
  return { id, model: resolve(model), targetHeightM };
}
