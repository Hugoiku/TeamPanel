#!/usr/bin/env node
"use strict";
/** page-scanner — 本地 HTML 结构扫描；不执行 JS，不做访问绕过。 */
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "../..");
const PY = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");

function scan(opts) {
  const o = opts || {};
  const args = [path.join(ROOT, "scripts/acquisition/page_scan.py")];
  if (o.html) {
    const p = path.join(ROOT, "runtime/cache/page-scan-" + process.pid + "-" + Date.now() + ".html");
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, String(o.html));
    args.push("--html", p);
  } else if (o.htmlPath) args.push("--html", o.htmlPath);
  else if (o.url) args.push("--url", String(o.url));
  else return { ok: false, error: "html/htmlPath/url required" };
  const r = spawnSync(PY, args, { cwd: ROOT, encoding: "utf8", timeout: o.timeoutMs || 30000,
    maxBuffer: 16 * 1024 * 1024, windowsHide: process.platform === "win32" });
  const line = String(r.stdout || "").trim().split(/\r?\n/).filter(Boolean).pop();
  try { return JSON.parse(line || "{}"); }
  catch (e) { return { ok: false, error: String(r.stderr || e).slice(0, 500) }; }
}

module.exports = { scan };
if (require.main === module) {
  const args = process.argv.slice(2);
  const get = (k, d) => { const i = args.indexOf("--" + k); return i >= 0 ? args[i + 1] : d; };
  console.log(JSON.stringify(scan({ url: get("url", ""), htmlPath: get("html", "") }), null, 2));
}
