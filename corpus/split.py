"""Split pairs.jsonl into train/dev/test without leakage: whole sources and linked sentences stay together."""
import collections, hashlib, json, re
from pathlib import Path
O = Path(__file__).resolve().parent.parent / "data/out"
TARGET = {"test": {"wikt": 250, "tatoeba": 200}, "dev": {"wikt": 125, "tatoeba": 100}}
MAX_GROUP = 25   # bigger sources stay in train, so held-out sets cover many sources
NEAR = 0.7       # token Jaccard from which a train sentence counts as a near copy of a held-out one

rows = [json.loads(l) for l in open(O / "pairs.jsonl")]
toks = lambda s: re.findall(r"\w+", s.lower())
par = {}
def find(x):
    par.setdefault(x, x)
    while par[x] != x: par[x] = par[par[x]]; x = par[x]
    return x
def source(r):
    s = r["ref"]
    if r["src"] == "tatoeba" or not s: return None
    if m := re.search(r"(?:youtu\.be/|[?&]v=)([\w-]{11})", s): return "yt:" + m[1]
    if "Kotavusa Virda" in s and (m := re.search(r"(\d+)-e Otuk", s)): return "kv:" + m[1]
    return "ref:" + re.sub(r",?\s*page\s*\d+", "", s).strip().lower()
for i, r in enumerate(rows):
    for k in (("avk", *toks(r["avk"])), ("fra", *toks(r["fra"])), source(r)):
        if k: par[find(k)] = find(i)
groups = collections.defaultdict(list)
for i in range(len(rows)): groups[find(i)].append(i)

split, have = {}, {s: collections.Counter() for s in TARGET}
for g in sorted(groups.values(), key=lambda g: hashlib.sha1(rows[g[0]]["avk"].encode()).hexdigest()):
    srcs = {rows[i]["src"] for i in g}
    ok = len(srcs) == 1 and len(g) <= MAX_GROUP and all(rows[i]["src"] == "tatoeba" or rows[i]["ref"] for i in g)
    dst = "train"
    if ok:
        s = srcs.pop()
        dst = next((d for d in TARGET if have[d][s] + len(g) <= TARGET[d][s]), "train")
        if dst != "train": have[dst][s] += len(g)
    for i in g: split[i] = dst

held = [(set(toks(r[l])), l) for i, r in enumerate(rows) if split[i] != "train" for l in ("avk", "fra")]
held = [h for h in held if len(h[0]) >= 3]
near = 0
for i, r in enumerate(rows):
    if split[i] != "train": continue
    t = {l: set(toks(r[l])) for l in ("avk", "fra")}
    if any(len(h & t[l]) >= NEAR * len(h | t[l]) for h, l in held): split[i] = "dropped"; near += 1

for d in ("train", "dev", "test"):
    sel = [rows[i] for i in range(len(rows)) if split[i] == d]
    with open(O / f"{d}.jsonl", "w") as f:
        for r in sel: f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(d, len(sel), dict(collections.Counter(r["src"] for r in sel)), "sources", len({source(r) for r in sel if source(r)}),
          "avg avk words %.1f" % (sum(len(toks(r["avk"])) for r in sel) / len(sel)))
print("near copies dropped from train", near)
rd = {d: [json.loads(l) for l in open(O / f"{d}.jsonl")] for d in ("train", "dev", "test")}
for a, b in (("train", "dev"), ("train", "test"), ("dev", "test")):
    for f in (lambda r: " ".join(toks(r["avk"])), lambda r: " ".join(toks(r["fra"])), source):
        assert not ({f(r) for r in rd[a]} & {f(r) for r in rd[b]}) - {None}, (a, b)
print("leak check OK")
v = {t for r in rd["train"] for t in toks(r["avk"])}; tt = [t for r in rd["test"] for t in toks(r["avk"])]
print("test avk tokens unseen in train: %.1f%%" % (100 * sum(t not in v for t in tt) / len(tt)))
print("test rows by Luce Vergneaux", sum("Vergneaux" in r["ref"] for r in rd["test"]), "all", sum("Vergneaux" in r["ref"] for r in rows))
