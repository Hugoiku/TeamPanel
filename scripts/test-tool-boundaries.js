#!/usr/bin/env node
"use strict";
const assert = require("assert");
const gateway = require("./tool-gateway");
(async () => {
  let r = await gateway.invoke("plan.create", { case: "x", agent: "macro", steps: [{ id: "S1" }] }, { actor: "macro" });
  assert.strictEqual(r.status, 403, JSON.stringify(r));
  r = await gateway.invoke("data.request", { case: "x", needId: "N1" }, { actor: "audit" });
  assert.strictEqual(r.status, 403, JSON.stringify(r));
  r = await gateway.invoke("work.create", { case: "x", nodeId: "n1" }, { actor: "industry" });
  assert.strictEqual(r.status, 403, JSON.stringify(r));
  console.log("ALL PASS test-tool-boundaries");
})().catch(e => { console.error("FAIL", e); process.exit(1); });
