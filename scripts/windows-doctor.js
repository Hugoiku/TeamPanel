#!/usr/bin/env node
"use strict";
/** Windows + dsh 最小自检；不读取、不回显任何凭据。 */
const { spawnSync, spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const http = require("http");
const ROOT = path.resolve(__dirname, "..");
const checks = [];
const add = (id, label, ok, detail) => checks.push({ id, label, ok: !!ok, detail: String(detail || "") });

function which(name) {
  const cmd = process.platform === "win32" ? "where" : "which";
  const r = spawnSync(cmd, [name], { encoding: "utf8", windowsHide: true, shell: process.platform === "win32" });
  const line = String(r.stdout || "").split(/\r?\n/).map(x => x.trim()).filter(Boolean)[0];
  return r.status === 0 ? line : "";
}

const major = parseInt(String(process.version).replace(/^v/, "").split(".")[0], 10);
add("node", "Node.js >= 18", major >= 18, process.version);
let cfgDsh = "";
try { cfgDsh = String((JSON.parse(fs.readFileSync(path.join(ROOT, "config/desk.json"), "utf8")).dsh || {}).bin || ""); } catch (e) {}
const macDsh = "/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh";
const dsh = process.env.DSH_BIN || which("dsh.cmd") || which("dsh.exe") || which("dsh") ||
  (cfgDsh && fs.existsSync(cfgDsh) ? cfgDsh : "") || (fs.existsSync(macDsh) ? macDsh : "");
let dshVer = "";
if (dsh) {
  const r = spawnSync(dsh, ["--version"], { encoding: "utf8", windowsHide: true, timeout: 8000, shell: process.platform === "win32" });
  dshVer = String(r.stdout || r.stderr || "").trim().split(/\r?\n/)[0];
}
add("dsh", "dsh 可执行", !!dsh, dsh ? (dshVer || dsh) : "未找到 dsh / dsh.cmd；设置 DSH_BIN");
add("env", ".env 已存在", fs.existsSync(path.join(ROOT, ".env")), fs.existsSync(path.join(ROOT, ".env")) ? "已存在（内容不读取）" : "未找到；可复制 .env.example");
add("start", "start.cmd 存在", fs.existsSync(path.join(ROOT, "start.cmd")), "Windows 启动脚本");
const py = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
const pyr = spawnSync(py, ["--version"], { encoding: "utf8", windowsHide: true, timeout: 5000, shell: process.platform === "win32" });
add("python", "Python（可选）", pyr.status === 0, String(pyr.stdout || pyr.stderr || "").trim() || "未找到；xlsx/pdf/docx 解析会不可用");

// PID 存活探测：Windows 上必须能识别短命子进程仍然存活。
const child = spawn(process.execPath, ["-e", "setTimeout(()=>{}, 5000)"], { windowsHide: process.platform === "win32", stdio: "ignore" });
child.unref();
setTimeout(() => {
  let alive = false;
  try { process.kill(child.pid, 0); alive = true; } catch (e) { alive = false; }
  add("pid", "PID 存活探测", alive, "child pid=" + child.pid);
  try { child.kill(); } catch (e) {}
  const req = http.get({ hostname: "127.0.0.1", port: 7801, path: "/api/health", timeout: 3000 }, res => {
    let s = ""; res.on("data", d => s += d); res.on("end", () => {
      let j = {}; try { j = JSON.parse(s); } catch (e) {}
      add("panel", "Panel 7801", res.statusCode === 200 && j.ok === true, res.statusCode + " " + (j.ok ? "ok" : s.slice(0, 120)));
      finish();
    });
  });
  req.on("error", () => { add("panel", "Panel 7801", false, "未启动：先运行 start.cmd"); finish(); });
  req.on("timeout", () => { req.destroy(); add("panel", "Panel 7801", false, "连接超时"); finish(); });
}, 400);

function finish() {
  const required = checks.filter(c => ["node", "dsh", "pid", "panel"].includes(c.id));
  const ok = required.every(c => c.ok);
  console.log(JSON.stringify({ ok, platform: process.platform, node: process.version, checks }, null, 2));
  process.exit(ok ? 0 : 1);
}
