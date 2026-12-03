#!/usr/bin/env node
"use strict";
/**
 * data-needs — 从研究任务文本中识别数据需求（确定性部分）。
 * 只识别指标目录内可解析的指标；未知指标留给后续语义层/人工。
 */
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
function norm(s) { return String(s || "").toLowerCase().replace(/\s+/g, "").replace(/[，。；、：:,.]/g, ""); }
function loadMetrics() {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, "config/data/metrics.json"), "utf8")).metrics || []; }
  catch (e) { return []; }
}
function parseRange(s) {
  const t = String(s || "");
  let m = t.match(/(\d{4})-\d{2}-\d{2}\s*(?:\.\.|至|~|～|到|-)\s*(\d{4})-\d{2}-\d{2}/);
  if (m) return m[0].replace(/\s+/g, "");
  m = t.match(/(\d{4})-\d{2}\s*(?:\.\.|至|~|～|到|-)\s*(\d{4})-\d{2}/);
  if (m) return m[0].replace(/\s+/g, "");
  m = t.match(/(\d{4})年\s*(\d{1,2})?\s*(?:月)?\s*(?:至|~|～|到|-)\s*(\d{4})年\s*(\d{1,2})?\s*(?:月)?/);
  if (m) {
    const a = m[1] + "-" + String(m[2] || "1").padStart(2, "0");
    const b = m[3] + "-" + String(m[4] || "12").padStart(2, "0");
    return a + ".." + b;
  }
  m = t.match(/(\d{4})年\s*(\d{1,2})\s*(?:月)?\s*(?:至|~|～|到|-)\s*(\d{1,2})\s*月/);
  if (m) return m[1] + "-" + String(m[2]).padStart(2, "0") + ".." + m[1] + "-" + String(m[3]).padStart(2, "0");
  m = t.match(/(\d{4})年\s*(\d{1,2})\s*月/);
  if (m) return m[1] + "-" + String(m[2]).padStart(2, "0");
  m = t.match(/(\d{4})\s*[-/]\s*Q([1-4])/i);
  if (m) return m[1] + "-Q" + m[2];
  return "";
}
function inferFrequency(m, text) {
  const f = String(m.frequency || "").toLowerCase();
  if (/日|daily/.test(f)) return "日";
  if (/周/.test(f)) return "周";
  if (/月|month/.test(f)) return "月";
  if (/季|quarter/.test(f)) return "季";
  if (/年|annual/.test(f)) return "年";
  const t = String(text || "");
  if (/当月|本月|月度|每月/.test(t)) return "月";
  if (/季度|Q[1-4]/.test(t)) return "季";
  if (/年度|全年/.test(t)) return "年";
  return "";
}
function extractFromText(text, metrics) {
  const raw = String(text || "");
  const t = norm(raw);
  const list = Array.isArray(metrics) ? metrics : loadMetrics();
  const range = parseRange(raw);
  const found = [];
  for (const m of list) {
    const names = [m.name].concat(m.aliases || []);
    const hit = names.find(n => { const nn = norm(n); return nn && nn.length >= 2 && t.indexOf(nn) >= 0; });
    if (!hit) continue;
    found.push({ metricId: m.id, name: m.name, matched: hit,
      definition: m.definition || m.desc || "", unit: m.unit || "",
      frequency: inferFrequency(m, raw), range: range || "latest",
      confidence: hit === m.name ? 0.95 : 0.85 });
  }
  // 去重：同 metric 只留最高 confidence
  const by = {};
  found.forEach(x => { if (!by[x.metricId] || x.confidence > by[x.metricId].confidence) by[x.metricId] = x; });
  const needs = Object.keys(by).map(k => by[k]).sort((a, b) => b.confidence - a.confidence);
  return { ok: true, text: raw.slice(0, 2000), range, count: needs.length, needs,
    unresolved: needs.length ? [] : (raw.trim() ? ["未匹配到指标目录中的指标"] : []) };
}
module.exports = { extractFromText, parseRange, inferFrequency, loadMetrics };
if (require.main === module) {
  const i = process.argv.indexOf("--task");
  const text = i >= 0 ? (process.argv[i + 1] || "") : process.argv.slice(2).join(" ");
  console.log(JSON.stringify(extractFromText(text), null, 2));
}
