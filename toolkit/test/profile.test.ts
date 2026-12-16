import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readGlb, type GltfJson } from "../src/glb.ts";
import { mapRoles } from "../src/profile.ts";
import { CLEAN_FIXTURE } from "../src/synthetic.ts";
import { TOOLKIT_ROOT } from "../src/version.ts";

const base = () => readGlb(readFileSync(join(TOOLKIT_ROOT, CLEAN_FIXTURE))).json;
const rename = (j: GltfJson, f: (n: string) => string | null) => {
  for (const n of j.nodes ?? []) if (n.name && f(n.name) !== null) n.name = f(n.name)!;
  return j;
};

test("the synthetic figure, named by the specification, is conforming", () => {
  const m = mapRoles(base());
  assert.equal(m.class, "conforming");
  assert.equal(m.rootKind, "joint");
  assert.deepEqual(m.missingRequired, []);
  assert.equal(m.tiers.fingers.status, "complete");
});

test("without fingers it is conforming-reduced-tier, and names what is missing", () => {
  const j = base();
  // Drop the finger joints from the skin (they stay as plain nodes).
  j.skins![0].joints = j.skins![0].joints.filter((i) => !/^(thumb|index|middle|ring|little)\d/.test(j.nodes![i].name!));
  const m = mapRoles(j);
  assert.equal(m.class, "conforming-reduced-tier");
  assert.equal(m.tiers.fingers.status, "absent");
  assert.ok(m.tiers.fingers.missing.includes("index01.l"));
});

test("Mixamo names map: mappable", () => {
  const mix: Record<string, string> = { pelvis: "mixamorig:Hips", spine01: "mixamorig:Spine", spine02: "mixamorig:Spine1", neck: "mixamorig:Neck", head: "mixamorig:Head" };
  for (const [s, L] of [["l", "Left"], ["r", "Right"]]) Object.assign(mix, { [`clavicle.${s}`]: `mixamorig:${L}Shoulder`, [`upperArm.${s}`]: `mixamorig:${L}Arm`, [`forearm.${s}`]: `mixamorig:${L}ForeArm`,
    [`hand.${s}`]: `mixamorig:${L}Hand`, [`thigh.${s}`]: `mixamorig:${L}UpLeg`, [`calf.${s}`]: `mixamorig:${L}Leg`, [`foot.${s}`]: `mixamorig:${L}Foot`, [`toes.${s}`]: `mixamorig:${L}ToeBase` });
  const m = mapRoles(rename(base(), (n) => mix[n] ?? null));
  assert.equal(m.family, "mixamo");
  assert.equal(m.class, "mappable");
  assert.equal(m.names["upperArm.l"], "mixamorig:LeftArm");
});

test("a missing required role is named, never guessed", () => {
  const j = base();
  const i = j.nodes!.findIndex((n) => n.name === "forearm.r");
  j.nodes![i].name = "elbow_mystery";
  const m = mapRoles(j);
  assert.equal(m.class, "non-conforming");
  assert.deepEqual(m.missingRequired, ["forearm.r"]);
  assert.ok(m.unmappedJoints.includes("elbow_mystery"));
});

test("a role parented out of order is a hierarchy violation", () => {
  const j = base();
  const nodes = j.nodes!;
  const hand = nodes.findIndex((n) => n.name === "hand.l"), fore = nodes.findIndex((n) => n.name === "forearm.l"), pelvis = nodes.findIndex((n) => n.name === "pelvis");
  nodes[fore].children = (nodes[fore].children ?? []).filter((c) => c !== hand);
  nodes[pelvis].children = [...(nodes[pelvis].children ?? []), hand];
  const m = mapRoles(j);
  assert.equal(m.class, "non-conforming");
  assert.ok(m.hierarchyViolations.some((v) => v.startsWith("hand.l")));
});
