#!/usr/bin/env node
"use strict";
const fs = require("fs");
const http = require("http");
const path = require("path");
function arg(k, d) { const i = process.argv.indexOf("--" + k); return i >= 0 ? process.argv[i + 1] : d; }
const caseId = arg("case", process.env.DESK_CASE || "");
const rel = arg("path", "");
const file = arg("file", "");
if (!caseId || !rel || !file) { console.error("usage: artifact-write --case C --path P --file F"); process.exit(2); }
const content = fs.readFileSync(file, "utf8");
const broker = process.env.DESK_BROKER || "http://127.0.0.1:7801";
const u = new URL(broker + "/api/artifact/write");
const payload = JSON.stringify({ case: caseId, path: rel, content });
const headers = Object.assign({ "content-type": "application/json", "content-length": Buffer.byteLength(payload) },
  process.env.DESK_INTERNAL_SECRET ? { "x-desk-internal": process.env.DESK_INTERNAL_SECRET } : {},
  process.env.DESK_ACTOR_TOKEN ? { "x-desk-actor-token": process.env.DESK_ACTOR_TOKEN } : {});
const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: "POST", headers }, res => {
  let s = ""; res.on("data", d => s += d); res.on("end", () => {
    try { const j = JSON.parse(s); console.log(JSON.stringify(j)); process.exit(res.statusCode === 200 ? 0 : 1); }
    catch (e) { console.error(s); process.exit(1); }
  });
});
req.on("error", e => { console.error(String(e)); process.exit(1); });
req.write(payload); req.end();
