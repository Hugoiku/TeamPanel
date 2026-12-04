"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const ROOT = path.resolve(__dirname, "..");
function writeArtifact(caseId, rel, content) {
  // 仅在 Broker 启动的子进程里走 API；独立 CLI/测试没有 DESK_BROKER 时保留直写回退。
  if (!process.env.DESK_BROKER) {
    const abs = path.join(ROOT, "vault", String(caseId), String(rel));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, String(content == null ? "" : content));
    return { ok: true, fallback: true, case: caseId, path: rel };
  }
  const tmp = path.join(os.tmpdir(), "artifact-" + process.pid + "-" + Date.now() + ".txt");
  fs.writeFileSync(tmp, String(content == null ? "" : content));
  try {
    const r = spawnSync(process.execPath, [path.join(ROOT, "scripts/artifact-write.js"),
      "--case", String(caseId), "--path", String(rel), "--file", tmp],
      { cwd: ROOT, encoding: "utf8", timeout: 30000, env: process.env });
    let j = null; try { j = JSON.parse(String(r.stdout || "").trim().split("\n").pop()); } catch (e) {}
    if (r.status !== 0 || !j || !j.ok) throw new Error((j && j.error) || String(r.stderr || "").slice(0, 300) || "artifact write failed");
    return j;
  } finally { try { fs.unlinkSync(tmp); } catch (e) {} }
}
module.exports = { writeArtifact };
