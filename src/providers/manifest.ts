// BH Lab subject providers: the one way any Black House project hands subjects to a laboratory.
//
// A project publishes a manifest (JSON, format "bh-lab-subject-manifest") that lists its subjects and where
// their assets live. BH Lab never imports project code: it reads the manifest, resolves every asset path
// against the manifest's `assetBase`, and loads the files directly. Adding a project is adding a manifest
// (docs/INTEGRATION.md). Each laboratory defines what one of its subjects looks like (a character, a
// vehicle); the envelope, grouping, provenance and URL resolution are shared here.

export const MANIFEST_FORMAT = "bh-lab-subject-manifest";
export const MANIFEST_VERSION = 1;

export type Discipline = "character" | "vehicle" | "world" | "simulation" | "performance" | "experimental";

export interface SubjectBase {
  id: string;
  label: string;
  /** One of the manifest's group ids. */
  group: string;
  /** Where the owning project uses this subject (one line, carried into reports). */
  usedIn: string;
  /** Anything a reviewer must know about how the subject is shown. */
  note?: string;
}

export interface SubjectManifest<S extends SubjectBase = SubjectBase> {
  format: typeof MANIFEST_FORMAT;
  version: typeof MANIFEST_VERSION;
  discipline: Discipline;
  project: { id: string; name: string; studio: string };
  /** Where the description came from: repository, commit, the generator that wrote it. */
  source?: { repository?: string; commit?: string; registry?: string; generator?: string };
  /** Absolute URL (or path) every relative asset path in the subjects resolves against. Must allow CORS. */
  assetBase: string;
  /** Named data files the subjects refer to (e.g. skeleton profiles), relative to the manifest itself. */
  skeletons?: Record<string, string>;
  groups: { id: string; label: string }[];
  subjects: S[];
}

/** A project the studio knows about: projects/index.json. */
export interface ProjectEntry {
  id: string;
  name: string;
  discipline: Discipline;
  /** Manifest URL, relative to the site root or absolute. */
  manifest: string;
  summary?: string;
}

export class ManifestError extends Error {}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const isStr = (x: unknown): x is string => typeof x === "string" && x.length > 0;

/**
 * Checks the envelope every laboratory relies on. Discipline-specific fields are checked by the lab
 * (e.g. `validateCharacterSubject`). Returns the problems found; an empty list means usable.
 */
export function manifestProblems(m: unknown): string[] {
  const p: string[] = [];
  if (!isObj(m)) return ["not a JSON object"];
  if (m.format !== MANIFEST_FORMAT) p.push(`format must be "${MANIFEST_FORMAT}"`);
  if (m.version !== MANIFEST_VERSION) p.push(`version must be ${MANIFEST_VERSION}`);
  if (!isStr(m.discipline)) p.push("discipline missing");
  if (!isObj(m.project) || !isStr(m.project.id) || !isStr(m.project.name)) p.push("project.id and project.name are required");
  if (!isStr(m.assetBase)) p.push("assetBase missing");
  if (!Array.isArray(m.groups)) p.push("groups must be a list");
  if (!Array.isArray(m.subjects) || m.subjects.length === 0) p.push("subjects must be a non-empty list");
  else {
    const groups = new Set(Array.isArray(m.groups) ? m.groups.map((g) => (isObj(g) ? g.id : null)) : []);
    const ids = new Set<string>();
    m.subjects.forEach((s, i) => {
      if (!isObj(s) || !isStr(s.id) || !isStr(s.label)) { p.push(`subject ${i}: id and label are required`); return; }
      if (ids.has(s.id)) p.push(`subject ${s.id}: duplicate id`);
      ids.add(s.id);
      if (!groups.has(s.group)) p.push(`subject ${s.id}: unknown group "${String(s.group)}"`);
    });
  }
  return p;
}

/** Resolves a manifest-relative or site-relative URL against a base, leaving absolute ones alone. */
export function resolveUrl(path: string, base: string): string {
  if (/^(https?:|blob:|data:)/.test(path)) return path;
  return new URL(path, new URL(base, location.href)).href;
}

export interface LoadedManifest<S extends SubjectBase> {
  manifest: SubjectManifest<S>;
  /** Absolute URL of the manifest file. */
  url: string;
  /** Asset path → absolute URL. */
  asset(path: string): string;
  /** A named data file (skeleton profile) → absolute URL. */
  data(kind: "skeletons", name: string): string | null;
}

export async function loadManifest<S extends SubjectBase>(
  url: string,
  check: (s: S) => string[] = () => [],
): Promise<LoadedManifest<S>> {
  const abs = new URL(url, location.href).href;
  let res: Response;
  try { res = await fetch(abs); } catch (e) { throw new ManifestError(`couldn't reach ${abs} (${(e as Error).message})`); }
  if (!res.ok) throw new ManifestError(`${abs} answered ${res.status}`);
  const m = (await res.json().catch(() => null)) as SubjectManifest<S> | null;
  const problems = manifestProblems(m);
  if (!problems.length) for (const s of m!.subjects) problems.push(...check(s).map((x) => `subject ${s.id}: ${x}`));
  if (problems.length) throw new ManifestError(`${abs} is not a usable subject manifest: ${problems.slice(0, 4).join("; ")}`);
  const assetBase = new URL(m!.assetBase, abs).href;
  return {
    manifest: m!,
    url: abs,
    asset: (p) => resolveUrl(p, assetBase),
    data: (kind, name) => (m![kind]?.[name] ? new URL(m![kind]![name], abs).href : null),
  };
}

export async function loadProjects(indexUrl: string): Promise<ProjectEntry[]> {
  const res = await fetch(indexUrl);
  if (!res.ok) throw new ManifestError(`project index ${indexUrl} answered ${res.status}`);
  const j = (await res.json()) as { projects: ProjectEntry[] };
  return j.projects;
}
