// Exports Hood Hero's character registry as a BH Lab subject manifest (docs/INTEGRATION.md).
//
//   node scripts/export-hood-hero-manifest.mjs <path to a Hood-Hero-Lab checkout with node_modules>
//
// Reads Hood Hero's own Character Lab registry (src/strip/lab/characters.ts) through Vite's SSR loader, so
// every subject is described exactly as Hood Hero's game builds it, then writes the project-independent
// description BH Lab loads: public/projects/hood-hero/manifest.json and the canonical skeleton profile beside it.
// Nothing in BH Lab imports Hood Hero code; this script is the one place the two meet, and it only reads.
import { createServer } from "vite";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const hh = resolve(process.argv[2] ?? join(here, "../../Hood-Hero-Lab"));
const out = resolve(here, "../public/projects/hood-hero");
mkdirSync(out, { recursive: true });

const server = await createServer({ root: hh, configFile: false, logLevel: "error", server: { middlewareMode: true }, appType: "custom", optimizeDeps: { noDiscovery: true, entries: [] } });
try {
  const { LAB_CHARACTERS } = await server.ssrLoadModule("/src/strip/lab/characters.ts");
  const commit = execFileSync("git", ["-C", hh, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const fileOf = (ref) => ref?.split("#")[0];
  const subjects = LAB_CHARACTERS.map((c) => {
    const s = c.spec();
    const clips = Object.fromEntries(Object.entries(s.clips).filter(([, v]) => v));
    // Files the game's Avatar also downloads (actions and armed loops): the Lab lists every clip in them.
    const seen = new Set([s.model, ...Object.values(clips).map(fileOf)]);
    const libraries = [...new Set([...Object.values(s.actions ?? {}), ...Object.values(s.armedClips ?? {})].map(fileOf))].filter((f) => f && !seen.has(f));
    const subject = {
      id: c.id, label: c.label, group: c.group, usedIn: c.usedIn,
      ...(c.note ? { note: c.note } : {}),
      model: s.model,
      clips,
      ...(libraries.length ? { clipLibraries: libraries } : {}),
      heightM: s.height,
      ...(s.retarget ? { retarget: "humanoid-v1" } : {}),
      ...(s.head ? { head: s.head, headMeshName: "avatar-head" } : {}),
      ...(s.skin ? { skin: s.skin } : {}),
      ...(s.mannequin !== undefined ? { mannequin: `#${s.mannequin.toString(16).padStart(6, "0")}` } : {}),
      ...(s.yawOffset ? { yawOffset: s.yawOffset } : {}),
      // A hand prop the game keeps hidden until gameplay draws it (AvatarSpec.prop).
      ...(s.prop ? { hiddenNodes: [s.prop.node] } : {}),
      // Hood Hero's Avatar dresses every model that carries its own wardrobe (dressMC).
      embeddedWardrobe: "mc_wardrobe",
      // Verdicts already given in Hood Hero's in-game Lab (same origin on GitHub Pages) carry over.
      legacyReviewKey: `hh-character-lab-v1:${c.id}`,
    };
    return subject;
  });
  const manifest = {
    format: "bh-lab-subject-manifest",
    version: 1,
    discipline: "character",
    project: { id: "hood-hero", name: "Hood Hero", studio: "Black House" },
    source: {
      repository: "kalikeefbiz/Hood-Hero-Lab", commit, registry: "src/strip/lab/characters.ts",
      generator: "scripts/export-hood-hero-manifest.mjs",
    },
    // Pinned to the exported commit (immutable, CORS-enabled), so a report names exactly what it measured
    // and the regression baseline can't drift as Hood Hero evolves. The commit must be pushed to GitHub.
    assetBase: `https://raw.githubusercontent.com/kalikeefbiz/Hood-Hero-Lab/${commit}/public/`,
    skeletons: { "humanoid-v1": "humanoid_v1.json" },
    groups: [
      { id: "player", label: "Player" },
      { id: "npc", label: "City NPCs (likeness)" },
      { id: "legacy", label: "Legacy rigs" },
      { id: "body", label: "Base bodies" },
    ],
    subjects,
  };
  writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  copyFileSync(join(hh, "src/strip/skeleton/humanoid_v1.json"), join(out, "humanoid_v1.json"));
  console.log(`hood-hero: ${subjects.length} subjects from ${commit.slice(0, 7)}`);
} finally {
  await server.close();
}
