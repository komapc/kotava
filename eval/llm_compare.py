"""Compare LLMs on Kotava -> French, with and without our word analysis, through OpenRouter.
  python3 eval/llm_compare.py run --split dev --limit 20      # calls the models (needs a key)
  python3 eval/llm_compare.py report --split test
Key: $OPENROUTER_API_KEY or ~/.secrets/OPENROUTER_API_KEY. Answers are cached, so a rerun pays only for what is missing.
Spending over ALL runs is summed from the log; no new request starts if it could pass --cap (USD)."""
import argparse, collections, concurrent.futures as cf, hashlib, json, os, random, sys, threading, time, urllib.error, urllib.request
from pathlib import Path
R = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(R / "eval")); import metrics
API = os.environ.get("LLM_API", "https://openrouter.ai/api/v1/chat/completions")
LOG = Path(os.environ.get("LLM_LOG", R / "data/out/llm/log.jsonl"))
MODELS = {  # USD per 1M tokens in/out on 2026-12-29: used only to reserve money before a call
    "deepseek/deepseek-v4.1-flash-1214": (0.015, 0.06), "anthropic/claude-haiku-5.5": (0.1, 0.5),
    "moonshotai/kimi-k3.2-flash": (0.3, 1.2), "mistralai/mistral-large-4-0": (0.7, 2.1), "anthropic/claude-sonnet-5.6": (2, 10)}
# reasoning setting, max output tokens, parallel calls. Sonnet and Kimi cannot switch reasoning off; Mistral reasons by default.
CONF = collections.defaultdict(lambda: ({"enabled": False}, 700, 12), {
    "anthropic/claude-sonnet-5.6": ({"effort": "low"}, 3000, 8), "moonshotai/kimi-k3.2-flash": ({"effort": "low"}, 3000, 5),
    "mistralai/mistral-large-4-0": (None, 4000, 8)})
BASE = """Tu traduis du kotava (langue construite) vers le français. Réponds uniquement par la traduction française, sans commentaire.
N'invente rien : laisse tel quel, entre crochets, tout mot dont tu ne connais pas le sens. Si la phrase est absurde, traduis-la telle quelle."""
MEMO = BASE + """

On te donne aussi l'analyse de chaque mot : forme: lemme; nature; étiquette; sens possibles (plusieurs lectures séparées par « / », la plus probable d'abord). Choisis le sens selon le contexte.
Étiquettes : 1s 2s 3s 1p 2p 3p = personnes ; 4p = « nous » exclusif ; pres/past/fut = présent/passé/futur ; adj = voyelle d'accord avec le nom qui suit, sans valeur de sens ; part-act / part-pas = participe actif / passif.
Grammaire :
- « va » introduit le complément d'objet, souvent placé avant le verbe ; l'ordre des mots est libre, rétablis l'ordre français.
- Il n'y a pas d'article indéfini ni de pluriel obligatoire : choisis article et nombre selon le contexte.
- « zo » + verbe = passif, et « gan » introduit l'agent.
- « al » = action antérieure (accompli), « su » = vient de s'accomplir, « di » = action postérieure, « fu » = futur proche, « co » = conditionnel.
- « me » = négation, « ke » = de (complément de nom), « tir » = est."""
lock = threading.Lock(); spent = 0.0; held = 0.0

def key():
    k = os.environ.get("OPENROUTER_API_KEY"); p = Path.home() / ".secrets/OPENROUTER_API_KEY"
    k = k or (p.read_text().strip() if p.exists() else "")
    return k or sys.exit("no key: put it in ~/.secrets/OPENROUTER_API_KEY")
def rows(split, limit):
    a = [json.loads(l) for l in open(R / f"data/out/{split}.jsonl")]; b = [json.loads(l) for l in open(R / f"data/out/analysis_{split}.jsonl")]
    assert [x["avk"] for x in a] == [x["avk"] for x in b], "analysis file is stale: rerun export_analysis.ts"
    for x, y in zip(a, b): x["analysis"] = y["analysis"]
    if limit: a = random.Random(1).sample(a, limit)
    return a
def prompt(r, mode):
    return [{"role": "system", "content": MEMO if mode == "gloss" else BASE},
            {"role": "user", "content": r["avk"] + ("\n\nAnalyse :\n" + r["analysis"] if mode == "gloss" else "")}]
def ident(m, msgs): return hashlib.sha256(json.dumps([m, msgs], ensure_ascii=False).encode()).hexdigest()[:24]
def log():
    return [json.loads(l) for l in open(LOG)] if LOG.exists() else []
def save(e):
    LOG.parent.mkdir(parents=True, exist_ok=True)
    with open(LOG, "a") as f: f.write(json.dumps(e, ensure_ascii=False) + "\n")

