#!/usr/bin/env node
"use strict";
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
function load() { try { return JSON.parse(fs.readFileSync(path.join(ROOT, "config/metric-owners.json"), "utf8")); } catch (e) { return { defaults: [], overrides: {}, caseOverrides: {} }; } }
function effective(metricId, caseId) {
  const cfg = load();
  const co = (cfg.caseOverrides && caseId && cfg.caseOverrides[caseId]) || {};
  if (co[metricId]) return { owner: co[metricId].owner || co[metricId], coOwners: co[metricId].coOwners || [], source: "case" };
  if (cfg.overrides && cfg.overrides[metricId]) return { owner: cfg.overrides[metricId].owner || cfg.overrides[metricId], coOwners: cfg.overrides[metricId].coOwners || [], source: "metric" };
  const hit = (cfg.defaults || []).find(x => String(metricId || "").startsWith(String(x.prefix || "")));
  return hit ? { owner: hit.owner, coOwners: hit.coOwners || [], source: "prefix" } : { owner: "", coOwners: [], source: "unassigned" };
}
module.exports = { load, effective };
