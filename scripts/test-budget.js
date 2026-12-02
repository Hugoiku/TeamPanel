#!/usr/bin/env node
"use strict";
const assert = require("assert");
const { Budget } = require("./acquisition/budget");
const b = new Budget("quick");
assert.strictEqual(b.limits.maxWallMs, 60000);
assert.strictEqual(b.can("page", 1), true);
b.consume("page", 5);
assert.strictEqual(b.can("page", 1), false);
assert.strictEqual(b.stopReason, "budget_pages");
const s = new Budget("standard");
assert.strictEqual(s.can("search", 3), true);
s.consume("search", 3);
assert.strictEqual(s.can("search", 1), false);
assert.strictEqual(s.snapshot().used.search, 3);
assert.strictEqual(s.snapshot().profile, "standard");
console.log("ALL PASS test-budget");
