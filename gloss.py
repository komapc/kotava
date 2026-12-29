"""Interlinear dictionary gloss of Kotava text. Usage: gloss.py < text ; unknown words are marked ??"""
import collections, json, re, sys
from pathlib import Path
E = collections.defaultdict(list); G = {}
for l in open(Path(__file__).parent / "data/out/dict.jsonl"):
    e = json.loads(l); E[e["form"]].append(e)
    if not e["infl"] and e["glosses"]: G.setdefault(e["form"], e["glosses"])
END = {"l": "2s", "r": "3s", "t": "1p", "c": "2p", "d": "3p", "v": "4p"}
AC = dict(zip("aeiou", "áéíóú"))
def verb(w):
    """Analyse regular verb forms missing from the dictionary."""
    c = [(w[:-1] + AC[w[-2]], "pres")] if len(w) > 2 and w[-1] in END and w[-2] in AC else []
    if c:
        if len(w) > 4 and w[-3] in "yt" and w[-4] in AC: c.insert(0, (w[:-3][:-1] + AC[w[-4]], {"y": "past", "t": "fut"}[w[-3]]))
        for v, t in c:
            v = v if v in G else v[:-2] + v[-1]
            if v in G: return f"{G[v][0]}.{END[w[-1]]}.{t}"
    if len(w) > 3 and w[-1] in AC.values() and w[-2] in "yt" and w[:-2][:-1] + w[-1] in G:
        return f"{G[w[:-2][:-1] + w[-1]][0]}.1s.{ {'y': 'past', 't': 'fut'}[w[-2]]}"
def gloss(w):
    for f in (w, w.lower()):
        out = []
        for e in E.get(f, []):
            g = (G.get(e["lemma"]) or e["glosses"])[:2]
            out.append("/".join(g) + (f".{e['tag']}" if e["tag"] not in ("", "adj", "func") else "") if g else f"<{e['pos']}>")
        if out: return " | ".join(dict.fromkeys(out[:3]))
        if v := verb(f): return v
        if f and f[-1] in "aeiou" and f[:-1] in G: return "/".join(G[f[:-1]][:2])
    return "??"
if __name__ == "__main__":
    n = u = 0
    for line in sys.stdin:
        ws = re.findall(r"[^\W\d]+(?:-[^\W\d]+)*|\d+", line)
        if not ws: continue
        print("\n# " + line.strip()); o = []
        for w in ws:
            g = "=" if w.isdigit() else gloss(w); n += 1; u += g == "??"; o.append(f"{w}[{g}]")
        print("  " + " ".join(o))
    print(f"\nwords {n}, unknown {u}")
