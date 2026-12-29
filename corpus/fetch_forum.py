"""Fetch the largest archived kotava.org forum pages (Wayback) and save posts to data/raw/forum/posts.jsonl."""
import html, json, re, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
F = Path(__file__).resolve().parent.parent / "data/raw/forum"; T0 = time.time(); LIMIT = int(sys.argv[1]) if len(sys.argv) > 1 else 55
H = {"User-Agent": "Mozilla/5.0 (compatible; corpus-research)"}
def get(u, t=25):
    b = urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=t).read()
    try: return b.decode("utf-8")
    except UnicodeDecodeError: return b.decode("cp1252", "replace")   # phpBB2 pages
def cdx(p, frm=""):
    q = urllib.parse.urlencode({"url": f"kotava.org/{p}/viewtopic.php*", "fl": "timestamp,original,length", "filter": "statuscode:200", "collapse": "urlkey", "limit": 1500})
    return [l.split() for l in get("http://web.archive.org/cdx/search/cdx?" + q, 50).splitlines()]
def pick(rows, n):
    best = {}
    for ts, u, ln in rows:
        k = re.search(r"[?&]t=(\d+)", u); k = ("t", k[1], (re.search(r"start=(\d+)", u) or [0, "0"])[1]) if k else ("len", ln)
        if k not in best or int(ln) > int(best[k][2]): best[k] = (ts, u, ln)
    return sorted(best.values(), key=lambda r: -int(r[2]))[:n]
def page(r):
    ts, u, _ = r; f = F / (ts + "_" + re.sub(r"\W+", "_", u.split("viewtopic.php")[1])[:80] + ".html")
    if not f.exists():
        if time.time() - T0 > LIMIT: return None
        try: f.write_text(get(f"http://web.archive.org/web/{ts}id_/{u}"))
        except Exception as e: print(type(e).__name__, str(e)[:80], flush=True); time.sleep(8); return None
        time.sleep(1.5)
    return f
if __name__ == "__main__":
    F.mkdir(parents=True, exist_ok=True); c = F / "cdx.json"
    if not c.exists():
        with ThreadPoolExecutor(2) as ex: c.write_text(json.dumps(list(ex.map(cdx, ["phpBB2", "phpBB3"]))))
    a, b = json.loads(c.read_text())
    with ThreadPoolExecutor(1) as ex: got = list(ex.map(page, pick(a, 25) + pick(b, 25)))
    print("snapshots listed", len(a), len(b), "| pages saved", sum(g is not None for g in got), "of", len(got))
