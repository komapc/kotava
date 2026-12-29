"""Word-by-word dictionary baseline, both directions. Uses only the dictionary, never the test pairs.
Usage: baseline_words.py [dev|test]"""
import collections, json, re, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import metrics
R = Path(__file__).resolve().parent.parent / "data"
load = lambda p: [json.loads(l) for l in open(p)] if p.exists() else []
D, TRAD, FORMS = load(R / "out/dict.jsonl"), load(R / "raw/wikt_trad.jsonl"), load(R / "raw/fra_forms.jsonl")
PRON = {"1s": "je", "2s": "tu", "3s": "il", "1p": "nous", "2p": "vous", "3p": "ils", "4p": "nous"}
END = {"1s": "", "2s": "l", "3s": "r", "1p": "t", "2p": "c", "3p": "d", "4p": "v"}
FT = {"pres": "présent", "past": "imparfait", "fut": "futur"}
PN = {"première": "1", "deuxième": "2", "troisième": "3"}
plain = str.maketrans("áéíóú", "aeiou")

def avk_forms(verb):
    """All indicative forms of a Kotava verb: {tag: form} (see Modèle:avk-conj)."""
    stem, v = verb[:-1], verb[-1]
    p = v.translate(plain); out = {}
    for t, c in (("pres", ""), ("past", "y"), ("fut", "t")):
        for k, e in END.items():
            base = stem + (p + c if c else "")
            out[f"{k}.{t}"] = base + (v if k == "1s" else p + e)
    return out

fconj, flem = {}, collections.defaultdict(list)
for x in FORMS:
    flem[x["form"].lower()].append((x["lemma"], x["pos"]))
    d = x["desc"].lower()
    for m in re.finditer(r"(première|deuxième|troisième) personne du (singulier|pluriel)[^.]*", d):
        for t, w in FT.items():
            if w in d and not re.search(r"subjonctif|conditionnel|impératif|participe|antérieur", d):
                fconj.setdefault((x["lemma"], PN[m[1]] + m[2][0] + "." + t), x["form"])

lex = {}
def add(form, val, prio):
    if form not in lex or prio < lex[form][0]: lex[form] = (prio, val)
rev = {}
def radd(fra, avk, pos, prio):
    k = fra.lower()
    if k not in rev or prio < rev[k][0]: rev[k] = (prio, avk, pos)
gl = {}
for e in D:
    if not e["infl"] and e["glosses"]: gl.setdefault(e["form"], e["glosses"][0])
verbs = set()
for e in D:
    if not e["infl"]:
        if not e["glosses"]:
            if e["tag"] == "func": add(e["form"], ("w", ""), 3)   # grammatical marker: no French word
            continue
        if e["pos"] == "verbe" and e["form"][-1] in "áéíóú": verbs.add(e["form"])
        else: add(e["form"], ("w", e["glosses"][0]), 0)
        for i, g in enumerate(e["glosses"]): radd(g, e["form"], e["pos"], 1 + i)
        if e["pos"].startswith("adj") and e["form"].endswith("f"):
            for v in "aeiou": add(e["form"] + v, ("w", e["glosses"][0]), 2)
    else:
        g = gl.get(e["lemma"]) or (e["glosses"] or [None])[0]
        if g and not e["tag"][1:2] in ("s", "p"): add(e["form"], ("w", g), 1)
for v in verbs:
    for t, f in avk_forms(v).items(): add(f, ("v", gl[v], t), 1)
for x in TRAD: radd(x["fra"], x["avk"], x["pos"], 0)

def avk2fra(s):
    out, unk = [], 0
    for w in re.findall(r"[\w’'-]+|[^\w\s]", s):
        e = lex.get(w) or lex.get(w.lower())
        if not e: out.append(w); unk += w[0].isalpha(); continue
        v = e[1]
        if v[0] == "w": out.append(v[1]); continue
        inf, t = v[1], v[2]; head, *tail = inf.split()
        refl = head.startswith(("se", "s’")) and tail
        key = t[:2].replace("4p", "1p")
        c = fconj.get((head, key + "." + t.split(".")[1]))
        out.append(" ".join(([PRON[t[:2]]] if not t.startswith("3") else []) + [c or head] + tail) if not refl else inf)
    return tidy(" ".join(out)), unk

def fra2avk(s):
    out, unk = [], 0
    for w in re.findall(r"\w+[’']|[\w-]+|[^\w\s]", s):
        k = w.lower().replace("'", "’")
        if k in ("ne", "n’"): continue
        if k == "pas": out.append("me"); continue
        k = re.sub(r"-(ci|là)$", "", {"d’": "de", "qu’": "que", "s’": "se", "m’": "me", "t’": "te", "c’": "ce"}.get(k, k))
        hit = rev.get(k)
        form = None
        if k in ("le", "la", "les", "l’", "un", "une", "des", "du", "je", "j’", "tu", "il", "on", "ils", "elles", "vous", "nous"): 
            continue   # Kotava has no articles; subject pronouns are carried by the verb
        for lem, pos in flem.get(k, []):
            r = rev.get(lem.lower())
            if not r: continue
            if pos == "verbe" and r[1][-1] in "áéíóú":
                tg = next((t for t in ftag.get((k, lem), [])), None)
                form = avk_forms(r[1]).get(tg, r[1]); break
            if not hit: form = r[1]; break
        if form is None and hit: form = hit[1]
        if form is None: form = w; unk += w[0].isalpha()
        out.append(form)
    return tidy(" ".join(out)), unk

def tidy(s):
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"\s+([.,;:!?…)])", r"\1", s); s = re.sub(r"(\w[’'])\s+", r"\1", s)
    return s[:1].upper() + s[1:]
ftag = collections.defaultdict(list)
for (lem, t), f in fconj.items(): ftag[(f.lower(), lem)].append(t)

if __name__ == "__main__":
    split = sys.argv[1] if len(sys.argv) > 1 else "dev"
    rows = load(R / f"out/{split}.jsonl"); (R / "out/preds").mkdir(exist_ok=True)
    for src, tgt, fn in (("avk", "fra", avk2fra), ("fra", "avk", fra2avk)):
        res = [fn(r[src]) for r in rows]; hyp = [h for h, _ in res]
        words = sum(len(re.findall(r"\b[^\W\d]", r[src])) for r in rows)
        with open(R / f"out/preds/words_{split}_{src}-{tgt}.jsonl", "w") as f:
            for r, h in zip(rows, hyp): f.write(json.dumps({"src": r[src], "ref": r[tgt], "hyp": h, "set": r["src"]}, ensure_ascii=False) + "\n")
        for name in ("all", "wikt", "tatoeba"):
            ix = [i for i, r in enumerate(rows) if name in ("all", r["src"])]
            H, F, S = [hyp[i] for i in ix], [rows[i][tgt] for i in ix], [rows[i][src] for i in ix]
            print(f"{split} {src}->{tgt} {name:8} n={len(ix)} chrF {metrics.corpus_chrf(H, F):.1f} BLEU {metrics.bleu(H, F):.1f} | copy-source chrF {metrics.corpus_chrf(S, F):.1f}")
        print(f"  unknown words {100 * sum(u for _, u in res) / words:.1f}%")
        for i in range(0, len(rows), len(rows) // 5): print("   ", rows[i][src], "=>", hyp[i], "| ref:", rows[i][tgt])
