#!/usr/bin/env node
"use strict";
/** Windows 兼容性静态护栏：这些路径在 macOS CI 上跑不到，至少防止代码回退。 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const read = p => fs.readFileSync(path.join(ROOT, p), "utf8");
const broker = read("runtime/server/broker.js");
assert(/if \(process\.platform === "win32"\) return true;/.test(broker), "pidAlive 在 Windows 必须直接信任 kill(0)，不能走 ps/pgrep");
assert(/windowsHide === undefined\) o\.windowsHide = true/.test(broker), "broker spawn 包装器必须默认 windowsHide");
assert(broker.includes('spawnSync(pyBin'), "Windows Python 解析应使用 PYTHON 或 python");
const runDag = read("scripts/run-dag.js");
assert(runDag.includes("taskkill"), "run-dag 在 Windows 必须用 taskkill /T /F 回收进程树");
assert(runDag.includes('windowsHide: process.platform === "win32"'), "run-dag spawn 必须 windowsHide");
const loop = read("scripts/employee-loop.js");
assert(loop.includes('windowsHide: process.platform === "win32"'), "employee-loop 子代理 spawn 必须 windowsHide");
const emp = read("runtime/agents/employee.js");
assert(emp.includes('windowsHide: process.platform === "win32"'), "employee dsh spawn 必须 windowsHide");
assert(read("start.cmd").includes("if exist .env"), "start.cmd 必须加载 .env");
assert(read("start.sh").includes("if [ -f .env ]"), "start.sh 必须加载 .env");
const md2docx = read("scripts/md_to_docx.py");
assert(!md2docx.includes("chromium-1223/chrome-mac-arm64"), "md_to_docx 不应写死 macOS Chrome 路径");
assert(md2docx.includes("def find_chrome"), "md_to_docx 必须跨平台查找浏览器");
assert(md2docx.includes("as_uri()"), "SVG file URI 必须跨平台");
console.log("ALL PASS test-windows-compat");
