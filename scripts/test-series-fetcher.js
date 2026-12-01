#!/usr/bin/env node
"use strict";
const assert = require("assert");
const sf = require("./acquisition/series-fetcher");
assert.deepStrictEqual(sf.expandDatePath("https://x/{YYYYMM}.xlsx", "202601", "202603"), [
  "https://x/202601.xlsx", "https://x/202602.xlsx", "https://x/202603.xlsx"
]);
(async () => {
  const pagesByNo = {
    1: { ok: true, records: [{ period: "2026-01", value: 1 }], next: { cursor: "c2" } },
    2: { ok: true, records: [{ period: "2026-02", value: 2 }], next: { cursor: "c3" } },
    3: { ok: true, records: [{ period: "2026-02", value: 2 }, { period: "2026-03", value: 3 }], next: null }
  };
  const out = await sf.fetchSeries({ pagination: { type: "cursor", cursor: "c1" }, maxPages: 10,
    fetchPage: req => pagesByNo[String(req.cursor).replace("c", "")] || { ok: false, error: "stop" },
    expectedPeriods: ["2026-01", "2026-02", "2026-03", "2026-04"] });
  assert.strictEqual(out.pagesFetched, 3);
  assert.strictEqual(out.records.rows.length, 3);
  assert.strictEqual(out.records.deduped, 1);
  assert.strictEqual(out.records.gaps[0], "2026-04");
  const pageOut = await sf.fetchSeries({ pagination: { type: "page", start: 1 }, maxPages: 3,
    fetchPage: req => req.page <= 2 ? { ok: true, records: [{ period: "2026-0" + req.page, value: req.page }] } : { ok: true, records: [] } });
  assert.strictEqual(pageOut.pagesFetched, 3);
  console.log("ALL PASS test-series-fetcher");
})();
