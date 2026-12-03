#!/usr/bin/env node
"use strict";
/** test-data-request — 统一 data.request + source promote（临时 broker） */
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { spawn } = require("child_process");
const assert = require("assert");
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
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
async function waitHealth(port) {
  for (let i = 0; i < 80; i++) {
    try { const r = await api(port, "GET", "/api/health"); if (r.status === 200) return; } catch (e) {}
    await sleep(150);
  }
  throw new Error("broker not up");
}
(async () => {
  process.env.SEARCH_PROVIDER = "mock";
  const tmp = fs.mkdtempSync(path.join(ROOT, "runtime/test-data-request-"));
  fs.cpSync(path.join(ROOT, "config"), path.join(tmp, "config"), { recursive: true });
  const port = 8300 + Math.floor(Math.random() * 60);
  const child = spawn(process.execPath, [path.join(ROOT, "runtime/server/broker.js"), "--port", String(port), "--root", tmp],
    { cwd: ROOT, stdio: "ignore", env: Object.assign({}, process.env,
      { SEARCH_PROVIDER: "mock", DESK_KNOWLEDGE_DIR: path.join(tmp, "knowledge") }) });
  try {
    await waitHealth(port);
    const CASE = "data-request-test";
    const n1 = await api(port, "POST", "/api/need", { case: CASE, agent: "macro", kind: "data",
      title: "CPI 测试缺口", autoCollect: false,
      spec: { items: [{ indicator: "CPI 同比", definition: "居民消费价格同比", source: "统计局", frequency: "月", range: "2025-01..2026-10", unit: "%", format: "CSV: period,value" }] } });
    const needId = n1.body.need.id;
    const r1 = await api(port, "POST", "/api/data/request", { case: CASE, needId, itemIndex: 0 });
    assert.strictEqual(r1.status, 200, JSON.stringify(r1.body));
    assert.strictEqual(r1.body.kind, "data_job", JSON.stringify(r1.body));
    assert.strictEqual(r1.body.metric, "macro.cpi");
    assert.strictEqual(r1.body.sourceId, "eastmoney-cpi");
    console.log("PASS 1 data.request chooses DataJob/connector for registered metric");

    const n2 = await api(port, "POST", "/api/need", { case: CASE, agent: "industry", kind: "data",
      title: "未知数据缺口", autoCollect: false,
      spec: { items: [{ indicator: "某未注册指标", definition: "测试", source: "网页", frequency: "年", range: "2025A", unit: "%", format: "CSV: year,value" }] } });
    const r2 = await api(port, "POST", "/api/data/request", { case: CASE, needId: n2.body.need.id, itemIndex: 0,
      url: "https://example.com/data" });
    assert.strictEqual(r2.status, 200, JSON.stringify(r2.body));
    assert.strictEqual(r2.body.kind, "data_task", JSON.stringify(r2.body));
    console.log("PASS 2 unknown metric + URL falls back to DataTask");

    const n2b = await api(port, "POST", "/api/need", { case: CASE, agent: "industry", kind: "data",
      title: "自动搜索缺口", autoCollect: false,
      spec: { items: [{ indicator: "某未注册指标", definition: "测试", source: "网页", frequency: "年", range: "2025A", unit: "%" }] } });
    const r2b = await api(port, "POST", "/api/data/request", { case: CASE, needId: n2b.body.need.id, itemIndex: 0,
      auto: true, mockHtml: "<html><head><title>2026Q3 监管指标</title></head><body>" +
        "<a href='/files/2026q3.xls'>2026Q3 监管指标表</a>" +
        "<table><tr><th>指标</th><th>2026Q3</th></tr><tr><td>不良贷款率</td><td>0.85%</td></tr></table>" +
        "</body></html>",
      mockResults: [
        { url: "https://www.nfra.gov.cn/2026q3.xls", title: "2026Q3 监管指标", authority: 4, rerank_score: 2.2, date: "2026-11-20" },
        { url: "https://example.com/old.xls", title: "旧数据", authority: 1, rerank_score: 0.5 }
      ] });
    assert.strictEqual(r2b.status, 200, JSON.stringify(r2b.body));
    assert.strictEqual(r2b.body.kind, "acquisition_candidates", JSON.stringify(r2b.body));
    assert.ok(r2b.body.candidates[0].url.includes("nfra.gov.cn"), JSON.stringify(r2b.body.candidates));
    assert.ok(Array.isArray(r2b.body.scans) && r2b.body.scans.length === 1, JSON.stringify(r2b.body.scans));
    assert.ok(r2b.body.scans[0].tables.length >= 1, JSON.stringify(r2b.body.scans[0]));
    console.log("PASS 2b data.request auto discovers candidates and scans page structure");

    const n2c = await api(port, "POST", "/api/need", { case: CASE, agent: "industry", kind: "data",
      title: "自动抽值缺口", autoCollect: false,
      spec: { items: [{ indicator: "不良贷款率", definition: "测试", source: "网页", frequency: "季", range: "2026Q3", unit: "%" }] } });
    const mockTable = "<table><tr><td>指标</td><td>不良贷款率</td></tr><tr><td>合计</td><td>0.85%</td></tr></table>";
    const r2c = await api(port, "POST", "/api/data/request", { case: CASE, needId: n2c.body.need.id, itemIndex: 0,
      auto: true, mockHtml: mockTable, mockResults: [
        { url: "https://www.nfra.gov.cn/2026q3.html", title: "2026Q3 监管指标", authority: 4, rerank_score: 2.2 }
      ] });
    assert.strictEqual(r2c.status, 200, JSON.stringify(r2c.body));
    assert.strictEqual(r2c.body.kind, "acquisition_record", JSON.stringify(r2c.body));
    assert.strictEqual(r2c.body.record.value, 0.85);
    assert.ok(r2c.body.evidence && /^S\d+$/.test(r2c.body.evidence.id), JSON.stringify(r2c.body.evidence));
    const needAfter = (await api(port, "GET", "/api/needs?case=" + encodeURIComponent(CASE))).body.needs.find(x => x.id === n2c.body.need.id);
    assert.strictEqual(needAfter.spec.items[0].status, "provided", JSON.stringify(needAfter.spec.items[0]));
    console.log("PASS 2c data.request auto extracts table value and writes evidence");

    const n2d = await api(port, "POST", "/api/need", { case: CASE, agent: "industry", kind: "data",
      title: "异步自动抽值缺口", autoCollect: false,
      spec: { items: [{ indicator: "不良贷款率", definition: "测试", source: "网页", frequency: "季", range: "2026Q3", unit: "%" }] } });
    const r2d = await api(port, "POST", "/api/data/request", { case: CASE, needId: n2d.body.need.id, itemIndex: 0,
      auto: true, async: true, mockHtml: mockTable, mockResults: [
        { url: "https://www.nfra.gov.cn/2026q3.html", title: "2026Q3 监管指标", authority: 4, rerank_score: 2.2 }
      ] });
    assert.strictEqual(r2d.status, 200, JSON.stringify(r2d.body));
    assert.strictEqual(r2d.body.kind, "acquisition_started", JSON.stringify(r2d.body));
    let at = null;
    for (let i = 0; i < 40; i++) {
      const q = await api(port, "GET", "/api/acquisition/get?id=" + encodeURIComponent(r2d.body.taskId));
      at = q.body.task;
      if (at && (at.status === "done" || at.status === "failed" || at.status === "candidates")) break;
      await sleep(100);
    }
    assert.strictEqual(at.status, "done", JSON.stringify(at));
    assert.strictEqual(at.result.record.value, 0.85, JSON.stringify(at.result));
    assert.ok(at.result.evidence && /^S\d+$/.test(at.result.evidence.id), JSON.stringify(at.result));
    console.log("PASS 2d async acquisition task writes evidence");

    const csvPath = path.join(tmp, "auto-table.csv");
    fs.writeFileSync(csvPath, "指标,2026Q3\n不良贷款率,0.85%\n");
    const n2e = await api(port, "POST", "/api/need", { case: CASE, agent: "industry", kind: "data",
      title: "CSV 自动抽值缺口", autoCollect: false,
      spec: { items: [{ indicator: "不良贷款率", definition: "测试", source: "文件", frequency: "季", range: "2026Q3", unit: "%" }] } });
    const r2e = await api(port, "POST", "/api/data/request", { case: CASE, needId: n2e.body.need.id, itemIndex: 0,
      auto: true, mockFile: csvPath, mockResults: [
        { url: "https://www.nfra.gov.cn/2026q3.csv", title: "2026Q3 数据", authority: 4, rerank_score: 2.2, type: "csv" }
      ] });
    assert.strictEqual(r2e.status, 200, JSON.stringify(r2e.body));
    assert.strictEqual(r2e.body.kind, "acquisition_record", JSON.stringify(r2e.body));
    assert.strictEqual(r2e.body.record.value, 0.85, JSON.stringify(r2e.body.record));
    assert.ok(r2e.body.evidence && /^S\d+$/.test(r2e.body.evidence.id), JSON.stringify(r2e.body.evidence));
    console.log("PASS 2e auto extracts CSV and writes evidence");

    const seriesPort = port + 100;
    const seriesSrv = http.createServer((req, res) => {
      const u = new URL(req.url, "http://x");
      const page = Number(u.searchParams.get("page") || 1);
      const records = page <= 3 ? [{ period: "2026-0" + page, value: page, unit: "%" }] : [];
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ records }));
    });
    await new Promise(r => seriesSrv.listen(seriesPort, "127.0.0.1", r));
    const n2f = await api(port, "POST", "/api/need", { case: CASE, agent: "industry", kind: "data",
      title: "分页序列缺口", autoCollect: false,
      spec: { items: [{ indicator: "不良贷款率", definition: "测试", source: "API", frequency: "月", range: "2026-01..2026-03", unit: "%" }] } });
    const r2f = await api(port, "POST", "/api/data/request", { case: CASE, needId: n2f.body.need.id, itemIndex: 0,
      auto: true, scan: false,
      series: { type: "page", param: "page", start: 1, maxPages: 5, recordsPath: "records", periodField: "period", valueField: "value" },
      mockResults: [{ url: "http://127.0.0.1:" + seriesPort + "/data", title: "分页数据", authority: 3, rerank_score: 2.0, type: "json" }] });
    seriesSrv.close();
    assert.strictEqual(r2f.status, 200, JSON.stringify(r2f.body));
    assert.strictEqual(r2f.body.kind, "acquisition_series", JSON.stringify(r2f.body));
    assert.strictEqual(r2f.body.series.records.rows.length, 3, JSON.stringify(r2f.body.series.records));
    assert.ok(r2f.body.series.evidence && /^S\d+$/.test(r2f.body.series.evidence.id));
    console.log("PASS 2f auto paginates series and writes evidence");

    const n2g = await api(port, "POST", "/api/need", { case: CASE, agent: "industry", kind: "data",
      title: "文章正文抽值缺口", autoCollect: false,
      spec: { items: [{ indicator: "动力电池销量", definition: "当月动力电池销量，不含储能", source: "文章", frequency: "月", range: "2026-10", unit: "GWh" }] } });
    const r2g = await api(port, "POST", "/api/data/request", { case: CASE, needId: n2g.body.need.id, itemIndex: 0,
      auto: true, scan: false, browser: false, mockResults: [
        { url: "https://example.test/battery", title: "动力电池月度信息", authority: 3, rerank_score: 2.0, type: "html",
          summary: "10月，我国动力电池销量为159.3GWh，占总销量69.1%，同比增长28.1%；储能电池销量为71.1GWh。" }
      ] });
    assert.strictEqual(r2g.status, 200, JSON.stringify(r2g.body));
    assert.strictEqual(r2g.body.kind, "acquisition_record", JSON.stringify(r2g.body));
    assert.strictEqual(r2g.body.record.value, 159.3, JSON.stringify(r2g.body.record));
    assert.strictEqual(r2g.body.record.unit, "GWh", JSON.stringify(r2g.body.record));
    assert.ok(r2g.body.evidence && /^S\d+$/.test(r2g.body.evidence.id));
    assert.strictEqual(r2g.body.evidence.source_tier, "media", JSON.stringify(r2g.body.evidence));
    console.log("PASS 2g auto extracts value from article summary text");

    const n2h = await api(port, "POST", "/api/need", { case: CASE, agent: "industry", kind: "data",
      title: "口径不一致缺口", autoCollect: false,
      spec: { items: [{ indicator: "动力电池产量", definition: "当月动力电池产量，不含储能", source: "网页", frequency: "月", range: "2026-10", unit: "GWh" }] } });
    const r2h = await api(port, "POST", "/api/data/request", { case: CASE, needId: n2h.body.need.id, itemIndex: 0,
      auto: true, scan: false, browser: false, mockResults: [
        { url: "https://example.test/total", title: "动力电池产量", authority: 3, rerank_score: 2.0, type: "html",
          summary: "10月，我国动力和储能电池合计产量为245.1GWh，同比增长43.6%。" }
      ] });
    assert.strictEqual(r2h.status, 200, JSON.stringify(r2h.body));
    assert.strictEqual(r2h.body.kind, "acquisition_scope_mismatch", JSON.stringify(r2h.body));
    assert.strictEqual(r2h.body.scopeMismatch.code, "scope_mismatch");
    let nScope = (await api(port, "GET", "/api/needs?case=" + encodeURIComponent(CASE))).body.needs.find(x => x.id === n2h.body.need.id);
    assert.ok(nScope.spec.items[0].scopeMismatch, JSON.stringify(nScope.spec.items[0]));
    const sc = await api(port, "POST", "/api/need/scope", { case: CASE, needId: n2h.body.need.id, itemIndex: 0, choice: "change" });
    assert.strictEqual(sc.status, 200, JSON.stringify(sc.body));
    assert.ok(sc.body.item.indicator && sc.body.item.indicator !== "动力电池产量", JSON.stringify(sc.body.item));
    nScope = (await api(port, "GET", "/api/needs?case=" + encodeURIComponent(CASE))).body.needs.find(x => x.id === n2h.body.need.id);
    assert.strictEqual(nScope.spec.items[0].scopeMismatch, undefined);
    assert.strictEqual(nScope.spec.items[0].scopeDecision.choice, "change");
    console.log("PASS 2h scope mismatch is flagged and user choice updates the requirement");

    const n2i = await api(port, "POST", "/api/need", { case: CASE, agent: "industry", kind: "data",
      title: "长度不足缺口", autoCollect: false,
      spec: { items: [{ indicator: "动力电池销量", definition: "月度序列", source: "网页", frequency: "月", range: "2026-01..2026-03", unit: "GWh" }] } });
    const r2i = await api(port, "POST", "/api/data/request", { case: CASE, needId: n2i.body.need.id, itemIndex: 0,
      auto: true, scan: false, browser: false, budget: { maxSearch: 1 }, mockResults: [
        { url: "https://example.test/one", title: "单期数据", authority: 3, rerank_score: 2.0, type: "html",
          summary: "2026年3月，动力电池销量为159.3GWh，同比增长28.1%。" }
      ] });
    assert.strictEqual(r2i.status, 200, JSON.stringify(r2i.body));
    assert.strictEqual(r2i.body.kind, "acquisition_partial", JSON.stringify(r2i.body));
    assert.strictEqual(r2i.body.coverage.expected, 3);
    assert.strictEqual(r2i.body.coverage.ok, false);
    let nCov = (await api(port, "GET", "/api/needs?case=" + encodeURIComponent(CASE))).body.needs.find(x => x.id === n2i.body.need.id);
    assert.ok(nCov.spec.items[0].coverage, JSON.stringify(nCov.spec.items[0]));
    assert.notStrictEqual(nCov.spec.items[0].status, "provided", JSON.stringify(nCov.spec.items[0]));
    console.log("PASS 2i insufficient length returns partial and does not close need");

    const n2j = await api(port, "POST", "/api/need", { case: CASE, agent: "industry", kind: "data",
      title: "自动补齐缺口", autoCollect: false,
      spec: { items: [{ indicator: "动力电池销量", definition: "月度序列", source: "网页", frequency: "月", range: "2026-01..2026-03", unit: "GWh" }] } });
    const r2j = await api(port, "POST", "/api/data/request", { case: CASE, needId: n2j.body.need.id, itemIndex: 0,
      auto: true, scan: false, browser: false, mockResults: [
        { url: "https://example.test/fill", title: "月度数据", authority: 3, rerank_score: 2.0, type: "html",
          summary: "动力电池销量为159.3GWh。" }
      ] });
    assert.strictEqual(r2j.status, 200, JSON.stringify(r2j.body));
    assert.strictEqual(r2j.body.kind, "acquisition_series", JSON.stringify(r2j.body));
    assert.strictEqual(r2j.body.series.records.length, 3, JSON.stringify(r2j.body.series));
    assert.ok(r2j.body.series.evidence && /^S\d+$/.test(r2j.body.series.evidence.id));
    let nFill = (await api(port, "GET", "/api/needs?case=" + encodeURIComponent(CASE))).body.needs.find(x => x.id === n2j.body.need.id);
    assert.strictEqual(nFill.spec.items[0].status, "provided", JSON.stringify(nFill.spec.items[0]));
    console.log("PASS 2j auto fills missing periods and writes aggregate evidence");

    const promote = await api(port, "POST", "/api/source/promote", { case: CASE, taskId: "DT-test",
      id: "promoted-test-json", name: "测试沉淀源", url: "https://example.com/api",
      metricId: "macro.cpi", kind: "json", periodField: "REPORT_DATE", valueField: "VALUE", unit: "%",
      license: { reportUse: false, redistribute: false } });
    assert.strictEqual(promote.status, 200, JSON.stringify(promote.body));
    assert(fs.existsSync(path.join(tmp, "config/sources/promoted-test-json.json")));
    const reg = JSON.parse(fs.readFileSync(path.join(tmp, "config/data/sources.json"), "utf8"));
    assert(reg.sources.some(s => s.id === "promoted-test-json"));
    const metrics = JSON.parse(fs.readFileSync(path.join(tmp, "config/data/metrics.json"), "utf8"));
    const cpi = metrics.metrics.find(m => m.id === "macro.cpi");
    assert(cpi.sources.indexOf("promoted-test-json") >= 0);
    assert.strictEqual(promote.body.registry.license.reportUse, false);
    console.log("PASS 3 source promote writes source/registry/metric mapping + license");

    const usageRec = await api(port, "POST", "/api/data/source-usage/record", { case: CASE,
      sourceId: "eastmoney-cpi", cost: 2, jobId: "DJ-test", status: "ok" });
    assert.strictEqual(usageRec.status, 200);
    const usageList = await api(port, "GET", "/api/data/source-usage");
    const er = (usageList.body.rows || []).find(x => x.sourceId === "eastmoney-cpi");
    assert(er && er.usedToday >= 2, JSON.stringify(er));
    console.log("PASS 4 source usage record + daily summary");

    const gw = await api(port, "POST", "/api/data/gateway", { case: CASE, sourceId: "eastmoney-cpi",
      metricId: "macro.cpi", query: { range: "2025-01..2026-10" }, jobId: "DJ-test" });
    assert.strictEqual(gw.status, 200, JSON.stringify(gw.body));
    assert(gw.body.ok && (gw.body.records || []).length > 0, JSON.stringify(gw.body).slice(0, 500));
    assert(gw.body.snapshot && gw.body.snapshot.id, "gateway snapshot missing");
    const gw2 = await api(port, "POST", "/api/data/gateway", { case: CASE, sourceId: "eastmoney-cpi",
      metricId: "macro.cpi", query: { range: "2025-01..2026-10" }, jobId: "DJ-test" });
    assert.strictEqual(gw2.body.cached, true, JSON.stringify(gw2.body).slice(0, 300));
    const gw3 = await api(port, "POST", "/api/data/gateway", { case: CASE, sourceId: "eastmoney-cpi",
      metricId: "macro.cpi", query: { range: "2025-01..2026-10" }, jobId: "DJ-test", forceRefresh: true });
    assert.strictEqual(gw3.body.cached, false, JSON.stringify(gw3.body).slice(0, 300));
    console.log("PASS 5 data gateway returns records + snapshot + idempotency/forceRefresh");

    const probe = await api(port, "POST", "/api/data/source-probe", { sourceId: "eastmoney-cpi", metricId: "macro.cpi" });
    assert.strictEqual(probe.status, 200, JSON.stringify(probe.body));
    assert(probe.body.probe && probe.body.probe.ok && probe.body.probe.count > 0, JSON.stringify(probe.body));
    console.log("PASS 6 source probe returns real sample records");

    const matrix = await api(port, "GET", "/api/data/source-matrix");
    const row = (matrix.body.rows || []).find(x => x.id === "eastmoney-cpi");
    assert(row && row.structured === true && (row.metrics || []).indexOf("macro.cpi") >= 0, JSON.stringify(row));
    console.log("PASS 7 source matrix exposes coverage/structured/sampleProbe");

    const policy = require("./source-policy");
    const health = require("./source-health");
    const regSrc = health.loadRegistry();
    const account = regSrc.find(s => s.id === "mysteel");
    const ca = policy.checkSource(account, {});
    assert.strictEqual(ca.code, "needs_credential", JSON.stringify(ca));
    const credit = regSrc.find(s => s.id === "tushare");
    const cc = policy.checkSource(credit, { allowPaid: false });
    assert.strictEqual(cc.code, "needs_paid_approval", JSON.stringify(cc));
    const mof = regSrc.find(s => s.id === "mof");
    const sm = policy.selectSource({ id: "macro.cpi", sources: ["mof"] }, [mof], { requireStructured: true });
    assert(!sm.source && sm.skipped.some(x => x.code === "not_structured"), JSON.stringify(sm));
    console.log("PASS 8 credential/paid policy + non-structured source filtering");
    console.log("ALL PASS test-data-request");
  } finally {
    try { child.kill("SIGTERM"); } catch (e) {}
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
  }
})().catch(e => { console.error("FAIL", (e && e.stack) || e); process.exit(1); });
