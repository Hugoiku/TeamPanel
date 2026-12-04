#!/usr/bin/env node
"use strict";
/** broker-watch — 开发模式：Broker 崩溃自动重启；DESK_WATCH=1 时源文件变化自动重启。 */
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const ROOT = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const watch = process.env.DESK_WATCH === "1";
let child = null, restarting = false, timer = null;
function start() {
  child = spawn(process.execPath, [path.join(ROOT, "runtime/server/broker.js")].concat(args),
    { cwd: ROOT, stdio: "inherit", env: process.env });
  child.on("exit", (code, sig) => {
    child = null;
    if (restarting) return;
    if (code === 0) process.exit(0);
    console.error("[watch] broker exited code=" + code + " signal=" + sig + "，2s 后重启");
    setTimeout(start, 2000);
  });
}
function stop() {
  if (!child) return;
  restarting = true;
  try { child.kill("SIGTERM"); } catch (e) {}
  setTimeout(() => { restarting = false; start(); }, 700);
}
if (watch) {
  const dirs = ["runtime/server", "scripts", "config", "dashboard"].map(d => path.join(ROOT, d));
  dirs.forEach(dir => {
    try {
      fs.watch(dir, { recursive: true }, (ev, f) => {
        if (!f || /\.(log|pid|jsonl)$/.test(String(f))) return;
        clearTimeout(timer);
        timer = setTimeout(() => { console.log("[watch] change: " + f + "，重启 broker"); stop(); }, 400);
      });
    } catch (e) {}
  });
  console.log("[watch] watching runtime/server scripts config dashboard");
}
process.on("SIGINT", () => { try { child && child.kill("SIGINT"); } catch (e) {} process.exit(0); });
process.on("SIGTERM", () => { try { child && child.kill("SIGTERM"); } catch (e) {} process.exit(0); });
start();
