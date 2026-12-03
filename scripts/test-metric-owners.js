#!/usr/bin/env node
"use strict";
const assert = require("assert");
const mo = require("./metric-owners");
assert.strictEqual(mo.effective("macro.cpi", "x").owner, "macro");
assert.strictEqual(mo.effective("industry.battery_sales", "x").owner, "industry");
assert.strictEqual(mo.effective("stock.revenue", "x").owner, "stock");
const u = mo.effective("custom.metric", "x");
assert.strictEqual(u.owner, "");
assert.strictEqual(u.source, "unassigned");
console.log("ALL PASS test-metric-owners");
