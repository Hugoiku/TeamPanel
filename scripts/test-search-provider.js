#!/usr/bin/env node
"use strict";
const assert = require("assert");
const sp = require("./acquisition/search-provider");
const raw = [
  { url: "https://example.com/b", title: "B", authority: 1, rerank_score: 0.5, site_name: "Example" },
  { url: "https://nfra.gov.cn/a.xls", title: "监管指标", authority: 4, rerank_score: 2.4, site_name: "NFRA", date: "2026-11-20" },
  { url: "https://example.com/b", title: "B duplicate", authority: 1, rerank_score: 0.5 },
  { url: "javascript:alert(1)", title: "bad" },
  { url: "https://example.com/c.pdf", title: "C", authority: 2, rerank_score: 1.0 }
];
const ranked = sp.rankCandidates(raw, { domains: ["nfra.gov.cn"], preferredTypes: ["xls", "pdf"] });
assert.strictEqual(ranked.length, 3, "dedupe/filter failed");
assert.strictEqual(ranked[0].url, "https://nfra.gov.cn/a.xls", "official/type candidate should rank first");
assert.strictEqual(ranked[0].type, "xls");
assert.ok(ranked[0].rank > ranked[1].rank);
const norm = sp.normalizeDeepSeek({ results: [{ url: "https://x.test/a", title: "A", site_name: "X", rerank_score: 2.1 }] });
assert.strictEqual(norm[0].siteName, "X");
assert.strictEqual(norm[0].rerankScore, 2.1);
(async () => {
  const mock = await sp.search({ provider: "mock", query: "不良率", mockResults: raw, domains: ["nfra.gov.cn"], preferredTypes: ["xls"] });
  assert.strictEqual(mock[0].url, "https://nfra.gov.cn/a.xls");
  await assert.rejects(sp.search({ provider: "deepseek", query: "x", apiKey: "" }), e => e.code === "needs_credential");
  console.log("ALL PASS test-search-provider");
})();
