#!/usr/bin/env node
"use strict";
/** browser-scan — 用浏览器捕获 XHR/JSON/HTML，补静态扫描看不到的 JS 页面。 */
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "../..");

function readCaptures(dir) {
  const indexFile = path.join(dir, "index.json");
  let index = [];
  try { const parsed = JSON.parse(fs.readFileSync(indexFile, "utf8")); index = Array.isArray(parsed) ? parsed : (parsed.captures || []); } catch (e) {}
  const captures = [], htmlDocs = [];
  (Array.isArray(index) ? index : []).forEach(c => {
    const file = path.join(dir, c.file || "");
    if (!file || !fs.existsSync(file)) return;
    let raw = "";
    try { raw = fs.readFileSync(file, "utf8"); } catch (e) { return; }
    const rec = { url: c.url || "", status: c.status || 0, file: path.basename(file), size: raw.length };
    let j = null; try { j = JSON.parse(raw); } catch (e) {}
    if (j) {
      rec.json = true;
      const doc = j && j.data && (j.data.docClob || (j.data.data && j.data.data.docClob));
      if (typeof doc === "string" && /<table|<html/i.test(doc)) htmlDocs.push({ url: rec.url, file: rec.file, html: doc });
      const vals = [];
      const walk = (x, d) => { if (!x || d > 4) return; if (Array.isArray(x)) x.slice(0, 30).forEach(v => walk(v, d + 1)); else if (typeof x === "object") Object.keys(x).slice(0, 30).forEach(k => { if (typeof x[k] === "string" && /<table|<html/i.test(x[k])) htmlDocs.push({ url: rec.url, file: rec.file, html: x[k] }); else walk(x[k], d + 1); }); };
      walk(j, 0);
    } else if (/<table|<html/i.test(raw)) {
      htmlDocs.push({ url: rec.url, file: rec.file, html: raw });
    }
    captures.push(rec);
  });
  const seenHtml = new Set();
  const uniqueHtml = htmlDocs.filter(h => {
    const key = h.file + "|" + h.html.length + "|" + h.html.slice(0, 80);
    if (seenHtml.has(key)) return false;
    seenHtml.add(key); return true;
  });
  return { captures, htmlDocs: uniqueHtml };
}

function capture(url, opts) {
  const o = opts || {};
  const dir = o.outDir || path.join(ROOT, "runtime/data/acquisition/browser-" + Date.now().toString(36));
  fs.mkdirSync(dir, { recursive: true });
  const args = [path.join(ROOT, "scripts/collect.js"), "api", String(url || ""), "--out", dir, "--wait", String(o.waitMs || 5000)];
  const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: "utf8", timeout: o.timeoutMs || 120000,
    maxBuffer: 32 * 1024 * 1024, windowsHide: process.platform === "win32" });
  if (r.status !== 0) return { ok: false, error: String(r.stderr || r.stdout || "browser capture failed").slice(0, 500), dir };
  const out = readCaptures(dir);
  return Object.assign({ ok: true, url: String(url || ""), dir }, out);
}

module.exports = { capture, readCaptures };
if (require.main === module) {
  const args = process.argv.slice(2);
  const get = (k, d) => { const i = args.indexOf("--" + k); return i >= 0 ? args[i + 1] : d; };
  console.log(JSON.stringify(capture(get("url", ""), { waitMs: Number(get("wait", "5000")) }), null, 2));
}
