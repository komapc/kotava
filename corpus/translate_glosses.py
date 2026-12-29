"""Translate French glosses to English with DeepSeek: data/out/missing_en.tsv -> new rows of data/en/todo.tsv and data/en/p6.txt.
Usage: translate_glosses.py CAP_USD [BATCH=50]. Then build_english.py. Every line is checked for its number; bad batches are left out: rerun with a smaller BATCH."""
import re, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
R = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(R / "eval")); import llm_compare as L
M = "deepseek/deepseek-v4.1-flash-1214"; L.CONF[M] = ({"enabled": False}, 1500, 6); CAP = float(sys.argv[1]); N = int((sys.argv + ["50"])[2])
SHORT = {"verbe": "v", "nom": "n", "nom commun": "n", "adjectif": "a", "adverbe": "r", "conjonction": "c", "préposition": "p", "pronom": "pr", "déterminant": "d"}
SYS = """You translate dictionary glosses from French to English. Each input line is: number, part of speech, French meanings separated by "|".
Answer with one line per input line: the number, a space, the English meanings separated by "|". Nothing else.
- Keep the same order; merge meanings that are the same in English. Be short, as in a pocket dictionary.
- Verbs: bare infinitive without "to" ("se souvenir de" -> "remember"; "avoir l’habitude de lire" -> "usually read"; "pouvoir lire" -> "can read"; "devoir lire" -> "have to read").
- Nouns without an article. Adjectives as adjectives. Animals and plants: the usual English name, otherwise the scientific one.
- "-" as part of speech means it is unknown: judge from the French."""
T = R / "data/en/todo.tsv"; have = {tuple(l.split("\t")[1:]) for l in T.read_text().splitlines()}; last = len(have) and int(T.read_text().splitlines()[-1].split("\t")[0])
todo = []
for l in (R / "data/out/missing_en.tsv").read_text().splitlines():
    w, p, g = l.split("\t"); k = (w, SHORT.get(p, p), g)
    if k not in have: have.add(k); todo.append((k, p))
B = [todo[i:i + N] for i in range(0, len(todo), N)]; k = L.key()
def msgs(b): return [{"role": "system", "content": SYS}, {"role": "user", "content": "\n".join(f"{i} {p}: {x[2]}" for i, (x, p) in enumerate(b, 1))}]
done = {e["id"] for e in L.log()}
with ThreadPoolExecutor(24) as ex: list(ex.map(lambda b: L.ident(M, msgs(b)) in done or L.call(M, msgs(b), k, CAP), B))
log = {e["id"]: e for e in L.log() if e["id"]}; new, bad = [], 0
for b in B:
    e = log.get(L.ident(M, msgs(b))); got = dict(re.findall(r"^(\d+) +(?:[\w-]+: )?(.+)$", e["text"] if e else "", re.M))
    if set(got) != {str(i) for i in range(1, len(b) + 1)}: bad += len(b); continue
    new += [(x, got[str(i)].strip()) for i, (x, _) in enumerate(b, 1)]
with open(T, "a") as t, open(R / "data/en/p6.txt", "a") as p:
    for i, (x, en) in enumerate(new, last + 1): t.write("\t".join((str(i), *x)) + "\n"); p.write(f"{i} {en}\n")
print("asked", len(todo), "written", len(new), "in bad batches", bad, "cost $%.4f" % L.spent)
