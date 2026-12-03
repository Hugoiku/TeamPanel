#!/usr/bin/env node
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const assert = require("assert");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "acq-store-"));
process.env.DESK_ACQ_STORE = dir;
const store = require("./acquisition/task-store");
store.save({ id: "AA1", case: "c1", status: "running", createdAt: "2026-01-01T00:00:00Z" });
let all = store.loadAll();
assert.strictEqual(all.length, 1);
assert.strictEqual(all[0].status, "interrupted");
store.save({ id: "AA2", case: "c1", status: "done", createdAt: "2026-01-02T00:00:00Z" });
all = store.loadAll();
assert.strictEqual(all.find(x => x.id === "AA2").status, "done");
fs.rmSync(dir, { recursive: true, force: true });
console.log("ALL PASS test-task-store");
