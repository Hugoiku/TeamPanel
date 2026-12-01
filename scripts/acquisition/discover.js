#!/usr/bin/env node
"use strict";
/** acquisition/discover — data.request 的自动候选发现层。
 * 只返回候选 URL/标题/摘要；不下载、不写证据。 */
const searchProvider = require("./search-provider");

async function discover(opts) {
  const o = opts || {};
  const query = String(o.query || "").trim();
  if (!query) return { ok: false, code: "bad_query", error: "query required" };
  try {
    const results = await searchProvider.search({
      query, count: o.count || 5, provider: o.provider,
      oriQuestion: o.oriQuestion, mockResults: o.mockResults,
      domains: o.domains, preferredTypes: o.preferredTypes, timeoutMs: o.timeoutMs
    });
    return { ok: true, query, provider: o.provider || process.env.SEARCH_PROVIDER || "deepseek",
      candidates: results.slice(0, o.limit || 5), count: results.length };
  } catch (e) {
    return { ok: false, code: e.code || "search_failed", error: String(e.message || e) };
  }
}

module.exports = { discover };
