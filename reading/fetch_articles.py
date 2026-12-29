"""N random articles (fixed seed) from the avk.wikipedia dump -> data/out/articles.jsonl. Usage: fetch_articles.py N [seed]"""
import bz2, html, json, random, re, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent; N, seed = int(sys.argv[1]), int((sys.argv + ["1"])[2])
def plain(t):
    t = re.sub(r"<!--.*?-->|<ref[^>/]*/>|<ref.*?</ref>|<(gallery|math|timeline)\b.*?</\1>", "", t, flags=re.S)
    for _ in range(6): t = re.sub(r"\{\{[^{}]*\}\}|\{\|[^{}]*?\|\}", "", t, flags=re.S)
    for _ in range(3): t = re.sub(r"\[\[[^\[\]|:]*:[^\[\]]*\]\]", "", t)
    t = re.sub(r"\[\[(?:[^\[\]|]*\|)?([^\[\]|]*)\]\]", r"\1", t); t = re.sub(r"\[https?:\S+ ?([^\]]*)\]", r"\1", t)
    t = re.sub(r"'{2,}|<[^>]+>|__\w+__", "", t); keep = [l.strip() for l in t.split("\n") if l.strip() and l.strip()[0] not in "|{}!=*#:;"]
    return "\n".join(keep)
x = bz2.open(R / "data/raw/avkwiki.xml.bz2", "rt", encoding="utf-8").read(); A = []
for p in re.findall(r"<page>(.*?)</page>", x, re.S):
    if "<ns>0</ns>" not in p or "<redirect" in p: continue
    t = plain(html.unescape(html.unescape((re.search(r"<text[^>]*>(.*?)</text>", p, re.S) or ["", ""])[1])))
    if len(t) >= 500: A.append((html.unescape(re.search(r"<title>(.*?)</title>", p)[1]), t))
S = random.Random(seed).sample(sorted(A), N)
(R / "data/out/articles.jsonl").write_text("".join(json.dumps({"title": a, "avk": t[:1500].rsplit(".", 1)[0] + "."}, ensure_ascii=False) + "\n" for a, t in S))
print(len(A), "articles of 500+ characters;", [(a, len(t)) for a, t in S])
