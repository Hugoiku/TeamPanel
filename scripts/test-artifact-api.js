#!/usr/bin/env node
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const assert = require("assert");
const { spawn } = require("child_process");
const ROOT = path.resolve(__dirname, "..");
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "artifact-api-"));
  fs.cpSync(path.join(ROOT, "config"), path.join(tmp, "config"), { recursive: true });
  const port = 7860 + Math.floor(Math.random() * 20);
  const child = spawn(process.execPath, [path.join(ROOT, "runtime/server/broker.js"), "--port", String(port), "--root", tmp],
    { cwd: ROOT, stdio: "ignore", env: Object.assign({}, process.env, { DESK_REQUIRE_ACTOR_TOKEN: "0" }) });
  try {
    for (let i = 0; i < 80; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) break; } catch (e) {} await sleep(150); }
    const base = `http://127.0.0.1:${port}`;
    const ar = await fetch(base + "/api/artifact/write", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ case: "smoke", path: "research/x.json", content: '{"a":1}' }) });
    assert.strictEqual(ar.status, 200);
    const aj = await ar.json();
    assert.strictEqual(aj.ok, true);
    assert.ok(aj.sha256);
    const er = await fetch(base + "/api/evidence/append", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ case: "smoke", record: { url: "u", field: "f", value: 1 } }) });
    assert.strictEqual(er.status, 200);
    const ej = await er.json();
    assert.strictEqual(ej.evidenceId, "S1");
    console.log("ALL PASS test-artifact-api");
  } finally {
    try { child.kill("SIGTERM"); } catch (e) {}
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
  }
})().catch(e => { console.error("FAIL", e && e.stack || e); process.exit(1); });
