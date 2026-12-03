#!/usr/bin/env node
"use strict";
/**
 * knowledge-loop — 知识自增长的最小闭环：事件 → 候选 → 人工/证据确认 → 提交 → 复用。
 * 只做文件存储与确定性操作；模型/UI 只提交候选，不能直接写 committed。
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const ROOT = path.resolve(__dirname, "..");
const DIR = process.env.DESK_KNOWLEDGE_DIR || path.join(ROOT, "runtime/knowledge");
const FILES = {
  events: path.join(DIR, "events.jsonl"),
  candidates: path.join(DIR, "candidates.json"),
  aliases: path.join(DIR, "aliases.json"),
  scopeRules: path.join(DIR, "scope-rules.json"),
  negatives: path.join(DIR, "negatives.json")
};
function ensure() { fs.mkdirSync(DIR, { recursive: true }); }
function readJson(p, d) { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch (e) { return d; } }
function writeJson(p, v) { ensure(); fs.writeFileSync(p, JSON.stringify(v, null, 2)); }
function norm(s) { return String(s || "").toLowerCase().replace(/\s+/g, "").replace(/[，。；、：:,.]/g, ""); }
function hash(x) { return crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 12); }
function events() { try { return fs.readFileSync(FILES.events, "utf8").split("\n").filter(Boolean).map(JSON.parse); } catch (e) { return []; } }
function record(event) {
  ensure();
  const rec = Object.assign({ at: new Date().toISOString(), id: "K" + hash(event) }, event);
  fs.appendFileSync(FILES.events, JSON.stringify(rec) + "\n");
  return rec;
}
function candidates() { return readJson(FILES.candidates, []); }
function list() { return candidates(); }
function propose(input) {
  const c = input || {};
  const type = String(c.type || "");
  if (["alias", "scope", "source", "recipe", "negative", "metric"].indexOf(type) < 0) throw new Error("bad knowledge type");
  const payload = c.payload || {};
  const key = type + "|" + JSON.stringify(payload);
  const all = candidates();
  const exist = all.find(x => x.key === key);
  if (exist) return { candidate: exist, existing: true };
  const cand = { id: "C" + hash(key), key, type, payload, status: "proposed",
    confidence: Number(c.confidence || 0.5), source: String(c.source || "agent"),
    caseId: String(c.caseId || ""), createdAt: new Date().toISOString() };
  all.push(cand); writeJson(FILES.candidates, all);
  record({ type: "knowledge.proposed", candidateId: cand.id, kind: type, caseId: cand.caseId, source: cand.source });
  return { candidate: cand, existing: false };
}
function negativeFor(query) {
  const q = norm(query || "");
  if (!q) return null;
  const neg = readJson(FILES.negatives, []);
  return neg.find(x => x.rule && norm(x.rule.query) === q &&
    (!x.rule.expiresAt || Date.parse(x.rule.expiresAt) > Date.now())) || null;
}
function decay(opts) {
  const days = Number((opts || {}).days || 30);
  const cutoff = Date.now() - days * 86400000;
  const all = candidates();
  let changed = 0;
  all.forEach(c => {
    if (c.status === "proposed" && Date.parse(c.createdAt || "") < cutoff) { c.status = "expired"; c.expiredAt = new Date().toISOString(); changed += 1; }
  });
  writeJson(FILES.candidates, all);
  if (changed) record({ type: "knowledge.decayed", count: changed, days });
  return { changed, days };
}
function commit(id, opts) {
  const o = opts || {};
  const all = candidates();
  const cand = all.find(x => x.id === id);
  if (!cand) throw new Error("candidate not found");
  if (cand.status === "rejected") throw new Error("candidate rejected");
  if (cand.status === "committed") return { candidate: cand, already: true };
  const p = cand.payload || {};
  if (cand.type === "alias") {
    const aliases = readJson(FILES.aliases, {});
    const key = norm(p.alias || "");
    if (!key || !p.metricId) throw new Error("alias payload requires alias + metricId");
    aliases[key] = { alias: String(p.alias), metricId: String(p.metricId), source: o.by || "user",
      committedAt: new Date().toISOString(), caseId: cand.caseId || "" };
    writeJson(FILES.aliases, aliases);
  } else if (cand.type === "scope") {
    const rules = readJson(FILES.scopeRules, []);
    rules.push({ id: cand.id, rule: p, committedAt: new Date().toISOString(), source: o.by || "user" });
    writeJson(FILES.scopeRules, rules);
  } else if (cand.type === "negative") {
    const neg = readJson(FILES.negatives, []);
    const rule = Object.assign({}, p, { expiresAt: p.expiresAt || new Date(Date.now() + 7 * 86400000).toISOString() });
    neg.push({ id: cand.id, rule, committedAt: new Date().toISOString() });
    writeJson(FILES.negatives, neg);
  } else {
    // source/recipe/metric 先保留为 committed 候选，由后续解析器读取
  }
  cand.status = "committed"; cand.committedAt = new Date().toISOString(); cand.committedBy = o.by || "user";
  writeJson(FILES.candidates, all);
  record({ type: "knowledge.committed", candidateId: cand.id, kind: cand.type, by: o.by || "user" });
  return { candidate: cand };
}
function reject(id, opts) {
  const all = candidates(); const cand = all.find(x => x.id === id);
  if (!cand) throw new Error("candidate not found");
  cand.status = "rejected"; cand.rejectedAt = new Date().toISOString(); cand.rejectedBy = (opts || {}).by || "user";
  writeJson(FILES.candidates, all);
  record({ type: "knowledge.rejected", candidateId: id, kind: cand.type });
  return { candidate: cand };
}
function committedFor(type, metric) {
  const m = norm(metric || "");
  return candidates().filter(x => x.status === "committed" && x.type === type &&
    (!m || norm((x.payload && (x.payload.metric || x.payload.indicator)) || "").indexOf(m) >= 0 ||
      m.indexOf(norm((x.payload && (x.payload.metric || x.payload.indicator)) || "")) >= 0));
}
function scopeRules() {
  return readJson(FILES.scopeRules, []);
}
function resolveAlias(text) {
  const aliases = readJson(FILES.aliases, {});
  const key = norm(text);
  return key ? aliases[key] || null : null;
}
module.exports = { DIR, FILES, record, propose, commit, reject, list, resolveAlias, candidates, events, norm,
  committedFor, scopeRules, negativeFor, decay };
