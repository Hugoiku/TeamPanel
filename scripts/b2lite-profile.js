#!/usr/bin/env node
"use strict";
/**
 * b2lite-profile — 生成 macOS sandbox-exec profile（B2-lite）。
 * 只生成文件；真实验证必须在未嵌套沙箱的终端执行。
 */
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const CASE = (() => { const i = process.argv.indexOf("--case"); return i >= 0 ? process.argv[i + 1] : ""; })();
if (!CASE) { console.error("--case required"); process.exit(2); }
const vault = path.join(ROOT, "vault");
const cases = (() => { try { return fs.readdirSync(vault).filter(x => !x.startsWith(".") && fs.statSync(path.join(vault, x)).isDirectory()); } catch (e) { return []; } })();
const esc = s => String(s).replace(/\\/g, "\\\\").replace(/"/g, '\"');
const lines = ["(version 1)", "(allow default)",
  '(deny file-read* (literal "' + esc(path.join(ROOT, ".env")) + '"))',
  '(deny file-read* (subpath "' + esc(path.join(ROOT, "runtime/secrets")) + '"))',
  '(deny file-read* (subpath "' + esc(path.join(ROOT, "runtime/agent-runs")) + '"))',
  '(deny file-read* (subpath "' + esc(path.join(ROOT, "runtime/dsh-home")) + '"))'];
for (const c of cases) {
  if (c === CASE) continue;
  lines.push('(deny file-read* (subpath "' + esc(path.join(vault, c)) + '"))');
}
lines.push("");
const outDir = path.join(ROOT, "runtime/sandbox");
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, CASE + ".sb");
fs.writeFileSync(out, lines.join(String.fromCharCode(10)));
console.log(JSON.stringify({ ok: true, case: CASE, profile: path.relative(ROOT, out),
  deniedCases: cases.filter(c => c !== CASE), path: out }));
