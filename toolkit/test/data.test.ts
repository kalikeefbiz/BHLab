// Batteries, limits and the ledger are data; these tests hold them to the rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadBattery, loadLedger } from "../src/battery.ts";
import { loadSpec, loadAliasMaps } from "../src/profile.ts";
import { TOOLKIT_ROOT } from "../src/version.ts";

const battery = loadBattery(), ledger = loadLedger();

test("every check code has a ledger entry, and every ledger entry a check", () => {
  const codes = new Set(battery.checks.map((c) => c.code)), entries = new Set(ledger.entries.map((e) => e.code));
  for (const c of codes) assert.ok(entries.has(c), `ledger lacks ${c}`);
  for (const e of entries) assert.ok(codes.has(e), `ledger code ${e} has no check`);
  assert.equal(entries.size, ledger.entries.length, "no duplicate ledger codes");
});

test("every limit records its source (rule 7)", () => {
  for (const c of battery.checks) {
    const s = c.limitSource;
    assert.ok(["measured-corpus", "documented", "provisional"].includes(s.kind), `${c.code} source kind`);
    if (s.kind === "provisional") assert.ok(s.reason && s.reason.length > 20, `${c.code} provisional reason`);
    if (s.kind === "documented") assert.ok(s.ref && s.ref.length > 5, `${c.code} documented reference`);
    assert.ok(c.tier === 1 || c.tier === 2, `${c.code} tier`);
  }
  const spec = loadSpec();
  for (const [k, l] of Object.entries(spec.restPose.limits)) assert.ok(l.source.kind && (l.source.reason || l.source.ref), `rest pose ${k} source`);
});

test("no limit cites a Hood Hero result as its source (rule 4)", () => {
  for (const c of battery.checks) {
    const s = JSON.stringify(c.limitSource);
    assert.ok(!/baseline|humanoid_v1|build_character|approved bod/i.test(s), `${c.code} limit source mentions a Hood Hero standard`);
    assert.notEqual(c.limitSource.kind, "measured-corpus", `${c.code}: no corpus-measured limits in M2 (the corpus is Hood Hero test input only)`);
  }
});

test("seeded known defects have fixtures that exist", () => {
  const seeded = ["MOTION_FLOAT", "MOTION_SKATE", "IDLE_HANDS_IN_THIGHS", "MAT_MISSING_NORMAL_MAP", "MAT_MISSING_ROUGHNESS_MAP", "NORMALS_INVERTED", "NORMALS_MISSING"];
  for (const code of seeded) {
    const e = ledger.entries.find((x) => x.code === code)!;
    assert.ok(e.fixture, `${code} names a fixture`);
    assert.ok(existsSync(join(TOOLKIT_ROOT, e.fixture!)), `${e.fixture} exists`);
  }
});

test("the specification is compatibility data, written without Hood Hero's skeleton (rule 4)", () => {
  const raw = readFileSync(join(TOOLKIT_ROOT, "profiles/humanoid/bh-humanoid-v1.json"), "utf8");
  const spec = loadSpec();
  const required = spec.roles.required.map((r) => r.id);
  assert.deepEqual(required, ["root", "pelvis", "spine", "neck", "head", "clavicle.l", "clavicle.r", "upperArm.l", "upperArm.r", "forearm.l", "forearm.r", "hand.l", "hand.r", "thigh.l", "thigh.r", "calf.l", "calf.r", "foot.l", "foot.r"]);
  for (const hh of ["spine_01", "upperarm_l", "lowerarm_l", "neck_01", "ball_l", "restRotation", "restHead"]) assert.ok(!raw.includes(hh), `spec must not contain Hood Hero's ${hh}`);
  assert.equal(spec.skinning.maxInfluences, 4);
  assert.deepEqual(Object.keys(spec.clips.roles), ["idle", "walk", "run"]);
  const fams = loadAliasMaps().map((a) => a.id).sort();
  assert.deepEqual(fams, ["hood-hero-humanoid-v1", "meshy-24", "mixamo", "rigify-game"]);
});
