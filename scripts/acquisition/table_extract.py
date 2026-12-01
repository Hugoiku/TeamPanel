#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""table_extract.py — 从 HTML 表格中按指标别名找目标行/列。"""
import sys, os, re, json
from lxml import html as LH

def cell(t):
    return re.sub(r"\s+", " ", t.text_content() if hasattr(t, "text_content") else str(t)).strip()

def parse(html_text, metric, period=""):
    doc = LH.fromstring(html_text)
    aliases = [a.strip() for a in metric.split("|") if a.strip()]
    out = []
    for ti, table in enumerate(doc.xpath("//table")):
        rows = []
        for tr in table.xpath(".//tr"):
            cells = [cell(c) for c in tr.xpath("./th|./td")]
            if cells: rows.append(cells)
        if len(rows) < 2: continue
        metric_col = -1; header_row = -1
        for ri in range(min(len(rows), 8)):
            trs = table.xpath(".//tr")[ri]
            cells = trs.xpath("./th|./td")
            col = 0
            for c in cells:
                txt = cell(c)
                span = int(c.get("colspan") or 1)
                if any(a in txt for a in aliases):
                    metric_col, header_row = col, ri; break
                col += span
            if metric_col >= 0: break
        if metric_col < 0: continue
        data_rows = []
        for ri in range(header_row + 1, min(len(rows), header_row + 30)):
            row = rows[ri]
            if metric_col >= len(row): continue
            v = row[metric_col].replace(",", "").replace("%", "").strip()
            if not re.fullmatch(r"-?\d+(?:\.\d+)?", v): continue
            label = row[0] if row else ""
            data_rows.append({"row": ri, "label": label, "value": float(v),
              "raw": rows[ri], "isTotal": bool(re.search(r"合计|总计|银行业金融机构合计", label))})
        if not data_rows: continue
        total = next((r for r in data_rows if r["isTotal"]), data_rows[0])
        unit = "%" if "%" in " ".join(rows[0] + [rows[header_row][metric_col] if metric_col < len(rows[header_row]) else ""]) or "率" in str(rows[header_row]) else ""
        out.append({"tableIndex": ti, "headerRow": header_row, "metricColumn": metric_col,
          "metricHeader": rows[header_row][metric_col] if metric_col < len(rows[header_row]) else "",
          "label": total["label"], "value": total["value"], "unit": unit,
          "period": period, "isTotal": total["isTotal"], "candidates": data_rows[:5]})
    return out

def main():
    args = sys.argv[1:]
    def arg(k, d=""): return args[args.index("--" + k) + 1] if "--" + k in args else d
    html_text = open(arg("html"), encoding="utf-8", errors="ignore").read()
    metric = arg("metric")
    if not metric:
        print(json.dumps({"ok": False, "error": "--metric required"})); sys.exit(2)
    res = parse(html_text, metric, arg("period"))
    print(json.dumps({"ok": True, "records": res}, ensure_ascii=False))

if __name__ == "__main__":
    main()
