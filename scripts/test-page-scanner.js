#!/usr/bin/env node
"use strict";
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const scanner = require("./acquisition/page-scanner");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "page-scan-"));
const f = path.join(dir, "fixture.html");
fs.writeFileSync(f, `<!doctype html><html><head><title>2026Q3 商业银行主要监管指标</title><script>
fetch('/api/metrics?year=2026')
</script></head><body>
<a href="/files/2026q3.xls">2026年商业银行主要监管指标表</a>
<a href="/files/2025q3.xls">2025年数据</a>
<a href="javascript:void(0)">打印</a>
<form action="/download" method="post"><input name="id" value="12"><input type="submit"></form>
<table><caption>表7 商业银行主要监管指标</caption><tr><th>指标</th><th>2026Q3</th></tr><tr><td>不良贷款率</td><td>1.52</td></tr></table>
</body></html>`);
const out = scanner.scan({ htmlPath: f });
assert.strictEqual(out.ok, true);
assert.ok(out.title.includes("2026Q3"));
assert.ok(out.links.some(x => x.type === "xls" && x.download));
assert.strictEqual(out.tables[0].headers[0], "指标");
assert.strictEqual(out.tables[0].sampleRows[0][0], "不良贷款率");
assert.ok(out.xhrHints.some(x => x.includes("/api/metrics")));
console.log("ALL PASS test-page-scanner");
