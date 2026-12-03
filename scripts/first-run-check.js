#!/usr/bin/env node
"use strict";
/** first-run-check — 公共用户首次启动的依赖检查；只提示，不阻断面板启动。 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const ROOT = path.resolve(__dirname, "..");
const out = [];
function ok(name, detail) { out.push({ level: "ok", name, detail: detail || "" }); }
function warn(name, detail) { out.push({ level: "warn", name, detail: detail || "" }); }
function fail(name, detail) { out.push({ level: "fail", name, detail: detail || "" }); }
const major = Number(String(process.versions.node || "0").split(".")[0]);
if (major >= 18) ok("Node.js", process.version); else fail("Node.js", "需要 18+，当前 " + process.version);
const dsh = process.env.DSH_BIN || ["/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh", process.env.HOME && path.join(process.env.HOME, ".local/bin/dsh")].find(p => p && fs.existsSync(p)) || "";
if (dsh) ok("DSH", dsh); else warn("DSH", "未找到 dsh；面板可看，员工无法运行。设置 DSH_BIN 或在 DSH 里安装。");
const py = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
const pr = spawnSync(py, ["-c", "print('ok')"], { encoding: "utf8", timeout: 10000 });
if (pr.status === 0) ok("Python", py); else warn("Python", "未找到 " + py + "；xlsx/pdf 解析和部分采集会不可用。");
const hasEnv = fs.existsSync(path.join(ROOT, ".env"));
const keys = ["DEEPSEEK_API_KEY", "OPENCODE_GO_API_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY"].filter(k => process.env[k]);
if (keys.length) ok("模型凭据", keys.join(", ")); else if (hasEnv) warn("模型凭据", ".env 存在，但当前进程未读到模型 Key；请确认变量名"); else warn("模型凭据", "未发现 .env / 模型 Key；面板可看，员工无法调用模型。");
const panel = path.join(ROOT, "dashboard/mockup.html");
if (fs.existsSync(panel)) ok("面板", "dashboard/mockup.html"); else warn("面板", "尚未构建；start.sh 会自动执行 dashboard/build.js");
if (process.platform === "darwin" && fs.existsSync("/usr/bin/sandbox-exec")) {
  const sb = spawnSync("/usr/bin/sandbox-exec", ["-p", "(version 1)(allow default)", "/usr/bin/true"], { timeout: 10000 });
  if (sb.status === 0) ok("沙箱", "B2-lite 自动启用");
  else warn("沙箱", "sandbox-exec 不可用，自动回退 B3（API 权限边界仍生效）");
} else if (process.platform === "darwin") warn("沙箱", "未找到 sandbox-exec，自动回退 B3");
else ok("沙箱", "当前平台不适用 B2-lite，使用 B3 边界");
const chrome = path.join(ROOT, "runtime/py/browsers");
if (fs.existsSync(chrome)) ok("浏览器", "使用自带 Chromium"); else warn("浏览器", "未发现自带 Chromium；网页渲染可能不可用，系统 Chrome 可选。");
for (const x of out) console.log("[" + x.level + "] " + x.name + (x.detail ? "：" + x.detail : ""));
const failed = out.filter(x => x.level === "fail").length;
console.log(JSON.stringify({ ok: failed === 0, checkedAt: new Date().toISOString(), items: out }));
process.exit(failed ? 1 : 0);
