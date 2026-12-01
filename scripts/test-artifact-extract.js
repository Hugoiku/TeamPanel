#!/usr/bin/env node
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const ROOT = path.resolve(__dirname, "..");
const dir = path.join(ROOT, "runtime/test-tmp/artifact-extract");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "a.csv"), "指标,2026Q3\n不良贷款率,0.85%\n");
fs.writeFileSync(path.join(dir, "a.txt"), "2026Q3 商业银行不良贷款率为 0.85%。");
fs.writeFileSync(path.join(dir, "a.json"), JSON.stringify({ "指标": "不良贷款率", "2026Q3": 0.85 }));
const PY = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
const py = spawnSync(PY, ["-c", "from openpyxl import Workbook; w=Workbook(); s=w.active; s.append(['指标','2026Q3']); s.append(['不良贷款率',0.85]); w.save(r'" + dir + "/a.xlsx')"]);
if (py.status !== 0) throw new Error(String(py.stderr));
const ae = require("./acquisition/artifact-extractor");
for (const f of ["a.csv", "a.xlsx", "a.txt", "a.json"]) {
  const out = ae.extract({ file: path.join(dir, f), metric: "不良贷款率", period: "2026Q3" });
  assert.strictEqual(out.ok, true, f + " " + JSON.stringify(out));
  assert.ok(out.records.length, f + " no records " + JSON.stringify(out));
  assert.strictEqual(out.records[0].value, 0.85, f + " " + JSON.stringify(out.records[0]));
}
console.log("ALL PASS test-artifact-extract");
