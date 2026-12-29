"""Pull Kotava data out of the fr.wiktionary multistream dump, in parallel.
data/raw/wikt_avk.jsonl  : {"title", "text"} = the Kotava section of each page
data/raw/wikt_trad.jsonl : {"fra", "avk", "pos"} = Kotava translations listed under French words
data/raw/fra_forms.jsonl : {"form", "lemma", "pos", "desc"} = French inflected forms"""
import bz2, html, json, re
from multiprocessing import Pool
from pathlib import Path
RAW = Path(__file__).resolve().parent.parent / "data/raw"
DUMP = next(RAW.glob("frwiktionary-*-multistream.xml.bz2")); IDX = next(RAW.glob("frwiktionary-*-index.txt.bz2"))
LANG = re.compile(r"^==\s*\{\{langue\|([\w-]+)\}\}\s*==\s*$", re.M)
POSF = re.compile(r"^===\s*\{\{S\|([^}]+)", re.M)
FL = re.compile(r"^#(?![*:#]) *(.*?\b(?:de|du verbe|d[’']).*?\[\[([^\]|#]+)[^\]]*\]\].*)$", re.M)
TR = re.compile(r"\{\{trad[+-]*\|avk\|([^|{}]+)")

def sections(t):
    p = LANG.split(t)
    return zip(p[1::2], p[2::2])

def work(span):
    a, b = span
    with open(DUMP, "rb") as f:
        f.seek(a); x = bz2.decompress(f.read(b - a)).decode()
    s, d, fl = [], [], []
    for page in x.split("<page>")[1:]:
        if "<ns>0</ns>" not in page or ("avk" not in page and "|fr|flexion" not in page): continue
        title = html.unescape(re.search(r"<title>(.*?)</title>", page)[1])
        m = re.search(r"<text[^>]*>(.*?)</text>", page, re.S)
        if not m: continue
        for lang, body in sections(html.unescape(m[1])):
            if lang == "avk": s.append({"title": title, "text": body})
            elif lang == "fr":
                q = POSF.split(body)
                for pos, part in zip(q[1::2], q[2::2]):
                    if "|flexion" in pos:
                        fl += [{"form": title, "lemma": l, "pos": pos.split("|")[0].strip(), "desc": re.sub(r"[\[\]']{2,}", "", x)} for x, l in FL.findall(part)]
                    pos = pos.split("|")[0]
                    d += [{"fra": title, "avk": w.strip(), "pos": pos.strip()} for w in TR.findall(part)]
    return s, d, fl

if __name__ == "__main__":
    off = sorted({int(l.split(b":", 1)[0]) for l in bz2.open(IDX)})
    step = off[::20]
    spans = list(zip(step, step[1:] + [None]))
    end = off[-1]
    # the last stream runs to the closing </mediawiki> stream; decompress handles concatenated streams
    spans[-1] = (spans[-1][0], DUMP.stat().st_size)
    ns = nd = nf = 0
    with Pool(6) as p, open(RAW / "wikt_avk.jsonl", "w") as f, open(RAW / "wikt_trad.jsonl", "w") as g, open(RAW / "fra_forms.jsonl", "w") as h:
        for s, d, fl in p.imap(work, spans):
            ns += len(s); nd += len(d); nf += len(fl)
            for r in fl: h.write(json.dumps(r, ensure_ascii=False) + "\n")
            for r in s: f.write(json.dumps(r, ensure_ascii=False) + "\n")
            for r in d: g.write(json.dumps(r, ensure_ascii=False) + "\n")
    print("kotava sections", ns, "| translations from French entries", nd, "| French forms", nf)