def call(m, msgs, k, cap):
    global spent, held
    think, MAXTOK, _ = CONF[m]; pin, pout = MODELS[m]; worst = (sum(len(x["content"]) for x in msgs) * pin + MAXTOK * pout) / 1e6
    body = json.dumps({"model": m, "messages": msgs, "max_tokens": MAXTOK, "usage": {"include": True}, **({"reasoning": think} if think else {}),
                       **({"temperature": 0} if think == {"enabled": False} else {})}).encode()
    for n in range(6):
        with lock:
            if spent + held + worst > cap: return "cap"
            held += worst
        cost, e, wait = 0.0, None, 0
        try:
            q = urllib.request.Request(API, body, {"Authorization": "Bearer " + k, "Content-Type": "application/json"})
            d = json.load(urllib.request.urlopen(q, timeout=90))
            if "choices" not in d: raise ValueError(str(d.get("error"))[:200])
            u = d.get("usage") or {}; c = d["choices"][0]
            cost = u.get("cost"); cost = worst if cost is None else float(cost)
            e = {"id": ident(m, msgs), "model": m, "text": (c["message"].get("content") or "").strip(), "finish": c.get("finish_reason"), "cost": cost,
                 "in": u.get("prompt_tokens"), "out": u.get("completion_tokens"), "reason": (u.get("completion_tokens_details") or {}).get("reasoning_tokens"), "provider": d.get("provider")}
        except urllib.error.HTTPError as x:
            err = f"HTTP {x.code} {x.read()[:200]!r}"
            if x.code not in (408, 429, 500, 502, 503, 504): n = 9
            wait = min(float(x.headers.get("Retry-After") or 2 ** (n % 9 + 1)), 15)
        except Exception as x:                         # the answer may have been billed: count the worst case
            err, wait, cost = f"{type(x).__name__}: {x}", 2, worst
        with lock:
            held -= worst; spent += cost
            if e or cost: save(e or {"id": None, "model": m, "error": err, "cost": cost})
        if e: return "ok"
        if n == 9: return err
        time.sleep(wait)
    return err

def run(a):
    global spent
    k = key(); L = log(); spent = sum(e["cost"] for e in L); done = {e["id"] for e in L}; before = spent
    jobs = [(m, p) for r in rows(a.split, a.limit) for m in a.models for mode in a.modes for p in [prompt(r, mode)] if ident(m, p) not in done]
    print(f"{len(jobs)} calls to make, spent so far ${spent:.4f}, cap ${a.cap}")
    res = collections.Counter(); t = time.time()
    pools = {m: cf.ThreadPoolExecutor(CONF[m][2]) for m in a.models}
    for f in [pools[m].submit(lambda m=m, p=p: (m, call(m, p, k, a.cap))) for m, p in jobs]: res[f.result()] += 1
    for x, n in sorted(res.items()): print("  ", *x, n)
    print(f"spent in this run ${spent - before:.4f}, in all ${spent:.4f}, {time.time() - t:.0f} s")

def report(a):
    L = {e["id"]: e for e in log() if e["id"]}; rs = rows(a.split, a.limit); ref = [r["fra"] for r in rs]
    print(f"{a.split}, {len(rs)} sentences\n{'':44}chrF   [95% interval]  wikt  tatoeba  cost$  tok in/out  reasoning  cut")
    def line(name, hyp, es=()):
        rnd = random.Random(0); N = len(hyp); per = [[metrics._order_prec_rec([h], [f], 6), 1][0] for h, f in zip(hyp, ref)]
        def score(ix): return metrics._fbeta_from_totals([[sum(per[i][k][j] for i in ix) for j in range(4)] for k in range(6)], 2.0)
        bs = sorted(score([rnd.randrange(N) for _ in range(N)]) for _ in range(200))
        by = [score([i for i in range(N) if rs[i]["src"] == s]) for s in ("wikt", "tatoeba")]
        extra = f"{sum(e['cost'] for e in es):6.3f}  {sum(e['in'] or 0 for e in es)//N}/{sum(e['out'] or 0 for e in es)//N}  {sum(e['reason'] or 0 for e in es)//N}  {sum(e['finish'] == 'length' for e in es)}" if es else ""
        print(f"{name:42} {score(range(N)):5.1f}   [{bs[4]:.1f}–{bs[195]:.1f}]   {by[0]:5.1f}  {by[1]:5.1f}   {extra}")
    site = {(x["src"], x["ref"]): x["hyp"] for x in map(json.loads, open(R / f"data/out/preds/site_{a.split}.jsonl"))}
    line("rules (site, Rough French)", [site[r["avk"], r["fra"]] for r in rs])
    for m in a.models:
        for mode in a.modes:
            es = [L.get(ident(m, prompt(r, mode))) for r in rs]; miss = sum(e is None for e in es)
            if miss: print(f"{m} {mode}: {miss} answers missing, not scored"); continue
            line(f"{m.split('/')[1]} {mode}", [e["text"] for e in es], es)

p = argparse.ArgumentParser(); p.add_argument("cmd", choices=["run", "report"]); p.add_argument("--split", default="dev", choices=["dev", "test"])
p.add_argument("--limit", type=int, default=0); p.add_argument("--models", nargs="+", default=list(MODELS)); p.add_argument("--modes", nargs="+", default=["plain", "gloss"])
p.add_argument("--cap", type=float, default=3.0)
if __name__ == "__main__": a = p.parse_args(); {"run": run, "report": report}[a.cmd](a)
