#!/usr/bin/env node
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { spawn } = require("child_process");
const ROOT = path.resolve(__dirname, "..");
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const tmp = fs.mkdtempSync(path.join(ROOT, "runtime/test-authmatrix-"));
  fs.cpSync(path.join(ROOT, "config"), path.join(tmp, "config"), { recursive: true });
  fs.mkdirSync(path.join(tmp, "dashboard"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "dashboard/mockup.html"), "<html><body>test panel</body></html>");
  const port = 8720 + Math.floor(Math.random() * 30);
  const secret = "matrix-secret";
  const child = spawn(process.execPath, [path.join(ROOT, "runtime/server/broker.js"), "--port", String(port), "--root", tmp],
    { cwd: ROOT, stdio: "ignore", env: Object.assign({}, process.env, {
      DESK_INTERNAL_SECRET: secret, DESK_REQUIRE_ACTOR_TOKEN: "1",
      DESK_KNOWLEDGE_DIR: path.join(tmp, "knowledge") }) });
  try {
    for (let i = 0; i < 80; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) break; } catch (e) {} await sleep(150); }
    const base = `http://127.0.0.1:${port}`;
    async function req(method, p, body, headers) {
      const r = await fetch(base + p, { method, headers: Object.assign({}, body ? { "content-type": "application/json" } : {}, headers || {}),
        body: body ? JSON.stringify(body) : undefined });
      let j = {}; try { j = await r.json(); } catch (e) {}
      return { status: r.status, body: j };
    }
    let r = await req("POST", "/api/data/needs/extract", { case: "default", text: "CPI" });
    assert.strictEqual(r.status, 401, JSON.stringify(r.body));
    r = await req("POST", "/api/case", { case: "auth-matrix", name: "auth-matrix", uniqueId: false });
    assert.strictEqual(r.status, 401, JSON.stringify(r.body));
    r = await req("POST", "/api/event", { case: "default", type: "test.event", actor: "macro" });
    assert.strictEqual(r.status, 401, JSON.stringify(r.body));
    r = await req("GET", "/api/needs?case=default", null);
    assert.strictEqual(r.status, 401, JSON.stringify(r.body));
    console.log("PASS 1 no-token read/write are 401");

    const ts = await req("POST", "/api/agent/session", { agent: "macro", case: "default" }, { "x-desk-bootstrap": secret });
    assert.strictEqual(ts.status, 200, JSON.stringify(ts.body));
    const macroToken = ts.body.token;
    r = await req("POST", "/api/plan", { case: "default", agent: "macro", steps: [{ id: "S1" }] }, { "x-desk-actor-token": macroToken });
    assert.strictEqual(r.status, 403, JSON.stringify(r.body));
    r = await req("POST", "/api/upload", { case: "default", path: "uploads/a.txt", contentBase64: "eA==" }, { "x-desk-actor-token": macroToken });
    assert.strictEqual(r.status, 403, JSON.stringify(r.body));
    r = await req("POST", "/api/event", { case: "default", type: "test.event", actor: "audit" }, { "x-desk-actor-token": macroToken });
    assert.strictEqual(r.status, 403, JSON.stringify(r.body));
    r = await req("GET", "/api/needs?case=other-case", null, { "x-desk-actor-token": macroToken });
    assert.strictEqual(r.status, 401, JSON.stringify(r.body));
    console.log("PASS 2 token role/case cannot cross boundaries");

    const pr = await fetch(base + "/", { redirect: "manual" });
    const sc = pr.headers.getSetCookie ? pr.headers.getSetCookie() : [];
    const cookie = sc.map(x => String(x).split(";")[0]).join("; ");
    assert.ok(cookie, "UI cookie missing");
    r = await req("POST", "/api/data/needs/extract", { case: "default", text: "CPI" }, { cookie });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    r = await req("POST", "/api/case", { case: "auth-matrix", name: "auth-matrix", uniqueId: false }, { cookie });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    console.log("PASS 3 UI cookie acts as human channel");
    console.log("ALL PASS test-auth-matrix");
  } finally {
    try { child.kill("SIGTERM"); } catch (e) {}
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
  }
})().catch(e => { console.error("FAIL", e && e.stack || e); process.exit(1); });
