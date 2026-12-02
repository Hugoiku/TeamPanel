#!/usr/bin/env node
"use strict";
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "../..");
const PY = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");

function extract(opts) {
  const o = opts || {};
  let file = o.file;
  if (o.content && !file) {
    file = path.join(ROOT, "runtime/cache/artifact-" + process.pid + "-" + Date.now() + "." + (o.ext || "txt"));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, o.content);
  }
  if (!file) return { ok: false, error: "file/content required" };
  const r = spawnSync(PY, [path.join(ROOT, "scripts/acquisition/artifact_extract.py"),
    "--file", file, "--metric", String(o.metric || ""), "--period", String(o.period || ""),
    "--unit", String(o.unit || "")],
    { cwd: ROOT, encoding: "utf8", timeout: o.timeoutMs || 60000, maxBuffer: 32 * 1024 * 1024,
      windowsHide: process.platform === "win32" });
  try { return JSON.parse(String(r.stdout || "").trim()); }
  catch (e) { return { ok: false, error: String(r.stderr || e).slice(0, 500) }; }
}
module.exports = { extract };
