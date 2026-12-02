#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""page_scan.py — 结构化扫描网页，不执行 JS。输出链接/表单/表格/访问类型。"""
import sys, os, json, re, urllib.request
from lxml import html as LH

def clean(s, n=300):
    return re.sub(r"\s+", " ", str(s or "")).strip()[:n]

def ext_of(url):
    p = re.split(r"[?#]", str(url or ""))[0]
    m = re.search(r"\.([a-z0-9]{1,8})$", p, re.I)
    return m.group(1).lower() if m else ""

def scan_html(raw, base_url=""):
    doc = LH.fromstring(raw)
    title = clean(doc.xpath("string(//title)") or "", 200)
    links, forms, tables, xhr = [], [], [], []
    for a in doc.xpath("//a[@href]"):
        href = a.get("href") or ""
        if not href or href.startswith(("javascript:", "mailto:", "#")):
            continue
        text = clean(a.text_content(), 160)
        typ = ext_of(href)
        links.append({"text": text, "href": href, "type": typ,
                      "download": typ in ("xls", "xlsx", "csv", "pdf", "docx", "txt", "json", "zip")})
    for f in doc.xpath("//form"):
        inputs = []
        for i in f.xpath(".//input|.//select|.//textarea"):
            inputs.append({"name": i.get("name") or "", "type": i.get("type") or i.tag,
                           "value": i.get("value") or ""})
        forms.append({"action": f.get("action") or "", "method": (f.get("method") or "get").lower(),
                      "inputs": inputs[:20]})
    for ti, t in enumerate(doc.xpath("//table")[:10]):
        rows = []
        for tr in t.xpath(".//tr")[:8]:
            cells = [clean(c.text_content(), 120) for c in tr.xpath("./th|./td")]
            if cells: rows.append(cells)
        if not rows: continue
        caption = clean(t.xpath("string(.//caption)") or "", 160)
        tables.append({"index": ti, "caption": caption, "headers": rows[0][:20],
                       "sampleRows": rows[1:6], "rowCountSample": len(rows)})
    for sc in doc.xpath("//script"):
        txt = sc.text_content() or ""
        for m in re.finditer(r"(?:fetch|axios|\$\\.get|\$\\.post)\s*\(\s*['\"]([^'\"]{3,300})", txt):
            xhr.append(m.group(1))
        if len(xhr) >= 10: break
    body_text = clean(doc.text_content(), 20000)
    body = body_text.lower()
    access = "public"
    if any(k in body for k in ("captcha", "验证码", "人机验证")):
        access = "captcha"
    elif any(k in body for k in ("付费", "订阅", "购买后查看", "paywall", "subscribe")):
        access = "paywall"
    elif doc.xpath("//input[@type='password']") or any(k in body for k in ("登录", "login", "sign in")):
        access = "login"
    return {"title": title, "baseUrl": base_url, "links": links[:50], "forms": forms[:10],
            "tables": tables, "text": body_text, "xhrHints": list(dict.fromkeys(xhr))[:10], "access": access}

def main():
    args = sys.argv[1:]
    def arg(k, d=""):
        return args[args.index("--" + k) + 1] if "--" + k in args else d
    raw, base = "", arg("url")
    if arg("html"):
        raw = open(arg("html"), encoding="utf-8", errors="ignore").read()
    elif base:
        req = urllib.request.Request(base, headers={"User-Agent": "AlphaDeskPageScan/1.0"})
        raw = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", "ignore")
    else:
        print(json.dumps({"ok": False, "error": "--html or --url required"})); sys.exit(2)
    try:
        out = scan_html(raw, base)
        out["ok"] = True
        print(json.dumps(out, ensure_ascii=False))
    except Exception as e:
        print(json.dumps({"ok": False, "error": str(e)[:300]}, ensure_ascii=False)); sys.exit(1)

if __name__ == "__main__":
    main()
