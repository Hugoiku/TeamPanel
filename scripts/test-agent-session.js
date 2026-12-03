#!/usr/bin/env node
"use strict";
const fs = require("fs");
const path = require("path");
const http = require("http");
const assert = require("assert");
const { spawn } = require("child_process");
const ROOT = path.resolve(__dirname, "..");
function api(port, method, p, body, headers) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request({ hostname: "127.0.0.1", port, path: p, method, agent: false,
      headers: Object.assign({}, headers || {}, payload ? { "content-type": "application/json", "content-length": Buffer.byteLength(payload) } : {}) }, res => {
      let s = ""; res.on("data", d => s += d);
      res.on("end", () => { let j = {}; try { j = s ? JSON.parse(s) : {}; } catch (e) { j = { raw: s }; } resolve({ status: res.statusCode, body: j }); });
    });
    req.on("error", reject); if (payload) req.write(payload); req.end();
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const tmp = fs.mkdtempSync(path.join(ROOT, "runtime/test-session-"));
  fs.cpSync(path.join(ROOT, "config"), path.join(tmp, "config"), { recursive: true });
  const port = 8650 + Math.floor(Math.random() * 30);
  const secret = "test-internal-secret";
  const child = spawn(process.execPath, [path.join(ROOT, "runtime/server/broker.js"), "--port", String(port), "--root", tmp],
    { cwd: ROOT, stdio: "ignore", env: Object.assign({}, process.env,
      { DESK_INTERNAL_SECRET: secret, DESK_REQUIRE_ACTOR_TOKEN: "1",
        DESK_KNOWLEDGE_DIR: path.join(tmp, "knowledge") }) });
  try {
    for (let i = 0; i < 80; i++) {
      try { const h = await api(port, "GET", "/api/health"); if (h.status === 200) break; } catch (e) {}
      await sleep(150);
    }
    const CASE = "session-test";
    let r = await api(port, "POST", "/api/agent/session", { agent: "macro", case: CASE }, { "x-desk-bootstrap": secret });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    const macroToken = r.body.token;
    r = await api(port, "POST", "/api/agent/session", { agent: "audit", case: CASE }, { "x-desk-bootstrap": secret });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    const auditToken = r.body.token;
    r = await api(port, "POST", "/api/agent/session", { agent: "macro", case: CASE }, { "x-desk-bootstrap": "wrong" });
    assert.strictEqual(r.status, 403, JSON.stringify(r.body));
    console.log("PASS 1 bootstrap-issued role tokens");

    r = await api(port, "POST", "/api/lock", { case: CASE, path: "research/macro.md", mode: "W", actor: "macro" },
      { "x-desk-actor-token": macroToken });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    const lock = r.body.lock.id;
    r = await api(port, "PUT", "/api/file", { case: CASE, path: "research/macro.md", lock, actor: "audit", content: "# x\n" },
      { "x-desk-actor-token": macroToken });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    console.log("PASS 2 token role overrides spoofed body actor");

    r = await api(port, "POST", "/api/lock", { case: CASE, path: "research/macro.md", mode: "W", actor: "audit" },
      { "x-desk-actor-token": auditToken });
    assert.strictEqual(r.status, 403, JSON.stringify(r.body));
    console.log("PASS 3 audit token cannot write macro path");

    const n = await api(port, "POST", "/api/need", { case: CASE, agent: "macro", kind: "data",
      title: "token need", autoCollect: false, spec: { items: [{ indicator: "x", status: "pending" }] } },
      { "x-desk-actor-token": macroToken });
    assert.strictEqual(n.status, 200, JSON.stringify(n.body));
    r = await api(port, "POST", "/api/need/item/provide", { case: CASE, id: n.body.need.id, index: 0, value: "1" },
      { "x-desk-actor-token": auditToken });
    assert.strictEqual(r.status, 403, JSON.stringify(r.body));
    r = await api(port, "POST", "/api/need/item/provide", { case: CASE, id: n.body.need.id, index: 0, value: "1" },
      { "x-desk-actor-token": macroToken });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    console.log("PASS 4 token ownership on need mutation");

    r = await api(port, "POST", "/api/upload", { case: CASE, path: "uploads/x.txt", contentBase64: Buffer.from("x").toString("base64") },
      { "x-desk-actor-token": macroToken });
    assert.strictEqual(r.status, 403, JSON.stringify(r.body));
    r = await api(port, "POST", "/api/work/create", { case: CASE, nodeId: "n-token", agent: "macro", outputs: ["research/macro.md"] },
      { "x-desk-actor-token": macroToken });
    assert.strictEqual(r.status, 403, JSON.stringify(r.body));
    r = await api(port, "POST", "/api/plan", { case: CASE, agent: "macro", steps: [{ id: "S1" }] },
      { "x-desk-actor-token": macroToken });
    assert.strictEqual(r.status, 403, JSON.stringify(r.body));
    console.log("PASS 5 upload/work/plan require lead or human");
    console.log("ALL PASS test-agent-session");
  } finally {
    try { child.kill("SIGTERM"); } catch (e) {}
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
  }
})().catch(e => { console.error("FAIL", e && e.stack || e); process.exit(1); });
