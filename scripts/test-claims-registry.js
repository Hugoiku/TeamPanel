#!/usr/bin/env node
"use strict";
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const ROOT = path.resolve(__dirname, "..");
const caseId = "claims-test-" + Date.now();
const base = path.join(ROOT, "vault", caseId, "research");
fs.mkdirSync(base, { recursive: true });
fs.writeFileSync(path.join(base, "brief-macro.json"), JSON.stringify({ keyClaims: [
  { id: "M1", text: "2026年动力电池需求继续增长", source: "S1", metric: "macro.cpi" },
  { id: "M2", text: "利率中枢下移" }
] }));
fs.writeFileSync(path.join(base, "brief-industry.json"), JSON.stringify({ keyClaims: [
  { id: "I1", text: "2026年动力电池需求继续增长", source: "S2", metric: "industry.battery" },
  { id: "I2", text: "储能出口增长较快" }
] }));
fs.writeFileSync(path.join(base, "brief-stock.json"), JSON.stringify({ keyClaims: [
  { id: "S1", text: "龙头公司份额提升" }
] }));
const r = spawnSync(process.execPath, [path.join(ROOT, "scripts/claims-registry.js"), "--case", caseId], { encoding: "utf8" });
assert.strictEqual(r.status, 0, r.stderr);
const j = JSON.parse(r.stdout);
assert.strictEqual(j.total, 5);
assert.strictEqual(j.roleCounts.macro, 2);
assert.strictEqual(j.duplicateCount, 1);
assert.strictEqual(j.crossOwnerDuplicates, 1);
const reg = JSON.parse(fs.readFileSync(path.join(base, "claims-registry.json"), "utf8"));
assert.strictEqual(reg.duplicates.length, 1);
assert.ok(reg.duplicates[0].entries.some(x => x.role === "macro"));
assert.ok(reg.duplicates[0].entries.some(x => x.role === "industry"));
fs.rmSync(path.join(ROOT, "vault", caseId), { recursive: true, force: true });
console.log("ALL PASS test-claims-registry");
