#!/usr/bin/env node
"use strict";
/**
 * claims-registry — 汇总三角色的 claim，做确定性重复检测，生成共享台账。
 * 只读 brief/json，不修改角色产物。
 */
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const CASE = process.argv[process.argv.indexOf("--case") + 1] || "";
if (!CASE) { console.error("--case required"); process.exit(2); }
const base = path.join(ROOT, "vault", CASE, "research");
const CLAIMS_CFG = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, "config/claims.json"), "utf8")); } catch (e) { return {}; } })();
const ROLES = Array.isArray(CLAIMS_CFG.researchRoles) && CLAIMS_CFG.researchRoles.length
  ? CLAIMS_CFG.researchRoles : ["macro", "industry", "stock"];
const SIMILARITY = Number(CLAIMS_CFG.similarityThreshold) > 0 ? Number(CLAIMS_CFG.similarityThreshold) : 0.86;
const metricOwners = require("./metric-owners");
const artifact = require("./artifact-client");
function readJson(p, d) { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch (e) { return d; } }
function norm(s) { return String(s || "").toLowerCase().replace(/[\s，。；、：:,.()（）【】\[\]\/\\|%]/g, ""); }
function bigrams(s) { const t = norm(s), out = new Set(); for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2)); return out; }
function sim(a, b) {
  const A = bigrams(a), B = bigrams(b);
  if (!A.size || !B.size) return 0;
  let n = 0; A.forEach(x => { if (B.has(x)) n += 1; });
  return (2 * n) / (A.size + B.size);
}
const entries = [], roleCounts = {};
for (const role of ROLES) {
  const brief = readJson(path.join(base, "brief-" + role + ".json"), {});
  const detail = readJson(path.join(base, role + ".json"), {});
  const claims = [].concat(Array.isArray(brief.keyClaims) ? brief.keyClaims : [],
    Array.isArray(brief.claims) ? brief.claims : [],
    Array.isArray(detail.claims) ? detail.claims : []);
  const seen = new Set();
  for (const c of claims) {
    const text = String((c && (c.text || c.claim || c.statement)) || "").trim();
    const key = norm(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const metric = String((c && c.metric) || "");
    const own = metric ? metricOwners.effective(metric, CASE) : { owner: "", coOwners: [], source: "unassigned" };
    entries.push({ role, id: String((c && c.id) || ""), text: text.slice(0, 500),
      metric, owner: own.owner, ownerSource: own.source,
      source: Array.isArray(c && c.source) ? c.source : (c && c.source ? [c.source] : []),
      key });
  }
  roleCounts[role] = entries.filter(x => x.role === role).length;
}
const groups = [];
const used = new Set();
for (let i = 0; i < entries.length; i++) {
  if (used.has(i)) continue;
  const g = [i];
  for (let j = i + 1; j < entries.length; j++) {
    if (used.has(j) || entries[i].role === entries[j].role) continue;
    const score = sim(entries[i].text, entries[j].text);
    if (entries[i].key === entries[j].key || score >= SIMILARITY) { g.push(j); used.add(j); }
  }
  if (g.length > 1) {
    used.add(i);
    const group = g.map(k => entries[k]);
    const owners = Array.from(new Set(group.map(x => x.owner).filter(Boolean)));
    groups.push({ entries: group, maxSimilarity: 1, crossOwner: owners.length > 1, owners });
  }
}
const dupIndex = {};
groups.forEach(g => g.entries.forEach(x => { dupIndex[x.role + "|" + x.id + "|" + x.key] = g; }));
entries.forEach(x => {
  const g = dupIndex[x.role + "|" + x.id + "|" + x.key];
  x.status = g ? (g.crossOwner ? "conflict" : "duplicate") : "accepted";
  if (g) x.canonical = g.entries[0] === x;
});
const crossOwnerDuplicates = groups.filter(g => g.crossOwner).length;
const out = { version: 1, case: CASE, generatedAt: new Date().toISOString(),
  total: entries.length, roleCounts, duplicates: groups, crossOwnerDuplicates,
  duplicateCount: groups.reduce((n, g) => n + g.entries.length - 1, 0),
  claims: entries };
fs.mkdirSync(base, { recursive: true });
try { artifact.writeArtifact(CASE, "research/claims-registry.json", JSON.stringify(out, null, 2)); }
catch (e) { fs.writeFileSync(path.join(base, "claims-registry.json"), JSON.stringify(out, null, 2)); }
console.log(JSON.stringify({ ok: true, total: out.total, roleCounts, duplicates: out.duplicates.length,
  duplicateCount: out.duplicateCount, crossOwnerDuplicates: out.crossOwnerDuplicates,
  out: path.relative(ROOT, path.join(base, "claims-registry.json")) }));
process.exit(process.argv.indexOf("--strict") >= 0 && out.duplicateCount > 0 ? 3 : 0);
