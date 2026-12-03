#!/usr/bin/env node
"use strict";
/**
 * agent-boundaries — Agent 角色与工具/路径/need 的确定性边界。
 * 只做纯判断，不读写 Broker。
 */
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const PRIVILEGED = new Set(["you", "human", "system", "admin"]);
const READ_ONLY = new Set([
  "case.snapshot", "case.needs", "case.plans", "case.work", "knowledge.search", "memory.search",
  "data.preflight", "data.source_health", "data.jobs", "data.acquisition", "data.needs", "report.freshness",
  "knowledge.candidates"
]);
const RESEARCH_TOOLS = new Set(["data.request", "data.collect", "web.site", "web.agent"]);
const LEAD_TOOLS = new Set(["plan.start", "plan.create", "plan.revise", "work.create", "employee.spawn",
  "report.assemble", "task.cancel", "knowledge.commit"]);
const SAFE_WRITE_PREFIXES = ["research/", "review/", "trade/", "reports/sections/", "evidence/", "drafts/", "plan/"];
const DEFAULT_POLICY = {
  roles: {
    macro: { writePatterns: ["research/macro.md", "research/macro.json", "research/macro/", "reports/sections/macro.md", "evidence/sources.jsonl"], tools: ["data.request", "data.collect", "web.site", "web.agent"], subagents: ["macro"] },
    industry: { writePatterns: ["research/industry.md", "research/industry.json", "research/industry/", "research/cases/", "reports/sampling.json", "reports/sections/industry.md", "evidence/sources.jsonl"], tools: ["data.request", "data.collect", "web.site", "web.agent"], subagents: ["industry", "macro", "stock"] },
    stock: { writePatterns: ["research/stock.md", "research/stock.json", "research/stock/", "research/valuation.json", "research/financials.json", "research/catalysts.json", "research/investment-model.json", "reports/sections/stock.md", "evidence/sources.jsonl"], tools: ["data.request", "data.collect", "web.site", "web.agent"], subagents: ["stock", "industry", "macro"] },
    audit: { writePatterns: ["review/audit.md", "review/audit.json", "review/audit/"], tools: [], subagents: [] },
    legal: { writePatterns: ["review/legal.md", "review/legal.json", "review/legal/"], tools: [], subagents: [] },
    trader: { writePatterns: ["trade/"], tools: [], subagents: [] },
    lead: { writePatterns: ["reports/lead.md", "reports/lead/", "research/lead.md", "research/lead/", "reports/sections/lead.md", "plan/"], tools: [], subagents: ["macro", "industry", "stock", "audit", "legal", "trader"] }
  }
};
function safePattern(p) {
  const s = String(p || "").replace(/\\/g, "/").replace(/^\.\//, "");
  if (!s || s.startsWith("/") || s.split("/").indexOf("..") >= 0) return false;
  return SAFE_WRITE_PREFIXES.some(x => s === x || s.startsWith(x));
}
function loadPolicy() {
  let cfg = null;
  try { cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "config/agent-policy.json"), "utf8")); } catch (e) {}
  const roles = (cfg && cfg.roles && typeof cfg.roles === "object") ? cfg.roles : DEFAULT_POLICY.roles;
  const out = {};
  for (const [id, raw] of Object.entries(roles)) {
    if (!/^[a-z][a-z0-9_-]{1,31}$/.test(id) || PRIVILEGED.has(id)) continue;
    out[id] = {
      writePatterns: (Array.isArray(raw.writePatterns) ? raw.writePatterns : []).filter(safePattern),
      tools: (Array.isArray(raw.tools) ? raw.tools : []).filter(t => RESEARCH_TOOLS.has(t)),
      subagents: (Array.isArray(raw.subagents) ? raw.subagents : []).filter(x => /^[a-z][a-z0-9_-]{1,31}$/.test(String(x)))
    };
  }
  if (!out.lead) out.lead = Object.assign({}, DEFAULT_POLICY.roles.lead);
  return out;
}
const POLICY = loadPolicy();
const ROLES = Object.keys(POLICY);
const ROLE_RE = new RegExp("(?:^|[:/_-])(" + ROLES.map(r => String(r).replace(/[^a-z0-9_-]/g, "")).join("|") + ")(?:$|[@:/_-])");

function normActor(actor) {
  const s = String(actor || "").trim().toLowerCase();
  if (!s) return "unknown";
  if (PRIVILEGED.has(s)) return s;
  if (s === "lead") return "lead";
  // actor 可能是 loop:<id> / dag-<pid> / agent:macro
  const m = s.match(ROLE_RE);
  if (m) return m[1];
  return POLICY[s] ? s : "unknown";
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
  if (LEAD_TOOLS.has(tool)) {
    return r === "lead" ? { ok: true, role: r } : { ok: false, role: r, reason: "lead_only" };
  }
  if (RESEARCH_TOOLS.has(tool)) {
    const p = POLICY[r];
    if (p && p.tools.indexOf(tool) >= 0) return { ok: true, role: r };
    return { ok: false, role: r, reason: "role_tool_not_allowed" };
  }
  return { ok: false, role: r, reason: "unknown_tool" };
}

function rolePatterns(role) {
  const r = normActor(role);
  const p = POLICY[r];
  if (!p) return [];
  return p.writePatterns.concat(["drafts/" + r + "/"]);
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
  const p = POLICY[r];
  const list = p ? p.subagents : [];
  return list.indexOf(c) >= 0 ? { ok: true, role: r, child: c } : { ok: false, role: r, child: c, reason: "subagent_not_allowed" };
}
function canModifyNeed(actor, need) {
  const r = normActor(actor);
  if (isPrivileged(r) || r === "lead") return { ok: true, role: r };
  if (!need) return { ok: false, role: r, reason: "no_need" };
  return String(need.agent || "") === r ? { ok: true, role: r } : { ok: false, role: r, reason: "need_owner" };
}
module.exports = { ROLES, normActor, isPrivileged, canUseTool, canWritePath, canModifyNeed, canSpawnSubagent,
  rolePatterns, policyOf: r => POLICY[normActor(r)] || null, loadPolicy };
