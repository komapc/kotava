"""How often do candidate spell/grammar rules fire on (presumably correct) training text? Low rate = safe to show."""
import collections, json, re, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent
adj, noun, other, pron = {}, set(), set(), {}
for l in open(R / "data/out/dict.jsonl"):
    e = json.loads(l); p = e["pos"]
    if p.startswith(("adjectif", "déterminant", "article")) and "numéral" not in p:
        if e["infl"]: adj[e["form"]] = e["lemma"]
        else: adj.setdefault(e["form"], e["form"])
    elif p in ("nom", "nom commun") and not e["infl"]: noun.add(e["form"])
    else: other.add(e["form"])
V = "aeiou"; AC = dict(zip("áéíóú", V))
def want(n):
    c = AC.get(n[-1], n[-1]); return c if c in V else ""
st, bad = collections.Counter(), collections.Counter(); ex = []
for l in open(R / "data/out/train.jsonl"):
    r = json.loads(l); w = re.findall(r"[^\W\d]+(?:-[^\W\d]+)*|[^\w\s]", r["avk"])
    for a, b in zip(w, w[1:]):
        x, y = a.lower(), b.lower()
        if x[-1:] in V and x[:-1] in adj and x[-2:-1] == "f": lem, end = x[:-1], x[-1]
        elif x in adj and adj[x] == x and x.endswith("f"): lem, end = x, ""
        else: continue
        if y not in noun or y in other or y in adj: continue
        ok = end == want(y); st[(r["src"], ok)] += 1
        if not ok: ex.append((a, b, r["avk"][:90], r["fra"][:80]))
print("adjective + noun agreement (source, agrees):", dict(st)); print(len(ex)); [print("  ", *x, sep=" | ") for x in ex[:22]]
subj = {"jin": "1s", "rin": "2s", "in": "3s", "min": "1p", "win": "2p", "sin": "3p", "cin": "4p"}
