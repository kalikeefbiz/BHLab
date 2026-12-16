import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { runGate, statusHolds, technicalStatus } from "../src/gate.ts";
import { validate } from "../src/schema.ts";
import { CLEAN_FIXTURE } from "../src/synthetic.ts";
import { TOOLKIT_ROOT, TOOLKIT_VERSION } from "../src/version.ts";
import { tmp } from "./helpers.ts";

const cli = (...args: string[]) => spawnSync(process.execPath, [join(TOOLKIT_ROOT, "bin/bh-asset.mjs"), ...args], { encoding: "utf8" });

test("gate exits 0 and writes a technically-validated status only when every tier 1 check passes", async () => {
  const ok = tmp("ok"), bad = tmp("bad");
  const r1 = cli("gate", join(TOOLKIT_ROOT, CLEAN_FIXTURE), "--out", ok, "--height", "1.8");
  assert.equal(r1.status, 0, r1.stdout + r1.stderr);
  const status = JSON.parse(readFileSync(join(ok, "status.json"), "utf8"));
  assert.deepEqual(validate("bh-asset-status", status), []);
  assert.equal(status.status, "technically-validated");
  assert.deepEqual(validate("bh-asset-report", JSON.parse(readFileSync(join(ok, "report.json"), "utf8"))), []);

  const r2 = cli("gate", join(TOOLKIT_ROOT, "fixtures/defects/skating-run.glb"), "--out", bad, "--height", "1.8");
  assert.equal(r2.status, 1);
  assert.ok(!existsSync(join(bad, "status.json")), "no status on failure");
  const n = cli("next", join(bad, "report.json"));
  assert.equal(n.status, 0);
  assert.match(n.stdout, /MOTION_SKATE \(run\): FAIL/);
  assert.match(n.stdout, /known fix: Replace or re-author the clip/);
});

test("the toolkit can only write technically-validated; a hash mismatch voids any status", () => {
  const s = technicalStatus("sha256:" + "a".repeat(64), "2026-12-16", "test");
  assert.equal(s.status, "technically-validated");
  assert.equal(statusHolds(s, "sha256:" + "a".repeat(64)).holds, true);
  assert.equal(statusHolds(s, "sha256:" + "b".repeat(64)).holds, false);
  assert.equal(statusHolds({ ...s, toolkitVersion: "0.0.0-old" }, s.assetHash).holds, false);
  assert.equal(statusHolds({ ...s, status: "approved-production", setBy: "owner" }, "sha256:" + "b".repeat(64)).holds, false);
  assert.equal(statusHolds({ ...s, status: "approved-production", setBy: "owner", toolkitVersion: "0.0.0-old" }, s.assetHash).holds, true);
  const src = readFileSync(join(TOOLKIT_ROOT, "src/gate.ts"), "utf8");
  assert.ok(!/status:\s*"approved/.test(src), "no code path writes an owner status");
  void TOOLKIT_VERSION;
});

test("a missing clip is reported by name and its motion checks are not measured, never substituted", async () => {
  const dir = tmp("noclip");
  const { report } = await runGate({ id: "noclip", model: join(TOOLKIT_ROOT, CLEAN_FIXTURE), targetHeightM: 1.8, clips: { run: { file: join(TOOLKIT_ROOT, CLEAN_FIXTURE), name: "Sprint" } } }, dir, { writeStatus: false });
  const miss = report.checks.find((c) => c.code === "CLIP_MISSING")!;
  assert.equal(miss.pass, false);
  assert.match(miss.region!.join(), /run: no animation named "Sprint"/);
  const skate = report.checks.find((c) => c.code === "MOTION_SKATE" && c.clip === "run")!;
  assert.equal(skate.pass, null);
  assert.equal(report.summary.gatePassed, false);
});

test("inspect and calibrate run from the CLI", () => {
  const ins = cli("inspect", join(TOOLKIT_ROOT, CLEAN_FIXTURE));
  assert.equal(ins.status, 0, ins.stderr);
  const j = JSON.parse(ins.stdout);
  assert.equal(j.roleMapping.class, "conforming");
  assert.ok(j.standingHeightM > 1.7 && j.standingHeightM < 1.9);
  const dir = tmp("cli-cal");
  const cal = cli("calibrate", join(TOOLKIT_ROOT, CLEAN_FIXTURE), "--out", dir, "--height", "1.6");
  assert.equal(cal.status, 0, cal.stderr);
  assert.ok(JSON.parse(cal.stdout).held.heightErrRel < 1e-3);
  assert.equal(cli("frobnicate", "x").status, 2);
});
