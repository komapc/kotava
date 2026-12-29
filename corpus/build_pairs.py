"""Build deduplicated avk-fra pairs from data/raw into data/out/pairs.jsonl and print counts."""
import collections, html, json, re, unicodedata
from pathlib import Path
R = Path(__file__).resolve().parent.parent / "data"

def templates(t):
    """Yield the body of each {{exemple...}}, respecting nested braces."""
    for m in re.finditer(r"\{\{\s*exemple\s*(?=\|)", t, re.I):
        d, i = 1, m.end()
        while i < len(t) and d:
            if t.startswith("{{", i): d += 1; i += 2
            elif t.startswith("}}", i): d -= 1; i += 2
            else: i += 1
        if not d: yield t[m.end():i-2]

def args(b):
    parts, d, cur, i = [], 0, "", 0
    while i < len(b):
        two = b[i:i+2]
        if two in ("{{", "[["): d += 1; cur += two; i += 2
        elif two in ("}}", "]]"): d -= 1; cur += two; i += 2
        elif b[i] == "|" and d == 0: parts.append(cur); cur = ""; i += 1
        else: cur += b[i]; i += 1
    parts.append(cur)
    pos, named = [], {}
    for p in parts[1:]:
        m = re.match(r"\s*([\w-]+)\s*=(.*)", p, re.S)
        if m and m[1].isdigit(): named[m[1]] = m[2]
        elif m: named[m[1].lower()] = m[2]
        else: pos.append(p)
    for i, p in enumerate(pos, 1): named.setdefault(str(i), p)
    return named

def clean(s):
    s = re.sub(r"<ref.*?(/>|</ref>)|<!--.*?-->", "", s, flags=re.S)
    s = re.sub(r"<br\s*/?>", " ", s)
    s = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", s)
    s = re.sub(r"\{\{(?:lien|e|petites capitales|pc)\|([^{}|]*)[^{}]*\}\}", r"\1", s)
    s = re.sub(r"'{2,}|<[^>]+>", "", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()

def key(s): return re.sub(r"\W+", " ", unicodedata.normalize("NFC", s).lower()).strip()

rows, st = [], collections.Counter()
for l in open(R / "raw/wikt_pages.jsonl"):
    p = json.loads(l)
    for b in templates(p["text"]):
        a = args(b)
        if a.get("lang", "").strip() != "avk": continue
        st["wikt examples"] += 1
        avk, fra = clean(a.get("1", "")), clean(a.get("sens") or a.get("2", ""))
        if not avk or not fra: st["wikt without translation"] += 1; continue
        if "{{" in avk + fra: st["wikt leftover markup"] += 1; continue
        rows.append(dict(avk=avk, fra=fra, src="wikt", ref=clean(a.get("source", ""))))
sent = {}
for f in ("avk", "fra"):
    for l in open(R / f"raw/{f}_sentences.tsv"):
        i, _, t = l.rstrip("\n").split("\t", 2); sent[i] = t
for l in open(R / "raw/avk-fra_links.tsv"):
    a, b = l.split()[:2]
    if a in sent and b in sent: rows.append(dict(avk=sent[a], fra=sent[b], src="tatoeba", ref=a))
    else: st["tatoeba missing sentence"] += 1
seen, out = set(), []
for r in rows:
    st["raw " + r["src"]] += 1
    k = (key(r["avk"]), key(r["fra"]))
    if k in seen: st["dup " + r["src"]] += 1; continue
    if k[0] == k[1]: st["untranslated " + r["src"]] += 1; continue
    seen.add(k); out.append(r); st["clean " + r["src"]] += 1
with open(R / "out/pairs.jsonl", "w") as f:
    for r in out: f.write(json.dumps(r, ensure_ascii=False) + "\n")
for k, v in sorted(st.items()): print(k, v)
print("TOTAL", len(out), "| unique avk", len({key(r["avk"]) for r in out}), "| avk with >=3 words", sum(len(r["avk"].split()) >= 3 for r in out),
      "| avk words", sum(len(r["avk"].split()) for r in out), "| vocabulary", len({w for r in out for w in key(r["avk"]).split()}))
