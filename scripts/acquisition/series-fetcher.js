#!/usr/bin/env node
"use strict";
/**
 * series-fetcher — 连续数据分页执行器。
 * 分页模式由调用方识别一次；这里只负责循环、去重、停止条件。
 */
function expandDatePath(pattern, from, to, step) {
  const out = [];
  const s = String(from || "").replace(/[^0-9]/g, "");
  const e = String(to || "").replace(/[^0-9]/g, "");
  if (s.length < 6 || e.length < 6) return out;
  let y = parseInt(s.slice(0, 4), 10), m = parseInt(s.slice(4, 6), 10);
  const ey = parseInt(e.slice(0, 4), 10), em = parseInt(e.slice(4, 6), 10);
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard++ < 240) {
    out.push(String(pattern).replace(/\{YYYY\}/g, String(y)).replace(/\{MM\}/g, String(m).padStart(2, "0")).replace(/\{YYYYMM\}/g, String(y) + String(m).padStart(2, "0")));
    m += step || 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

async function fetchSeries(opts) {
  const o = opts || {};
  const pg = o.pagination || { type: "page", param: "page", start: 1 };
  const maxPages = Math.max(1, Math.min(200, Number(o.maxPages || 60)));
  const pages = [], errors = [];
  let page = pg.start || 1, offset = pg.startOffset || 0, cursor = pg.cursor || "";
  const seen = new Set();
  for (let i = 0; i < maxPages; i++) {
    let req;
    if (pg.type === "page") req = { page };
    else if (pg.type === "offset") req = { offset };
    else if (pg.type === "cursor") req = { cursor };
    else if (pg.type === "nextLink") req = { cursor };
    else req = { page };
    const key = JSON.stringify(req);
    if (seen.has(key)) { errors.push("重复请求 " + key); break; }
    seen.add(key);
    let r;
    try { r = await o.fetchPage(req); } catch (e) { errors.push(String(e && e.message || e)); break; }
    if (!r || r.ok === false) { errors.push(String((r && r.error) || "page failed")); break; }
    const records = Array.isArray(r.records) ? r.records : [];
    pages.push({ req, records, next: r.next || null, raw: r.raw || null });
    if (!records.length) break;
    if (o.shouldStop && o.shouldStop(r, pages)) break;
    if (pg.type === "page") page += 1;
    else if (pg.type === "offset") offset += Number(pg.step || records.length || 1);
    else if (pg.type === "cursor") { cursor = r.next && (r.next.cursor || r.next); if (!cursor) break; }
    else if (pg.type === "nextLink") { cursor = r.next && (r.next.url || r.next); if (!cursor) break; }
  }
  return { pages, errors, pagesFetched: pages.length, records: mergeSeries(pages, o) };
}

function mergeSeries(pages, opts) {
  const o = opts || {};
  const by = {};
  let total = 0;
  (pages || []).forEach(p => (p.records || []).forEach(r => {
    const key = String(r && (r.period !== undefined ? r.period : r.date) || JSON.stringify(r));
    total += 1;
    if (!by[key]) by[key] = r;
  }));
  const rows = Object.keys(by).sort((a, b) => String(a).localeCompare(String(b))).map(k => by[k]);
  const expected = Array.isArray(o.expectedPeriods) ? o.expectedPeriods.length : 0;
  const gaps = Array.isArray(o.expectedPeriods) ? o.expectedPeriods.filter(p => !rows.some(r => String(r.period) === String(p))) : [];
  return { rows, total, deduped: total - rows.length, coverage: expected ? Math.round((expected - gaps.length) / expected * 100) : (rows.length ? 100 : 0), gaps };
}

module.exports = { fetchSeries, mergeSeries, expandDatePath };
