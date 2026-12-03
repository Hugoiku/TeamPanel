#!/usr/bin/env node
"use strict";
const assert = require("assert");
const dn = require("./data-needs");
let out = dn.extractFromText("分析2026年1-10月 CPI 同比和社融增量，判断宏观环境");
assert.strictEqual(out.ok, true);
assert.strictEqual(out.range, "2026-01..2026-10");
assert.strictEqual(out.count, 2);
assert(out.needs.some(x => x.metricId === "macro.cpi"));
assert(out.needs.some(x => x.metricId === "macro.tsf"));
assert(out.needs.every(x => x.range === "2026-01..2026-10" && x.frequency === "月"));
out = dn.extractFromText("只看 CPI 同比");
assert.strictEqual(out.count, 1);
assert.strictEqual(out.needs[0].metricId, "macro.cpi");
out = dn.extractFromText("一个目录里没有的指标");
assert.strictEqual(out.count, 0);
assert(out.unresolved.length > 0);
console.log("ALL PASS test-data-needs");
