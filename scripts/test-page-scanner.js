#!/usr/bin/env node
"use strict";
const assert = require("assert");
const scanner = require("./acquisition/page-scanner");
const path = require("path");
const out = scanner.scan({ htmlPath: path.join(__dirname, "../runtime/test-tmp/page-scan-fixture.html") });
assert.strictEqual(out.ok, true);
assert.ok(out.title.includes("2026Q3"));
assert.ok(out.links.some(x => x.type === "xls" && x.download));
assert.strictEqual(out.tables[0].headers[0], "指标");
assert.strictEqual(out.tables[0].sampleRows[0][0], "不良贷款率");
assert.ok(out.xhrHints.some(x => x.includes("/api/metrics")));
console.log("ALL PASS test-page-scanner");
