#!/usr/bin/env node
"use strict";
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "../..");
const PY = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");

function extract(opts) {
  const o = opts || {};
  let file = o.htmlPath;
  if (o.html) {
    file = path.join(ROOT, "runtime/cache/table-extract-" + process.pid + "-" + Date.now() + ".html");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, String(o.html));
  }
  if (!file) return { ok: false, error: "html/htmlPath required" };
  const args = [path.join(ROOT, "scripts/acquisition/table_extract.py"), "--html", file,
    "--metric", String(o.metric || ""), "--period", String(o.period || "")];
  const r = spawnSync(PY, args, { cwd: ROOT, encoding: "utf8", timeout: o.timeoutMs || 30000,
    maxBuffer: 16 * 1024 * 1024, windowsHide: process.platform === "win32" });
  try { return JSON.parse(String(r.stdout || "").trim()); }
  catch (e) { return { ok: false, error: String(r.stderr || e).slice(0, 500) }; }
}
module.exports = { extract };
if (require.main === module) {
  const args = process.argv.slice(2);
  const get = (k, d) => { const i = args.indexOf("--" + k); return i >= 0 ? args[i + 1] : d; };
  console.log(JSON.stringify(extract({ htmlPath: get("html", ""), metric: get("metric", ""), period: get("period", "") }), null, 2));
}
