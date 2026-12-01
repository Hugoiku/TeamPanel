#!/usr/bin/env node
"use strict";
const assert = require("assert");
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const PY = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
const html = `<!doctype html><html><body><table>
<tr><td></td><td>单位：亿元、%</td></tr>
<tr><td rowspan="2">项目 机构</td><td colspan="2">总资产</td><td colspan="2">总负债</td><td rowspan="2">不良贷款余额</td><td rowspan="2">不良贷款率</td></tr>
<tr><td>余额</td><td>比年初增长率</td><td>余额</td><td>比年初增长率</td></tr>
<tr><td>银行业金融机构合计</td><td>71058.37</td><td>6.74%</td><td>67047.48</td><td>6.27%</td><td>412.57</td><td>0.85%</td></tr>
</table></body></html>`;
const f = path.join(ROOT, "runtime/test-tmp/table-extract-fixture.html");
fs.mkdirSync(path.dirname(f), { recursive: true });
fs.writeFileSync(f, html);
const r = spawnSync(PY, [path.join(ROOT, "scripts/acquisition/table_extract.py"), "--html", f, "--metric", "不良贷款率", "--period", "2026-09"], { encoding: "utf8" });
let d = null; try { d = JSON.parse(String(r.stdout || "").trim()); } catch (e) {}
assert(d && d.ok, String(r.stderr || r.stdout).slice(0, 500));
assert.strictEqual(d.records.length, 1);
assert.strictEqual(d.records[0].value, 0.85);
assert.strictEqual(d.records[0].unit, "%");
assert.strictEqual(d.records[0].label, "银行业金融机构合计");
console.log("ALL PASS test-table-extract");
