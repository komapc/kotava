"""Parse saved forum pages into data/raw/forum/posts.jsonl with a rough language label, and print who writes in Kotava."""
import collections, html, json, re
from pathlib import Path
R = Path(__file__).resolve().parent.parent / "data"; F = R / "raw/forum"
AVK = {json.loads(l)["form"] for l in open(R / "out/dict.jsonl")}
FR = set("le la les un une des du de et est que qui pas pour dans sur je tu il nous vous ce cette mais avec ne sont ou où en au aux plus se si bien tout être a à j c l d n s qu m".split())
def text(h):
    h = re.sub(r'(?s)<td class="quote">.*?</td>|<blockquote.*?</blockquote>', " ", h)
    return re.sub(r"[ \t\r\n]+", " ", html.unescape(re.sub(r"<[^>]+>", " ", h.replace("<br />", " ")))).strip()
def lang(t):
    w = [x.lower() for x in re.findall(r"[^\W\d_]+", t)]
    if len(w) < 4: return "short"
    a = sum(x in AVK and x not in FR for x in w) / len(w); f = sum(x in FR for x in w) / len(w)
    return "avk" if a > .6 and f < .15 else "fr" if f > .2 and a < .45 else "mixed"
P = {}
for p in sorted(F.glob("*.html")):
    s = p.read_text()
    if 'class="postbody"' in s:
        title = text((re.search(r'class="maintitle"[^>]*>(.*?)</a>', s, re.S) or [0, ""])[1])
        for b in re.split(r'(?=<span class="name"><a name=")', s)[1:]:
            i, who = re.match(r'<span class="name"><a name="(\d+)"></a><b>(.*?)</b>', b, re.S).groups()
            d = re.search(r"(?:Posté le|Staksayan|Envoyé|Posted)[^:<]*:\s*([^<&]*20\d\d[^<&]*)", b) or [0, "?"]; body = re.search(r'<span class="postbody">(.*?)</td>', b, re.S)
            P["2:" + i] = dict(id="2:" + i, thread=title, who=text(who), date=d[1].strip(), text=text(body[1].split("_________________")[0]) if body else "")
    else:
        title = text((re.search(r"<h2[^>]*>(.*?)</h2>", s, re.S) or [0, ""])[1])
        for b in re.split(r'(?=<p class="author">)', s)[1:]:
            i = re.search(r"#p(\d+)", b); who = re.search(r"<strong>(.*?)</strong>(.*?)</p>", b, re.S); body = re.search(r'<div class="content">(.*?)</div>', b, re.S)
            if i and who and body: P["3:" + i[1]] = dict(id="3:" + i[1], thread=title, who=text(who[1]), date=text(who[2]).strip("» "), text=text(body[1]))
for r in P.values(): r["lang"] = lang(r["text"])
with open(F / "posts.jsonl", "w") as f:
    for r in P.values(): f.write(json.dumps(r, ensure_ascii=False) + "\n")
if __name__ == "__main__":
    T = collections.defaultdict(list); [T[r["thread"]].append(r) for r in P.values()]
    print("posts", len(P), "threads", len(T), "authors", len({r["who"] for r in P.values()}), dict(collections.Counter(r["lang"] for r in P.values())))
    A = collections.defaultdict(collections.Counter); [A[r["who"]].update([r["lang"]]) for r in P.values()]
    for w, c in sorted(A.items(), key=lambda x: -(x[1]["avk"] + x[1]["mixed"]))[:20]: print("  ", w, dict(c))
    for t, r in sorted(T.items(), key=lambda x: -sum(y["lang"] == "avk" for y in x[1]))[:12]:
        print(t, "| posts", len(r), "| avk", sum(y["lang"] == "avk" for y in r), "| avk authors", len({y["who"] for y in r if y["lang"] == "avk"}), "|", r[0]["date"][:40])
