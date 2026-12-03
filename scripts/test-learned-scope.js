#!/usr/bin/env node
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const assert = require("assert");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scope-learn-"));
process.env.DESK_KNOWLEDGE_DIR = dir;
const kl = require("./knowledge-loop");
const sg = require("./acquisition/scope-guard");
const p = kl.propose({ type: "scope", payload: { indicator: "测试指标", required: { exclude: ["储能"], aggregation: "single" }, suggested: {} }, source: "test" });
kl.commit(p.candidate.id, { by: "you" });
const sm = sg.detectCandidates({ indicator: "测试指标", definition: "" },
  [{ title: "测试指标", summary: "测试指标含储能合计 10" }]);
assert(sm && sm.mismatch, JSON.stringify(sm));
assert(sm.reason.indexOf("已学习口径") >= 0, JSON.stringify(sm));
fs.rmSync(dir, { recursive: true, force: true });
console.log("ALL PASS test-learned-scope");
