"""Download raw Kotava-French data into data/raw (Tatoeba exports, fr.wiktionary pages with examples)."""
import bz2, gzip, json, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
RAW = Path(__file__).resolve().parent.parent / "data/raw"
H = {"User-Agent": "Mozilla/5.0 (compatible; corpus-research)", "Accept-Encoding": "gzip"}
API = "https://fr.wiktionary.org/w/api.php"
TB = "https://downloads.tatoeba.org/exports/per_language/"

def get(url, data=None):
    for i in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data, H), timeout=60) as r:
                b = r.read()
                return gzip.decompress(b) if r.headers.get("Content-Encoding") == "gzip" else b
        except urllib.error.HTTPError as e:
            if i == 5 or e.code not in (429, 500, 502, 503, 504): raise
            wait = e.headers.get("Retry-After", "")
            wait = int(wait) if wait.isdigit() else 5 * 2 ** i
            print("HTTP", e.code, "waiting", wait, flush=True)
            time.sleep(wait)

def api(**p):
    r = json.loads(get(API, urllib.parse.urlencode({**p, "format": "json", "formatversion": 2, "maxlag": 5}).encode()))
    if "error" in r: raise RuntimeError(r["error"])
    return r

def tatoeba(f):
    (RAW / f.split("/")[1].removesuffix(".bz2")).write_bytes(bz2.decompress(get(TB + f)))

def titles():
    out, c = [], {}
    while True:
        r = api(action="query", list="categorymembers", cmtitle="Catégorie:Exemples en kotava", cmlimit=500, cmnamespace=0, **c)
        out += [m["pageid"] for m in r["query"]["categorymembers"]]
        if "continue" not in r: return out
        c = r["continue"]

def pages(ids):
    r = api(action="query", prop="revisions", rvprop="content", rvslots="main", pageids="|".join(map(str, ids)))
    return [{"id": p["pageid"], "title": p["title"], "text": p["revisions"][0]["slots"]["main"]["content"]} for p in r["query"]["pages"] if "revisions" in p]

if __name__ == "__main__":
    # Tatoeba in parallel; Wikimedia strictly one request at a time (4 threads got HTTP 429).
    files = ("avk/avk_sentences.tsv.bz2", "avk/avk-fra_links.tsv.bz2", "fra/fra_sentences.tsv.bz2")
    with ThreadPoolExecutor(3) as ex:
        list(ex.map(tatoeba, [f for f in files if not (RAW / f.split("/")[1].removesuffix(".bz2")).exists()]))
    idf = RAW / "wikt_ids.json"
    if not idf.exists(): idf.write_text(json.dumps(titles()))
    ids, out = json.loads(idf.read_text()), RAW / "wikt_pages.jsonl"
    done = {json.loads(l)["id"] for l in open(out)} if out.exists() else set()
    todo = [i for i in ids if i not in done]
    with open(out, "a") as f:
        for i in range(0, len(todo), 50):
            for p in pages(todo[i:i+50]): f.write(json.dumps(p, ensure_ascii=False) + "\n")
            f.flush(); time.sleep(0.3)
    print("wiktionary pages", sum(1 for _ in open(out)), "of", len(ids))
