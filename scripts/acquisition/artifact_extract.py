#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""artifact_extract.py — 从 xlsx/csv/txt/json/docx/pdf 中按指标别名取一个记录。"""
import sys, os, re, json, csv, zipfile
from lxml import html as LH

def cell(x): return re.sub(r"\s+", " ", str(x or "")).strip()

def table_rows_from_html(text):
    try: doc = LH.fromstring(text)
    except Exception: return []
    out = []
    for t in doc.xpath("//table"):
        for tr in t.xpath(".//tr"):
            cells = [cell(c.text_content()) for c in tr.xpath("./th|./td")]
            if cells: out.append(cells)
    return out

def rows_from_xlsx(path):
    out = []
    from openpyxl import load_workbook
    wb = load_workbook(path, read_only=True, data_only=True)
    for ws in wb.worksheets:
        for row in ws.iter_rows(values_only=True):
            out.append([cell(v) for v in row])
    return out

def rows_from_csv(path):
    with open(path, encoding="utf-8-sig", errors="ignore") as f:
        return [[cell(x) for x in row] for row in csv.reader(f)]

def rows_from_docx(path):
    out = []
    try:
        with zipfile.ZipFile(path) as z:
            xml = z.read("word/document.xml").decode("utf-8", "ignore")
        out.extend(table_rows_from_html(xml))
    except Exception: pass
    return out

def text_from_pdf(path):
    try:
        from pypdf import PdfReader
        return "\n".join((p.extract_text() or "") for p in PdfReader(path).pages)
    except Exception: return ""

def find_in_rows(rows, aliases, period):
    if not rows: return []
    header_row = -1; metric_col = -1
    for ri, row in enumerate(rows[:20]):
        for ci, c in enumerate(row):
            if any(a in c for a in aliases):
                header_row, metric_col = ri, ci; break
        if header_row >= 0: break
    if header_row >= 0:
        # 只有“别名在表头且同一列下方有数字”才算表头模式；否则按数据行标签处理。
        has_value = any(metric_col < len(rows[ri]) and
          re.fullmatch(r"-?\d+(?:\.\d+)?%?", rows[ri][metric_col].replace(",", ""))
          for ri in range(header_row + 1, min(len(rows), header_row + 80)))
        if not has_value: header_row = -1
    if header_row < 0:
      # 数据行本身包含指标名（如 CSV/XLSX 的“指标,数值”表）
      for ri, row in enumerate(rows[:80]):
          for ci, c in enumerate(row):
              if any(a in c for a in aliases):
                  header = rows[ri - 1] if ri > 0 else []
                  vc = -1
                  for hi, h in enumerate(header):
                      if period and period in h: vc = hi; break
                  if vc < 0:
                      for hi in range(ci + 1, len(row)):
                          if re.fullmatch(r"-?\d+(?:\.\d+)?%?", row[hi].replace(",", "")): vc = hi; break
                  if vc < 0: continue
                  raw = row[vc].replace(",", "").replace("%", "").strip()
                  if not re.fullmatch(r"-?\d+(?:\.\d+)?", raw): continue
                  return [{"row": ri, "label": row[0], "value": float(raw),
                    "unit": "%" if "%" in row[vc] or "率" in c else "",
                    "period": period, "isTotal": bool(re.search(r"合计|总计|全行|本公司", row[0])),
                    "candidates": []}]
      return []
    found = []
    for ri in range(header_row + 1, min(len(rows), header_row + 80)):
        row = rows[ri]
        if metric_col >= len(row): continue
        v = row[metric_col].replace(",", "").replace("%", "").strip()
        if not re.fullmatch(r"-?\d+(?:\.\d+)?", v): continue
        label = row[0] if row else ""
        found.append({"row": ri, "label": label, "value": float(v),
          "isTotal": bool(re.search(r"合计|总计|全行|本公司", label)),
          "unit": "%" if "%" in " ".join(rows[header_row]) or "率" in " ".join(rows[header_row]) else "",
          "period": period})
    if not found: return []
    best = next((x for x in found if x["isTotal"]), found[0])
    best["candidates"] = found[:5]
    return [best]

def find_in_text(text, aliases, period, expected_unit=""):
    for a in aliases:
        for m in re.finditer(re.escape(a), text):
            s = max(0, m.start() - 120); e = min(len(text), m.end() + 220)
            q = re.sub(r"\s+", " ", text[s:e])
            tail = text[m.end():m.end() + 80]
            nm = re.match(r"(?:为|达|约|：|:)?\s*(-?\d+(?:\.\d+)?)\s*(%|GWh|TWh|亿元|万元|bp)?", tail)
            if not nm: continue
            got_unit = nm.group(2) or ""
            if expected_unit and got_unit and got_unit.lower() != expected_unit.lower(): continue
            if expected_unit and not got_unit and re.match(r"\s*(?:同比|环比|增长|下降|增速)", tail): continue
            return [{"label": q[:120], "value": float(nm.group(1)), "unit": got_unit,
              "period": period, "quote": q, "isTotal": False}]
    return []

def extract(path, metric, period="", expected_unit=""):
    aliases = [a.strip() for a in metric.split("|") if a.strip()]
    ext = os.path.splitext(path)[1].lower()
    kind = ext.lstrip(".") or "unknown"
    if ext in (".xlsx", ".xlsm", ".xls"): rows = rows_from_xlsx(path)
    elif ext == ".csv": rows = rows_from_csv(path)
    elif ext == ".docx": rows = rows_from_docx(path)
    elif ext in (".txt", ".md", ".json"):
        text = open(path, encoding="utf-8", errors="ignore").read()
        if ext == ".json":
            try:
                j = json.loads(text)
                if isinstance(j, dict):
                    for k, v in j.items():
                        if any(a in cell(k) for a in aliases) and re.fullmatch(r"-?\d+(?:\.\d+)?", cell(v)):
                            return {"ok": True, "type": "json", "records": [{"label": cell(k), "value": float(cell(v)),
                              "unit": "%" if "率" in k else "", "period": period, "isTotal": False}]}
                rows = []
                def walk(x, d):
                    if d > 5: return
                    if isinstance(x, dict):
                        rows.append([cell(k) for k in x.keys()])
                        rows.append([cell(v) if not isinstance(v, (dict, list)) else "" for v in x.values()])
                        for v in x.values(): walk(v, d + 1)
                    elif isinstance(x, list):
                        for v in x: walk(v, d + 1)
                walk(j, 0)
            except Exception: rows = []
        else:
            rows = [[line] for line in text.splitlines() if line.strip()]
        recs = find_in_rows(rows, aliases, period) or find_in_text(text, aliases, period, expected_unit)
        return {"ok": True, "type": kind, "records": recs}
    elif ext == ".pdf":
        text = text_from_pdf(path)
        return {"ok": True, "type": "pdf", "records": find_in_text(text, aliases, period, expected_unit)}
    else: rows = []
    return {"ok": True, "type": kind, "records": find_in_rows(rows, aliases, period)}

if __name__ == "__main__":
    args = sys.argv[1:]
    def arg(k, d=""): return args[args.index("--" + k) + 1] if "--" + k in args else d
    try:
        print(json.dumps(extract(arg("file"), arg("metric"), arg("period"), arg("unit")), ensure_ascii=False))
    except Exception as e:
        print(json.dumps({"ok": False, "error": str(e)[:400]}, ensure_ascii=False)); sys.exit(1)
