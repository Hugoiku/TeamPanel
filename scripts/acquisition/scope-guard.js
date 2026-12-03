#!/usr/bin/env node
"use strict";
/**
 * scope-guard — 通用口径守卫。
 * 不写死行业词；从指标/来源文本中抽取：排除项、聚合层级、期间、指标类型、单位。
 * 行业词通过 item.scope / 来源 scope 或配置提供，代码只做结构比较。
 */
const fs = require("fs");
const path = require("path");
const LEXICON_FILE = path.resolve(__dirname, "../../config/acquisition/scope-lexicon.json");
const DEFAULT_LEXICON = {
  aggregation: { total: ["合计", "总计", "累计", "总体", "全部", "总和"], part: ["其中", "单项", "分项", "细分", "结构"] },
  period: { cumulative: ["累计", "年初至今"], month: ["当月", "本月", "单月"] },
  kinds: ["产量", "销量", "装车量", "装机量", "价格", "库存", "存栏", "出栏", "投资", "出口", "进口", "收入", "利润", "成本", "产能", "开工率", "良率", "渗透率", "库销比"],
  excludePrefixes: ["不含", "不包括", "剔除", "扣除"]
};
function lexicon() {
  try { return Object.assign({}, DEFAULT_LEXICON, JSON.parse(fs.readFileSync(LEXICON_FILE, "utf8"))); }
  catch (e) { return DEFAULT_LEXICON; }
}
function termsRe(list) {
  const xs = (Array.isArray(list) ? list : []).map(x => String(x).replace(/[.*+?^$()|[\]\\]/g, "\\$&")).filter(Boolean);
  return xs.length ? new RegExp("(?:" + xs.join("|") + ")") : null;
}
function currentRules() {
  try { return require("../knowledge-loop").scopeRules() || []; } catch (e) { return []; }
}
function norm(s) { return String(s || "").toLowerCase().replace(/\s+/g, ""); }
function parseScope(text, explicit) {
  const raw = String(text || "");
  const t = norm(raw);
  const lex = lexicon();
  const scope = Object.assign({ exclude: [], include: [], aggregation: "", period: "", kind: "", unit: "" }, explicit || {});
  if (!scope.exclude.length) {
    const prefixes = (lex.excludePrefixes || DEFAULT_LEXICON.excludePrefixes).join("|");
    const re = new RegExp("(?:" + prefixes + ")([^，。；;、\\s]{1,20})", "g");
    let m;
    while ((m = re.exec(raw))) scope.exclude.push(m[1]);
  }
  if (!scope.aggregation) {
    if ((termsRe(lex.aggregation && lex.aggregation.total) || /合计|总计/).test(t)) scope.aggregation = "total";
    else if ((termsRe(lex.aggregation && lex.aggregation.part) || /其中|分项/).test(t)) scope.aggregation = "part";
    else scope.aggregation = "single";
  }
  if (!scope.period) {
    if ((termsRe(lex.period && lex.period.cumulative) || /累计/).test(t) || /\d{1,2}[-—]\d{1,2}月|前\d+月/.test(t)) scope.period = "cumulative";
    else if ((termsRe(lex.period && lex.period.month) || /当月/).test(t) || /\d{4}年\d{1,2}月/.test(t)) scope.period = "month";
  }
  if (!scope.kind) {
    scope.kind = (lex.kinds || []).find(k => t.indexOf(k) >= 0) || "";
  }
  if (!scope.unit) {
    const m = t.match(/单位[:：]?([a-z%\u4e00-\u9fa5]+)/);
    if (m) scope.unit = m[1];
  }
  return scope;
}
function candidateText(c) { return [c && c.title, c && c.summary, c && c.snippet].filter(Boolean).join(" "); }
function options() {
  return [
    { id: "change", label: "改为来源口径" },
    { id: "keep", label: "保持原口径，继续找" },
    { id: "split", label: "拆成两个指标" },
    { id: "skip", label: "本次跳过" }
  ];
}
function suggested(cand, scope, req) {
  let title = String((cand && cand.title) || "").replace(/\s*[-_|].*$/, "").trim().slice(0, 80);
  if (title && scope.aggregation === "total" && !/合计|总计/.test(title)) title += "（合计）";
  return { indicator: title || (req.kind ? "来源" + req.kind : "来源口径"),
    definition: "来源口径：聚合=" + (scope.aggregation || "未知") + "；期间=" + (scope.period || "未知") +
      (scope.kind ? "；类型=" + scope.kind : "") };
}
function detectCandidates(item, candidates) {
  const learnedRules = currentRules();
  const reqText = String((item && item.indicator) || "") + " " + String((item && (item.definition || item.def)) || "");
  const req = parseScope(reqText, item && item.scope);
  if (!reqText.trim()) return null;
  const list = Array.isArray(candidates) ? candidates : [];
  for (const c of list) {
    const text = candidateText(c);
    if (!text) continue;
    const cand = parseScope(text, c && c.scope);
    const issues = [];
    // 已提交的口径规则：同指标命中后，按规则检查来源
    for (const rule of learnedRules) {
      const p = rule.rule || {};
      if (p.indicator && norm(reqText).indexOf(norm(p.indicator)) < 0) continue;
      const reqRule = p.required || {};
      for (const ex of reqRule.exclude || []) if (norm(text).indexOf(norm(ex)) >= 0) issues.push("已学习口径排除项：" + ex);
      if (reqRule.aggregation === "single" && cand.aggregation === "total") issues.push("已学习口径：需求单项，来源合计");
      if (reqRule.aggregation === "total" && cand.aggregation === "part") issues.push("已学习口径：需求合计，来源分项");
    }
    for (const ex of req.exclude) {
      if (ex && norm(text).indexOf(norm(ex)) >= 0) issues.push("来源包含需求排除项：" + ex);
    }
    if (req.aggregation === "single" && cand.aggregation === "total") issues.push("需求为单项，来源为合计口径");
    if (req.aggregation === "total" && cand.aggregation === "part") issues.push("需求为合计，来源为其中/分项口径");
    if (req.period === "month" && cand.period === "cumulative") issues.push("需求为当月，来源为累计口径");
    if (req.kind && cand.kind && req.kind !== cand.kind) issues.push("指标类型不一致：" + req.kind + " vs " + cand.kind);
    if (issues.length) {
      return { mismatch: true, code: "scope_mismatch", reason: issues.join("；"),
        required: req, candidate: { title: c.title || "", url: c.url || "",
          quote: String(c.summary || c.snippet || c.title || "").slice(0, 400), scope: cand },
        suggested: suggested(c, cand, req), options: options() };
    }
  }
  return null;
}
module.exports = { detectCandidates, parseScope, options };
