"""English glosses for the site: data/en/todo.tsv (rows asked for) + data/en/p*.txt (translations) -> site/public/data/en.json.
Translated from the French glosses by Claude (p1-p5) and DeepSeek (p6, corpus/translate_glosses.py). A leading "# " marks a definition, not a gloss."""
import json, pathlib
R = pathlib.Path(__file__).resolve().parents[1]
D = json.load(open(R / "site/public/data/dict.json"))
SHORT = {"verbe": "v", "nom": "n", "nom commun": "n", "adjectif": "a", "adverbe": "r", "conjonction": "c", "préposition": "p", "pronom": "pr", "déterminant": "d"}
en = [l.split(" ", 1)[1] for p in sorted((R / "data/en").glob("p*.txt")) for l in p.read_text().splitlines()]
todo = [l.split("\t") for l in (R / "data/en/todo.tsv").read_text().splitlines()]
assert len(en) == len(todo), (len(en), len(todo))
T = {(w, p, fr): e for (_, w, p, fr), e in zip(todo, en)}
out, used = {}, set()
for w, rows in D["lem"].items():
    r = []
    for x in rows:
        pos = D["pos"][x[0]]; k = (w, SHORT.get(pos, pos), "|".join(x[1].split("|")[:3]) if x[1] else "# " + x[2])
        e = T.get(k)
        if e: used.add(k)
        elif x[1].startswith("lettre "): e = "letter " + w[:1].lower()
        r.append(e or 0)
    if any(r): out[w] = r
for rows in D["irr"].values():                         # lemmas without an entry of their own, known from inflected forms
    for w, _, *g in rows:
        k = (w, "-", "|".join(g[0].split("|")[:3])) if g and g[0] and w not in D["lem"] else None
        if k in T: used.add(k); out[w] = [T[k]]
print("translated entries", len(used), "of", len(T), "| lemmas", len(out), "of", len(D["lem"]))
assert len(used) == len(T), list(set(T) - used)[:5]
(R / "site/public/data/en.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
