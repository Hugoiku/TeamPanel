#!/usr/bin/env node
"use strict";
/**
 * budget — 自动采集预算信封。时间只是兜底；轮次/页数/搜索/token 是主限制。
 */
const fs = require("fs");
const path = require("path");
const DEFAULT_PROFILES = {
  quick:    { maxWallMs: 60000,  maxRounds: 1, maxSearch: 1, maxPages: 5,   maxBrowser: 0, maxModelCalls: 1, maxTokens: 4000 },
  standard: { maxWallMs: 300000, maxRounds: 3, maxSearch: 3, maxPages: 30,  maxBrowser: 2, maxModelCalls: 2, maxTokens: 8000 },
  deep:     { maxWallMs: 900000, maxRounds: 6, maxSearch: 6, maxPages: 100, maxBrowser: 4, maxModelCalls: 4, maxTokens: 20000 }
};
const PROFILES = (() => {
  try {
    const p = path.resolve(__dirname, "../../config/acquisition/budget.json");
    const j = JSON.parse(fs.readFileSync(p, "utf8"));
    if (j && j.profiles && typeof j.profiles === "object") return Object.assign({}, DEFAULT_PROFILES, j.profiles);
  } catch (e) {}
  return DEFAULT_PROFILES;
})();
class Budget {
  constructor(profile, overrides) {
    const name = String(profile || "standard");
    const p = Object.assign({}, PROFILES[name] || PROFILES.standard, overrides || {});
    this.profile = name;
    this.limits = p;
    this.startedAt = Date.now();
    this.deadline = this.startedAt + Number(p.maxWallMs || 300000);
    this.softDeadline = this.startedAt + Math.floor(Number(p.maxWallMs || 300000) * 0.8);
    this.used = { rounds: 0, search: 0, pages: 0, browser: 0, modelCalls: 0, tokens: 0 };
    this.stopReason = "";
  }
  remainingMs() { return Math.max(0, this.deadline - Date.now()); }
  softExpired() { return Date.now() >= this.softDeadline; }
  expired() { return Date.now() >= this.deadline; }
  can(step, n) {
    if (this.stopReason) return false;
    if (this.expired()) { this.stopReason = "wall_time"; return false; }
    const add = Number(n || 1);
    const key = step === "search" ? "search" : step === "page" ? "pages" :
      step === "browser" ? "browser" : step === "model" ? "modelCalls" :
      step === "round" ? "rounds" : step === "token" ? "tokens" : "";
    if (!key) return true;
    const lim = this.limits["max" + key[0].toUpperCase() + key.slice(1)] ??
      this.limits["max" + key] ?? Infinity;
    if (this.used[key] + add > lim) { this.stopReason = "budget_" + key; return false; }
    return true;
  }
  consume(step, n) {
    const add = Number(n || 1);
    if (step === "search") this.used.search += add;
    else if (step === "page") this.used.pages += add;
    else if (step === "browser") this.used.browser += add;
    else if (step === "model") this.used.modelCalls += add;
    else if (step === "round") this.used.rounds += add;
    else if (step === "token") this.used.tokens += add;
  }
  snapshot() {
    return { profile: this.profile, limits: this.limits, used: Object.assign({}, this.used),
      elapsedMs: Date.now() - this.startedAt, remainingMs: this.remainingMs(),
      softExpired: this.softExpired(), stopReason: this.stopReason };
  }
}
module.exports = { Budget, PROFILES };
