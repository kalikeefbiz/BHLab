// Experimental Lab subject contract: modular engineering prototypes loaded purely from manifest data.
import type { SubjectBase } from "../../providers/manifest";

export interface ExperimentalPartSpec {
  id: string;
  subsystem: string;
  label: string;
  model: string;
  pos: [number, number, number];
  rotY?: number;
  scale?: number;
  role?: "crown" | "wheel" | "boilers";
  spinDir?: 1 | -1;
}

export interface ExperimentalSubject extends SubjectBase {
  heightM: number;
  footprintM: number;
  waterRangeM?: [number, number];
  wheelCenterY?: number;
  wheelRadiusM?: number;
  textures?: Record<string, string>;
  parts: ExperimentalPartSpec[];
}

export function experimentalSubjectProblems(s: ExperimentalSubject): string[] {
  const err: string[] = [];
  if (!(typeof s.heightM === "number" && s.heightM > 0)) err.push("heightM must be > 0");
  if (!(typeof s.footprintM === "number" && s.footprintM > 0)) err.push("footprintM must be > 0");
  if (!Array.isArray(s.parts) || s.parts.length === 0) err.push("parts must be a non-empty array");
  else {
    const ids = new Set<string>();
    for (const p of s.parts) {
      if (!p.id || !p.model || !p.subsystem) err.push(`part '${p.id || "?"}' missing id, subsystem or model`);
      if (ids.has(p.id)) err.push(`duplicate part id '${p.id}'`);
      ids.add(p.id);
      if (!Array.isArray(p.pos) || p.pos.length !== 3) err.push(`part '${p.id}' pos must be [x,y,z]`);
    }
  }
  return err;
}
