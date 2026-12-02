#!/usr/bin/env node
"use strict";
/**
 * scope-guard — 识别“需求口径”和“来源口径”不一致。
 * 只提示，不自动改需求；不写证据。
 */
function norm(s) { return String(s || "").toLowerCase().replace(/\s+/g, ""); }
function candidateText(c) {
  return [c && c.title, c && c.summary, c && c.snippet].filter(Boolean).join(" ");
}
function suggested(indicator, kind) {
  const base = /储能|合计/.test(String(indicator || "")) ? String(indicator) : "动力和储能电池合计";
  return { indicator: base + (kind || "产量"), definition: "动力+储能合计口径（由口径确认生成）" };
}
function options() {
  return [
    { id: "change", label: "改为来源口径" },
    { id: "keep", label: "保持原口径，继续找" },
    { id: "split", label: "拆成两个指标" },
    { id: "skip", label: "本次跳过" }
  ];
}
function detectCandidates(item, candidates) {
  const reqInd = String((item && item.indicator) || "");
  const reqDef = String((item && (item.definition || item.def)) || "");
  const req = norm(reqInd + " " + reqDef);
  if (!req) return null;
  const list = Array.isArray(candidates) ? candidates : [];
  for (const c of list) {
    const text = candidateText(c);
    const t = norm(text);
    if (!t) continue;
    // 需求“纯动力/不含储能”，来源是“动力+储能合计”
    if (/纯动力|不含储能|不含動力|exstorage/.test(req) &&
        /动力和储能|动力\+储能|含储能|合计产量|合计销量/.test(t) &&
        /产量|销量|装车量/.test(t)) {
      return { mismatch: true, code: "scope_power_vs_total",
        reason: "需求为纯动力电池（不含储能），来源为“动力+储能合计”口径",
        required: reqInd, candidate: { title: c.title || "", url: c.url || "",
          quote: String(c.summary || c.snippet || c.title || "").slice(0, 400) },
        suggested: suggested(reqInd, /销量/.test(req) ? "销量" : "产量"),
        options: options() };
    }
    // 需求“产量”，来源只给“销量/装车量”
    if (/产量/.test(req) && !/销量|装车量/.test(req) &&
        /销量|装车量/.test(t) && !/产量/.test(t)) {
      return { mismatch: true, code: "scope_metric_kind",
        reason: "需求为产量，来源是销量/装车量口径",
        required: reqInd, candidate: { title: c.title || "", url: c.url || "",
          quote: String(c.summary || c.snippet || c.title || "").slice(0, 400) },
        suggested: suggested(reqInd, "产量"),
        options: options() };
    }
    // 需求“累计/当月”与来源不一致
    if (/当月|月度/.test(req) && !/累计/.test(req) && /累计|1-10月|1—10月/.test(t) &&
        !/当月|10月/.test(t)) {
      return { mismatch: true, code: "scope_period",
        reason: "需求为当月数据，来源是累计口径",
        required: reqInd, candidate: { title: c.title || "", url: c.url || "",
          quote: String(c.summary || c.snippet || c.title || "").slice(0, 400) },
        suggested: suggested(reqInd, "产量"),
        options: options() };
    }
  }
  return null;
}
module.exports = { detectCandidates, options };
