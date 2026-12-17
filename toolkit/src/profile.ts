// Black House Humanoid Specification: role mapping and classification. Works on the raw glTF node graph,
// so it judges the file as written. Skeletons are data (profiles/humanoid/*.json); nothing here knows a body.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { GltfJson } from "./glb.ts";
import { TOOLKIT_ROOT } from "./version.ts";

export interface HumanoidSpec {
  id: string;
  roles: {
    required: { id: string; chain?: { from: string; to: string; min: number }; rootMayBeArmatureNode?: boolean }[];
    optionalTiers: Record<string, { roles?: string[]; namePatterns?: string[]; namePrefixes?: string[] }>;
    fullConformanceTiers: string[];
  };
  hierarchy: { descendsFrom: Record<string, string> };
  restPose: { limits: Record<string, { value?: number; min?: number; max?: number; source: LimitSource }> };
  skinning: { maxInfluences: number; source: LimitSource };
  clips: { roles: Record<string, { required: boolean; acceptedNames: string[]; locomotion: boolean }>; inPlaceMaxPelvisTravelM: { value: number; source: LimitSource } };
}
export interface LimitSource { kind: "measured-corpus" | "documented" | "provisional"; ref?: string; reason?: string }
export interface AliasMap { id: string; label: string; detect: { all: string[] }; stripPrefixes?: string[]; roles: Record<string, string[]> }

export const SPEC_FAMILY = "bh-humanoid-v1 (specification names)";

export function loadSpec(id = "bh-humanoid-v1"): HumanoidSpec {
  return JSON.parse(readFileSync(join(TOOLKIT_ROOT, "profiles/humanoid", `${id}.json`), "utf8"));
}
export function loadAliasMaps(): AliasMap[] {
  const dir = join(TOOLKIT_ROOT, "profiles/humanoid/aliases");
  return readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")));
}

export type RigClass = "conforming" | "conforming-reduced-tier" | "mappable" | "non-conforming";
export interface TierStatus { status: "complete" | "partial" | "absent"; present: string[]; missing: string[] }
export interface RoleMapping {
  spec: string;
  family: string | null;
  familyLabel: string | null;
  class: RigClass;
  /** role id → glTF node index */
  roles: Record<string, number>;
  /** role id → node name as written in the file */
  names: Record<string, string>;
  rootKind: "joint" | "armature-node" | null;
  spineChain: string[];
  missingRequired: string[];
  hierarchyViolations: string[];
  tiers: Record<string, TierStatus>;
  unmappedJoints: string[];
  jointCount: number;
}

const sanitize = (n: string) => n.replace(/[.:/[\]\s]/g, "");

export function parentsOf(json: GltfJson): Int32Array {
  const parent = new Int32Array(json.nodes?.length ?? 0).fill(-1);
  (json.nodes ?? []).forEach((n, i) => (n.children ?? []).forEach((c) => { parent[c] = i; }));
  return parent;
}
export function isAncestor(parent: Int32Array, anc: number, node: number): boolean {
  for (let p = parent[node]; p >= 0; p = parent[p]) if (p === anc) return true;
  return false;
}

