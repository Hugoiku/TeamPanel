#!/usr/bin/env node
"use strict";
/**
 * agent-boundaries — Agent 角色与工具/路径/need 的确定性边界。
 * 只做纯判断，不读写 Broker。
 */
const ROLES = ["macro", "industry", "stock", "audit", "legal", "trader", "lead"];
const PRIVILEGED = new Set(["you", "human", "system", "admin"]);
const READ_ONLY = new Set([
  "case.snapshot", "case.needs", "case.plans", "case.work", "knowledge.search", "memory.search",
  "data.preflight", "data.source_health", "data.jobs", "data.acquisition", "data.needs", "report.freshness",
  "knowledge.candidates"
]);
const RESEARCH_TOOLS = new Set(["data.request", "data.collect", "web.site", "web.agent"]);
const LEAD_TOOLS = new Set(["plan.start", "plan.create", "plan.revise", "work.create", "employee.spawn",
  "report.assemble", "task.cancel", "knowledge.commit"]);
const ALL_TOOLS = READ_ONLY.size + RESEARCH_TOOLS.size + LEAD_TOOLS.size + 1; // need.request

function normActor(actor) {
  const s = String(actor || "").trim().toLowerCase();
  if (!s) return "unknown";
  if (PRIVILEGED.has(s)) return s;
  if (s === "lead") return "lead";
  // actor 可能是 loop:<id> / dag-<pid> / agent:macro
  const m = s.match(/(?:^|[:/_-])(macro|industry|stock|audit|legal|trader|lead)(?:$|[@:/_-])/);
  if (m) return m[1];
  const exact = ROLES.find(r => s === r);
  return exact || "unknown";
}
function isPrivileged(role) { return PRIVILEGED.has(role); }

function canUseTool(role, tool) {
  const r = normActor(role);
  if (isPrivileged(r)) return { ok: true, role: r };
  if (r === "unknown") {
    // 未知调用者（如 MCP 未带身份）只允许只读工具
    return READ_ONLY.has(tool) ? { ok: true, role: r } : { ok: false, role: r, reason: "unknown_actor" };
  }
  if (tool === "file.read" || tool === "file.write") return { ok: true, role: r };
  if (READ_ONLY.has(tool) || tool === "need.request" || tool === "knowledge.propose") return { ok: true, role: r };
  if (RESEARCH_TOOLS.has(tool)) {
    if (["macro", "industry", "stock"].indexOf(r) >= 0) return { ok: true, role: r };
    return { ok: false, role: r, reason: "read_only_role" };
  }
  if (LEAD_TOOLS.has(tool)) {
    return r === "lead" ? { ok: true, role: r } : { ok: false, role: r, reason: "lead_only" };
  }
  return { ok: false, role: r, reason: "unknown_tool" };
}

function rolePatterns(role) {
  const r = normActor(role);
  const map = {
    macro: ["research/macro.md", "research/macro.json", "research/macro/", "reports/sections/macro.md", "drafts/macro/", "evidence/sources.jsonl"],
    industry: ["research/industry.md", "research/industry.json", "research/industry/", "research/cases/",
      "reports/sampling.json", "reports/sections/industry.md", "drafts/industry/", "evidence/sources.jsonl"],
    stock: ["research/stock.md", "research/stock.json", "research/stock/", "research/valuation.json",
      "research/financials.json", "research/catalysts.json", "research/investment-model.json",
      "reports/sections/stock.md", "drafts/stock/", "evidence/sources.jsonl"],
    audit: ["review/audit.md", "review/audit.json", "review/audit/", "drafts/audit/"],
    legal: ["review/legal.md", "review/legal.json", "review/legal/", "drafts/legal/"],
    trader: ["trade/", "drafts/trader/"],
    lead: ["reports/lead.md", "reports/lead/", "research/lead.md", "research/lead/",
      "reports/sections/lead.md", "drafts/lead/", "plan/"]
  };
  return map[r] || [];
}
function canWritePath(role, rel) {
  const r = normActor(role);
  if (isPrivileged(r)) return { ok: true, role: r };
  const p = String(rel || "").replace(/\\/g, "/").replace(/^\.\//, "");
  if (!p || p.startsWith("/") || p.split("/").indexOf("..") >= 0) return { ok: false, role: r, reason: "bad_path" };
  if (p.startsWith("drafts/")) {
    return p.startsWith("drafts/" + r + "/") ? { ok: true, role: r } : { ok: false, role: r, reason: "draft_owner" };
  }
  const allowed = rolePatterns(r);
  const ok = allowed.some(x => x.endsWith("/") ? p.startsWith(x) : (p === x || p.startsWith(x + ".")));
  return { ok, role: r, reason: ok ? "" : "path_not_allowed" };
}

function canSpawnSubagent(actor, childAgent) {
  const r = normActor(actor), c = normActor(childAgent);
  if (isPrivileged(r) || r === "lead") return { ok: true, role: r, child: c };
  const allow = {
    macro: ["macro"],
    industry: ["industry", "macro", "stock"],
    stock: ["stock", "industry", "macro"]
  };
  const list = allow[r] || [];
  return list.indexOf(c) >= 0 ? { ok: true, role: r, child: c } : { ok: false, role: r, child: c, reason: "subagent_not_allowed" };
}
function canModifyNeed(actor, need) {
  const r = normActor(actor);
  if (isPrivileged(r) || r === "lead") return { ok: true, role: r };
  if (!need) return { ok: false, role: r, reason: "no_need" };
  return String(need.agent || "") === r ? { ok: true, role: r } : { ok: false, role: r, reason: "need_owner" };
}
module.exports = { ROLES, normActor, isPrivileged, canUseTool, canWritePath, canModifyNeed, canSpawnSubagent, rolePatterns };
