#!/usr/bin/env node
"use strict";
/**
 * coverage — 用需求 range 计算期数覆盖；不把“一条记录”当完整序列。
 */
const dt = require("../datatask");

function minCoverageFor(item, freq) {
  if (item && item.acceptance && Number(item.acceptance.minCoverage) > 0) return Number(item.acceptance.minCoverage);
  if (freq === "daily") return 0.98;
  if (freq === "monthly") return 0.95;
  if (freq === "quarterly") return 1;
  return 1;
}
function expectedKeys(item) {
  const r = dt.parseRange(item && item.range);
  const freq = dt.inferFrequency(item);
  if (!r) {
    const s = String((item && item.range) || "").trim();
    const mm = s.match(/^(\d{4})[-/](\d{1,2})$/);
    if (mm && (freq === "monthly" || freq === "daily")) return [mm[1] + "-" + String(mm[2]).padStart(2, "0")];
    const yy = s.match(/^(\d{4})$/);
    if (yy) return [yy[1]];
    return [];
  }
  const out = [];
  if (freq === "monthly") {
    let y = r.start.getFullYear(), m = r.start.getMonth() + 1;
    const ey = r.end.getFullYear(), em = r.end.getMonth() + 1;
    while ((y < ey || (y === ey && m <= em)) && out.length < 300) {
      out.push(y + "-" + String(m).padStart(2, "0"));
      m++; if (m > 12) { m = 1; y++; }
    }
  } else if (freq === "quarterly") {
    let y = r.start.getFullYear(), q = Math.floor(r.start.getMonth() / 3) + 1;
    const ey = r.end.getFullYear(), eq = Math.floor(r.end.getMonth() / 3) + 1;
    while ((y < ey || (y === ey && q <= eq)) && out.length < 120) {
      out.push(y + "-Q" + q);
      q++; if (q > 4) { q = 1; y++; }
    }
  } else if (freq === "annual") {
    for (let y = r.start.getFullYear(); y <= r.end.getFullYear() && out.length < 80; y++) out.push(String(y));
  }
  return out;
}
function check(item, records) {
  const freq = dt.inferFrequency(item);
  const expected = dt.expectedPeriods(item).expected || expectedKeys(item).length || 1;
  const rows = Array.isArray(records) ? records : [];
  const gotMap = {};
  rows.forEach(r => {
    const key = dt.periodKey(r && (r.period !== undefined ? r.period : r.date), freq);
    if (key) gotMap[key] = true;
  });
  const got = Object.keys(gotMap).length;
  const keys = expectedKeys(item);
  const missing = keys.filter(k => !gotMap[k]);
  const coverage = expected > 0 ? Math.min(1, got / expected) : (got ? 1 : 0);
  const minCoverage = minCoverageFor(item, freq);
  const ok = expected <= 1 ? got >= 1 : coverage >= minCoverage;
  return { ok, freq, expected, got, coverage, minCoverage, missing,
    reason: ok ? "" : "覆盖不足：" + got + "/" + expected + "（" + Math.round(coverage * 100) + "%）" };
}
module.exports = { check, expectedKeys, minCoverageFor };
