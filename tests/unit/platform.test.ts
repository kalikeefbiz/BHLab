// Platform contracts: subject manifests, the shipped project index and manifests, the lab registry, the
// showcase gate and the build's entry points.
import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { manifestProblems, MANIFEST_FORMAT } from "../../src/providers/manifest";
import { characterSubjectProblems, type CharacterSubject } from "../../src/labs/character/subject";
import { experimentalSubjectProblems, type ExperimentalSubject } from "../../src/labs/experimental/subject";
import { MODULES } from "../../src/platform/modules";
import { showcaseEligible, type ShowcaseEntry } from "../../src/platform/mode";

const json = (p: string) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), "utf8"));
const good = () => ({
  format: MANIFEST_FORMAT, version: 1, discipline: "character", project: { id: "x", name: "X", studio: "Black House" },
  assetBase: "https://example.com/", groups: [{ id: "g", label: "G" }],
  subjects: [{ id: "a", label: "A", group: "g", usedIn: "test", model: "a.glb", clips: {}, heightM: 1.8 }],
});

describe("subject manifests", () => {
  it("accepts a minimal valid manifest", () => expect(manifestProblems(good())).toEqual([]));
  it("names what is wrong with a broken one", () => {
    const m = good() as Record<string, unknown>;
    m.format = "other"; m.subjects = [{ id: "a", label: "A", group: "nope" }, { id: "a", label: "B", group: "g" }];
    const p = manifestProblems(m);
    expect(p.some((x) => x.includes("format"))).toBe(true);
    expect(p.some((x) => x.includes("unknown group"))).toBe(true);
    expect(p.some((x) => x.includes("duplicate id"))).toBe(true);
  });
  it("rejects a manifest with no subjects", () => expect(manifestProblems({ ...good(), subjects: [] })).not.toEqual([]));
  it("checks character subjects", () => {
    expect(characterSubjectProblems(good().subjects[0] as CharacterSubject)).toEqual([]);
    expect(characterSubjectProblems({ ...good().subjects[0], heightM: 0, mannequin: "grey" } as unknown as CharacterSubject)).toHaveLength(2);
  });
});

describe("registered projects", () => {
  const index = json("public/projects/index.json");
  it("every registered manifest exists and is valid", () => {
    expect(index.projects.length).toBeGreaterThan(0);
    for (const p of index.projects) {
      const m = json(`public/${p.manifest}`);
      expect(manifestProblems(m), p.id).toEqual([]);
      expect(m.project.id).toBe(p.id);
      expect(m.discipline).toBe(p.discipline);
      if (m.discipline === "character") {
        for (const s of m.subjects) expect(characterSubjectProblems(s), `${p.id}/${s.id}`).toEqual([]);
        for (const f of Object.values<string>(m.skeletons ?? {})) expect(existsSync(new URL(`../../public/projects/${p.id}/${f}`, import.meta.url)), f).toBe(true);
      } else if (m.discipline === "experimental") {
        for (const s of m.subjects) expect(experimentalSubjectProblems(s as ExperimentalSubject), `${p.id}/${s.id}`).toEqual([]);
      }
    }
  });
  it("Hood Hero's assets are pinned to the commit the manifest was exported from", () => {
    const m = json("public/projects/hood-hero/manifest.json");
    expect(m.source.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(m.assetBase).toContain(m.source.commit);
    expect(m.subjects.length).toBe(24);
    for (const s of m.subjects) if (s.retarget) expect(m.skeletons[s.retarget]).toBeTruthy();
  });
});

describe("laboratories", () => {
  it("active labs have build entries", () => {
    expect(MODULES.filter((m) => m.status === "active").map((m) => m.id)).toEqual(["character", "vehicle", "experimental"]);
    const config = readFileSync(new URL("../../vite.config.ts", import.meta.url), "utf8");
    for (const m of MODULES.filter((x) => x.status === "active")) {
      expect(existsSync(new URL(`../../${m.path}index.html`, import.meta.url))).toBe(true);
      expect(config).toContain(`${m.path}index.html`);
    }
  });
  it("planned labs carry no route", () => {
    for (const m of MODULES.filter((x) => x.status === "planned")) expect(m.path).toBeUndefined();
  });
  it("covers the six disciplines once each", () => {
    expect(new Set(MODULES.map((m) => m.id)).size).toBe(6);
  });
});

describe("showcase", () => {
  const validated: ShowcaseEntry = { id: "a", title: "A", lab: "character", project: "p", summary: "s", status: "validated",
    validation: { report: "reports/a.json", date: "2026-12-11", reviewer: "owner", scope: "eleven-test gate" } };
  it("admits only validated entries with a record and a scope", () => {
    expect(showcaseEligible(validated)).toBe(true);
    expect(showcaseEligible({ ...validated, status: "experimental" })).toBe(false);
    expect(showcaseEligible({ ...validated, status: "in-review" })).toBe(false);
    expect(showcaseEligible({ ...validated, validation: undefined })).toBe(false);
    expect(showcaseEligible({ ...validated, validation: { ...validated.validation!, scope: "" } })).toBe(false);
  });
  it("every published entry passes the gate", () => {
    for (const e of json("public/showcase/entries.json").entries) expect(showcaseEligible(e), e.id).toBe(true);
  });
  it("the showcase bundle imports no laboratory code", () => {
    const src = readFileSync(new URL("../../src/showcase/main.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/labs\//);
    expect(src).not.toMatch(/engine\//);
  });
});