export function mapRoles(json: GltfJson, spec: HumanoidSpec = loadSpec(), families: AliasMap[] = loadAliasMaps()): RoleMapping {
  const nodes = json.nodes ?? [];
  const parent = parentsOf(json);
  const jointSet = new Set<number>((json.skins ?? []).flatMap((s) => s.joints));
  const joints = [...jointSet];
  const byName = new Map<string, number>();
  for (const j of joints) {
    const n = nodes[j].name ?? "";
    for (const k of [n, sanitize(n)]) if (!byName.has(k)) byName.set(k, j);
  }
  const allRoles = [
    ...spec.roles.required.map((r) => r.id),
    ...Object.values(spec.roles.optionalTiers).flatMap((t) => t.roles ?? []),
  ];
  const specFamily: AliasMap = { id: SPEC_FAMILY, label: "Specification names", detect: { all: [] },
    roles: Object.fromEntries(allRoles.map((r) => [r, [r]])) };

  const resolve = (fam: AliasMap) => {
    const out: Record<string, number> = {};
    const lookup = (name: string) => {
      for (const pre of ["", ...(fam.stripPrefixes ?? [])]) {
        const full = pre + name;
        for (const k of [full, sanitize(full)]) if (byName.has(k)) return byName.get(k)!;
      }
      return undefined;
    };
    for (const [role, names] of Object.entries(fam.roles)) {
      for (const n of names) { const j = lookup(n); if (j !== undefined) { out[role] = j; break; } }
    }
    return out;
  };
  const detected = (fam: AliasMap) => fam.detect.all.every((n) => [n, ...(fam.stripPrefixes ?? []).map((p) => p + n)].some((k) => byName.has(k) || byName.has(sanitize(k))));
  const candidates = [specFamily, ...families.filter(detected)].map((f) => ({ f, roles: resolve(f) }));
  // Rank by required roles resolved, then by every role resolved.
  const requiredIds = spec.roles.required.map((r) => r.id);
  const score = (c: { roles: Record<string, number> }) => requiredIds.filter((r) => c.roles[r] !== undefined).length * 1000 + Object.keys(c.roles).length;
  candidates.sort((a, b) => score(b) - score(a));
  const best = candidates[0];
  const roles = best && Object.keys(best.roles).length ? { ...best.roles } : {};
  const family = best && Object.keys(best.roles).length ? best.f : null;

  // root: an explicit root joint that is an ancestor of the pelvis, else the armature node above the top joint.
  let rootKind: RoleMapping["rootKind"] = null;
  if (roles.root !== undefined && roles.pelvis !== undefined && !isAncestor(parent, roles.root, roles.pelvis)) delete roles.root;
  if (roles.root !== undefined) rootKind = "joint";
  else if (roles.pelvis !== undefined) {
    let top = roles.pelvis;
    while (parent[top] >= 0 && jointSet.has(parent[top])) top = parent[top];
    if (top !== roles.pelvis) { roles.root = top; rootKind = "joint"; }
    else if (parent[top] >= 0) { roles.root = parent[top]; rootKind = "armature-node"; }
  }
  // spine: by structure, the joints strictly between the pelvis and the neck.
  const spineChain: number[] = [];
  if (roles.pelvis !== undefined && roles.neck !== undefined && isAncestor(parent, roles.pelvis, roles.neck)) {
    for (let p = parent[roles.neck]; p >= 0 && p !== roles.pelvis; p = parent[p]) spineChain.unshift(p);
  }
  const chainSpec = spec.roles.required.find((r) => r.chain)!;
  if (spineChain.length >= (chainSpec.chain?.min ?? 1)) roles.spine = spineChain[spineChain.length - 1];

  const missingRequired = spec.roles.required.map((r) => r.id).filter((r) => roles[r] === undefined);
  const hierarchyViolations: string[] = [];
  for (const [child, anc] of Object.entries(spec.hierarchy.descendsFrom)) {
    if (roles[child] === undefined || roles[anc] === undefined) continue;
    const ancNode = anc === "spine" ? spineChain[0] : roles[anc];
    const ok = anc === "spine" ? spineChain.some((s) => isAncestor(parent, s, roles[child])) : isAncestor(parent, ancNode, roles[child]);
    if (!ok) hierarchyViolations.push(`${child} does not descend from ${anc}`);
  }

  const tiers: Record<string, TierStatus> = {};
  const patternMatched = new Set<number>();
  for (const [tier, t] of Object.entries(spec.roles.optionalTiers)) {
    if (t.roles) {
      const present = t.roles.filter((r) => roles[r] !== undefined), missing = t.roles.filter((r) => roles[r] === undefined);
      tiers[tier] = { status: missing.length === 0 ? "complete" : present.length ? "partial" : "absent", present, missing };
    } else {
      const res = [...(t.namePatterns ?? []).map((p) => new RegExp(p, "i")), ...(t.namePrefixes ?? []).map((p) => new RegExp(`^${p}`, "i"))];
      const hits = joints.filter((j) => !Object.values(roles).includes(j) && res.some((re) => re.test(nodes[j].name ?? "")));
      hits.forEach((j) => patternMatched.add(j));
      tiers[tier] = { status: hits.length ? "complete" : "absent", present: hits.map((j) => nodes[j].name ?? `#${j}`), missing: [] };
    }
  }
  const mapped = new Set(Object.values(roles));
  const unmappedJoints = joints.filter((j) => !mapped.has(j) && !spineChain.includes(j) && !patternMatched.has(j)).map((j) => nodes[j].name ?? `#${j}`);

  let cls: RigClass;
  if (missingRequired.length || hierarchyViolations.length) cls = "non-conforming";
  else if (family?.id === SPEC_FAMILY) cls = spec.roles.fullConformanceTiers.every((t) => tiers[t]?.status === "complete") ? "conforming" : "conforming-reduced-tier";
  else cls = "mappable";

  const names = Object.fromEntries(Object.entries(roles).map(([r, j]) => [r, nodes[j].name ?? `#${j}`]));
  return {
    spec: spec.id, family: family?.id ?? null, familyLabel: family?.label ?? null, class: cls, roles, names, rootKind,
    spineChain: spineChain.map((j) => nodes[j].name ?? `#${j}`), missingRequired, hierarchyViolations, tiers, unmappedJoints,
    jointCount: joints.length,
  };
}
