#!/usr/bin/env node
"use strict";
const assert = require("assert");
const sg = require("./acquisition/scope-guard");
const item = { indicator: "动力电池产量", definition: "当月动力电池产量，不含储能；单位 GWh" };
const cand = [{ title: "10月动力电池产量", summary: "10月，我国动力和储能电池合计产量为245.1GWh，同比增长43.6%。" }];
const sm = sg.detectCandidates(item, cand);
assert(sm && sm.mismatch, JSON.stringify(sm));
assert.strictEqual(sm.code, "scope_power_vs_total");
const okItem = { indicator: "动力电池销量", definition: "当月动力电池销量；单位 GWh" };
const okCand = [{ title: "动力电池销量", summary: "10月，我国动力电池销量为159.3GWh，同比增长28.1%。" }];
assert.strictEqual(sg.detectCandidates(okItem, okCand), null);
const totalItem = { indicator: "动力和储能电池合计产量", definition: "含储能" };
assert.strictEqual(sg.detectCandidates(totalItem, cand), null);
console.log("ALL PASS test-scope-guard");
