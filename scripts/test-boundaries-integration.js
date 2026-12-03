#!/usr/bin/env node
"use strict";
const fs = require("fs");
const path = require("path");
const http = require("http");
const assert = require("assert");
const { spawn } = require("child_process");
const ROOT = path.resolve(__dirname, "..");
function api(port, method, p, body) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request({ hostname: "127.0.0.1", port, path: p, method, agent: false,
      headers: payload ? { "content-type": "application/json", "content-length": Buffer.byteLength(payload) } : {} }, res => {
      let s = ""; res.on("data", d => s += d);
      res.on("end", () => { let j = {}; try { j = s ? JSON.parse(s) : {}; } catch (e) { j = { raw: s }; } resolve({ status: res.statusCode, body: j }); });
    });
    req.on("error", reject); if (payload) req.write(payload); req.end();
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const tmp = fs.mkdtempSync(path.join(ROOT, "runtime/test-boundaries-"));
  fs.cpSync(path.join(ROOT, "config"), path.join(tmp, "config"), { recursive: true });
  const port = 8610 + Math.floor(Math.random() * 30);
  const child = spawn(process.execPath, [path.join(ROOT, "runtime/server/broker.js"), "--port", String(port), "--root", tmp],
    { cwd: ROOT, stdio: "ignore", env: Object.assign({}, process.env) });
  try {
    for (let i = 0; i < 80; i++) {
      try { const h = await api(port, "GET", "/api/health"); if (h.status === 200) break; } catch (e) {}
      await sleep(150);
    }
    const CASE = "bnd-test";
    const n = await api(port, "POST", "/api/need", { case: CASE, agent: "macro", kind: "data", title: "边界测试缺口", autoCollect: false });
    assert.strictEqual(n.status, 200, JSON.stringify(n.body));
    let r = await api(port, "POST", "/api/data/request", { case: CASE, needId: n.body.need.id, by: "industry" });
    assert.strictEqual(r.status, 403, JSON.stringify(r.body));
    console.log("PASS 1 industry cannot modify macro need");

    r = await api(port, "POST", "/api/lock", { case: CASE, path: "research/macro.md", mode: "W", actor: "audit" });
    assert.strictEqual(r.status, 403, JSON.stringify(r.body));
    r = await api(port, "POST", "/api/lock", { case: CASE, path: "research/macro.md", mode: "W", actor: "macro" });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    const lock = r.body.lock.id;
    r = await api(port, "PUT", "/api/file", { case: CASE, path: "research/macro.md", lock, actor: "macro",
      content: "# macro\n" });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    console.log("PASS 2 path ACL allows macro own file and writes with actor");

    r = await api(port, "POST", "/api/work/create", { case: CASE, nodeId: "n1", agent: "audit",
      outputs: ["research/macro.md"] });
    assert.strictEqual(r.status, 403, JSON.stringify(r.body));
    console.log("PASS 3 audit cannot declare research/macro.md as output");
    console.log("ALL PASS test-boundaries-integration");
  } finally {
    try { child.kill("SIGTERM"); } catch (e) {}
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
  }
})().catch(e => { console.error("FAIL", e && e.stack || e); process.exit(1); });
