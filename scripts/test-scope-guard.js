#!/usr/bin/env node
"use strict";
const assert = require("assert");
const sg = require("./acquisition/scope-guard");
const item = { indicator: "动力电池产量", definition: "当月动力电池产量，不含储能；单位 GWh" };
const cand = [{ title: "10月动力电池产量", summary: "10月，我国动力和储能电池合计产量为245.1GWh，同比增长43.6%。" }];
const sm = sg.detectCandidates(item, cand);
assert(sm && sm.mismatch, JSON.stringify(sm));
assert.strictEqual(sm.code, "scope_mismatch");
assert.ok(sm.reason.indexOf("合计") >= 0 || sm.reason.indexOf("储能") >= 0);
const okItem = { indicator: "动力电池销量", definition: "当月动力电池销量；单位 GWh" };
const okCand = [{ title: "动力电池销量", summary: "10月，我国动力电池销量为159.3GWh，同比增长28.1%。" }];
assert.strictEqual(sg.detectCandidates(okItem, okCand), null);
const totalItem = { indicator: "动力和储能电池合计产量", definition: "含储能" };
assert.strictEqual(sg.detectCandidates(totalItem, cand), null);
// 非电池行业：只靠通用聚合/排除规则
const pig = { indicator: "能繁母猪存栏", definition: "不含生猪总存栏；月度" };
const pigCand = [{ title: "生猪存栏合计", summary: "全国生猪存栏合计 4.2 亿头" }];
assert(sg.detectCandidates(pig, pigCand));
const solar = { indicator: "光伏组件出口额", definition: "不含硅片；月度" };
const solarCand = [{ title: "光伏产品出口额合计", summary: "光伏产品出口额合计，含硅片" }];
assert(sg.detectCandidates(solar, solarCand));
const fine = { indicator: "能繁母猪存栏", definition: "月度" };
assert.strictEqual(sg.detectCandidates(fine, [{ title: "能繁母猪存栏", summary: "能繁母猪存栏 4040 万头" }]), null);
console.log("ALL PASS test-scope-guard");
