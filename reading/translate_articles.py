"""Translate data/out/articles.jsonl with DeepSeek; answers are cached in the common log. Cap for one run: $0.02."""
import json, sys, collections
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
R = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(R / "eval")); import llm_compare as L
M = "deepseek/deepseek-v4.1-flash-1214"; L.CONF[M] = ({"enabled": False}, 2000, 6)
arts = [json.loads(l) for l in open(R / "data/out/articles.jsonl")]
for a, b in zip(arts, [json.loads(l) for l in open(R / "data/out/analysis_articles.jsonl")]): assert a["avk"] == b["avk"]; a["analysis"] = b["analysis"]
done = {e["id"] for e in L.log()}; P = [L.prompt(a, "gloss") for a in arts]; todo = [p for p in P if L.ident(M, p) not in done]
k = L.key()
with ThreadPoolExecutor(6) as ex: print(collections.Counter(ex.map(lambda p: L.call(M, p, k, 0.02), todo)), "cost $%.5f" % L.spent)
log = {e["id"]: e for e in L.log() if e["id"]}
for a, p in zip(arts, P):
    e = log.get(L.ident(M, p)); print("\n=====", a["title"], "| unknown words:", a["analysis"].count(": inconnu"), "of", a["analysis"].count("\n") + 1, "|", e and e["finish"]); print(a["avk"][:700]); print("--->"); print(e and e["text"])
