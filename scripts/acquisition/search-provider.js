#!/usr/bin/env node
"use strict";
/**
 * search-provider — 候选网页发现层。
 * 生产：DeepSeek Search API；测试：mock。返回结构化候选，不返回 HTML/正文。
 */
const DEFAULT_BASE = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com";

function rankCandidates(list, opts) {
  const o = opts || {};
  const domains = (o.domains || []).map(x => String(x).toLowerCase());
  const types = (o.preferredTypes || []).map(x => String(x).toLowerCase());
  const seen = new Set();
  return (Array.isArray(list) ? list : [])
    .filter(x => x && /^https?:\/\//i.test(String(x.url || "")))
    .filter(x => { const u = String(x.url); if (seen.has(u)) return false; seen.add(u); return true; })
    .map(x => {
      const url = String(x.url);
      let host = ""; try { host = new URL(url).hostname.replace(/^www\./, ""); } catch (e) {}
      const domainHit = domains.some(d => host === d || host.endsWith("." + d)) ? 1 : 0;
      const type = String(x.type || url.split(/[?#]/)[0].split(".").pop() || "").toLowerCase();
      const typeHit = types.indexOf(type) >= 0 ? 1 : 0;
      const authority = Number(x.authority || 0);
      const rerank = Number(x.rerankScore || x.rerank_score || 0);
      const date = String(x.date || "");
      const rank = (domainHit * 2) + typeHit + (authority * 0.4) + (rerank * 0.3) + (date ? 0.1 : 0);
      return { url, title: String(x.title || "").slice(0, 200), snippet: String(x.snippet || "").slice(0, 300),
        summary: String(x.summary || "").slice(0, 800), siteName: x.siteName || x.site_name || "",
        date, authority, rerankScore: rerank, type, rank: Number(rank.toFixed(3)) };
    })
    .sort((a, b) => b.rank - a.rank);
}

function normalizeDeepSeek(payload) {
  const results = (payload && (payload.results || (payload.data && payload.data.results))) || [];
  return results.map(x => ({
    url: x.url, title: x.title, snippet: x.snippet, summary: x.summary,
    siteName: x.site_name, date: x.date, authority: x.authority, rerankScore: x.rerank_score
  }));
}

async function deepseekSearch(opts) {
  const key = process.env.DEEPSEEK_API_KEY || opts.apiKey || "";
  if (!key) {
    const e = new Error("DEEPSEEK_API_KEY missing");
    e.code = "needs_credential";
    throw e;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs || 20000);
  try {
    const r = await fetch((opts.baseUrl || DEFAULT_BASE) + "/v1/tools/search", {
      method: "POST", signal: controller.signal,
      headers: { authorization: "Bearer " + key, "content-type": "application/json" },
      body: JSON.stringify({ query: opts.query, count: opts.count || 10,
        ori_question: opts.oriQuestion || undefined, need_content: false })
    });
    const text = await r.text();
    let j = null; try { j = JSON.parse(text); } catch (e) {}
    if (!r.ok) {
      const e = new Error("search http " + r.status + ": " + String((j && j.error && (j.error.message || j.error)) || text).slice(0, 300));
      e.code = r.status === 429 ? "rate_limited" : (r.status === 402 ? "needs_payment" : "search_failed");
      throw e;
    }
    return normalizeDeepSeek(j || {});
  } finally { clearTimeout(timer); }
}

async function search(opts) {
  const o = Object.assign({ provider: process.env.SEARCH_PROVIDER || "deepseek", count: 10 }, opts || {});
  if (!String(o.query || "").trim()) throw new Error("query required");
  let raw;
  if (o.provider === "mock") raw = o.mockResults || [];
  else raw = await deepseekSearch(o);
  return rankCandidates(raw, o);
}

module.exports = { search, rankCandidates, normalizeDeepSeek };

if (require.main === module) {
  const args = process.argv.slice(2);
  const get = (k, d) => { const i = args.indexOf("--" + k); return i >= 0 ? args[i + 1] : d; };
  search({ query: get("query", ""), count: parseInt(get("count", "5"), 10),
    provider: get("provider", process.env.SEARCH_PROVIDER || "deepseek") })
    .then(r => console.log(JSON.stringify({ ok: true, results: r }, null, 2)))
    .catch(e => { console.log(JSON.stringify({ ok: false, code: e.code || "", error: String(e.message || e) })); process.exit(1); });
}
