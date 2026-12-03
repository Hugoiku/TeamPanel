#!/usr/bin/env node
"use strict";
/** acquisition task store — 自动取数任务落盘，Broker 重启不丢任务。 */
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "../..");
const DIR = process.env.DESK_ACQ_STORE || path.join(ROOT, "runtime/acquisitions");
function safe(x) { return String(x || "default").replace(/[^\w.-]/g, "_").slice(0, 80); }
function fileOf(task) { return path.join(DIR, safe(task.case) + "__" + safe(task.id) + ".json"); }
function save(task) {
  if (!task || !task.id) return false;
  fs.mkdirSync(DIR, { recursive: true });
  const tmp = fileOf(task) + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(task, null, 2));
  fs.renameSync(tmp, fileOf(task));
  return true;
}
function loadAll() {
  const out = [];
  try {
    fs.readdirSync(DIR).filter(f => f.endsWith(".json")).forEach(f => {
      try {
        const t = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));
        if (!t || !t.id) return;
        if (t.status === "running") {
          t.status = "interrupted";
          t.error = t.error || "broker_restarted";
          t.finishedAt = new Date().toISOString();
          save(t);
        }
        out.push(t);
      } catch (e) {}
    });
  } catch (e) {}
  return out.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))) .slice(0, 500);
}
function prune(keep) {
  const all = loadAll();
  all.slice(Number(keep || 500)).forEach(t => { try { fs.unlinkSync(fileOf(t)); } catch (e) {} });
}
module.exports = { DIR, save, loadAll, prune, fileOf };
