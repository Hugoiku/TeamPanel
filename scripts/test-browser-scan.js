#!/usr/bin/env node
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const os = require("os");
const bs = require("./acquisition/browser-scan");
const te = require("./acquisition/table-extractor");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "browser-scan-"));
fs.writeFileSync(path.join(dir, "index.json"), JSON.stringify([
  { file: "xhr-001.json", url: "https://example.test/data", status: 200 }
]));
fs.writeFileSync(path.join(dir, "xhr-001.json"), JSON.stringify({ data: { docClob:
  "<table><tr><td>指标</td><td>不良贷款率</td></tr><tr><td>合计</td><td>0.85%</td></tr></table>" } }));
const out = bs.readCaptures(dir);
assert.strictEqual(out.captures.length, 1);
assert.strictEqual(out.htmlDocs.length, 1);
const ex = te.extract({ html: out.htmlDocs[0].html, metric: "不良贷款率", period: "2026Q3" });
assert.strictEqual(ex.ok, true);
assert.strictEqual(ex.records[0].value, 0.85);
console.log("ALL PASS test-browser-scan");
