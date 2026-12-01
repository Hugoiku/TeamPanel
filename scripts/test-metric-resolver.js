#!/usr/bin/env node
"use strict";
const assert = require("assert");
const mr = require("./metric-resolver");
const metrics = [
  { id: "bank.npl_ratio", name: "商业银行不良贷款率", aliases: ["不良贷款率", "不良率", "NPL ratio"],
    definition: "不良贷款余额 / 各项贷款余额", unit: "%", frequency: "季度", status: "active" },
  { id: "bank.npl_formation", name: "不良贷款生成率", aliases: ["不良生成率"],
    definition: "当期新增不良 / 平均贷款余额", unit: "%", frequency: "季度", status: "active" },
  { id: "bank.nim", name: "净息差", aliases: ["NIM", "净利息收益率"],
    definition: "净利息收入 / 生息资产平均余额", unit: "%", frequency: "季度", status: "active" }
];
const item = (indicator, extra) => Object.assign({ indicator }, extra || {});
let r = mr.resolve(item("不良贷款率"), metrics);
assert.strictEqual(r.state, "confirmed");
assert.strictEqual(r.metricId, "bank.npl_ratio");

r = mr.resolve(item("商业银行不良率"), metrics, { semantic: true });
assert.strictEqual(r.state, "candidate_pending");
assert.strictEqual(r.metricId, "bank.npl_ratio");
assert.ok(r.confidence >= 0.62, "semantic confidence too low: " + r.confidence);

r = mr.resolve(item("不良生成率"), metrics);
assert.strictEqual(r.metricId, "bank.npl_formation", "must not confuse NPL formation with NPL ratio");

r = mr.resolve(item("商业银行不良率", { unit: "亿元" }), metrics, { semantic: true });
assert.notStrictEqual(r.metricId, "bank.npl_ratio", "unit-incompatible metric must not be proposed");

assert.ok(mr.similarity("商业银行不良率", "商业银行不良贷款率") > 0.5);
assert.ok(mr.similarity("净息差", "不良贷款率") < 0.3);
console.log("ALL PASS test-metric-resolver");
