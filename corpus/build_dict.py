"""Parse Kotava sections into data/out/dict.jsonl: {"form","lemma","pos","infl","glosses","tag"}."""
import collections, html, json, re, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent / "data"
SEC = re.compile(r"^===\s*\{\{S\|([^|}]+)\|avk([^}]*)\}\}", re.M)
PERS = {"première": 1, "deuxième": 2, "troisième": 3, "quatrième": 4}

def clean(s):
    s = re.sub(r"<ref.*?(/>|</ref>)|<!--.*?-->", "", s, flags=re.S)
    s = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", s)
    s = re.sub(r"\{\{(?:lien|e|term|terme)\|([^{}|]*)[^{}]*\}\}", r"\1", s)
    s = re.sub(r"\{\{[^{}]*\}\}|'{2,}|<[^>]+>", "", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()

META = re.compile(r"^(particule|préposition|préfixe|suffixe|marque|conjonction|adverbe|pronom|déterminant|article) (de|d[’']|qui|servant|marquant|introdui|indiquant)", re.I)

def glosses(s, proper=False):
    """Short translations from a definition; [] when it only describes a grammatical function."""
    if META.match(s) or re.match(r"(La|Cette|Le) (préposition|particule|suffixe|préfixe)", s): return []
    s = re.sub(r"\([^()]*\)", "", s)
    out = []
    for g in re.split(r"[;,]|\.(?:\s|$)", s):
        g = g.strip(" .:")
        if g and len(g.split()) <= 6: out.append(g if proper else g[0].lower() + g[1:])
    return out

def tag(desc):
    d = desc.lower()
    m = re.search(r"(première|deuxième|troisième|quatrième) personne du (singulier|pluriel).*?(présent|passé|futur)", d)
    if m: return f"{PERS[m[1]]}{'s' if m[2] == 'singulier' else 'p'}.{ {'présent': 'pres', 'passé': 'past', 'futur': 'fut'}[m[3]]}"
    return "adj" if d.startswith("forme") else ""

def main(src):
    st, n = collections.Counter(), 0
    with open(R / "out/dict.jsonl", "w") as f:
        for l in open(src):
            p = json.loads(l); q = SEC.split(p["text"])
            for pos, rest, body in zip(q[1::3], q[2::3], q[3::3]):
                infl, body = "|flexion" in rest, re.split(r"^=", body, maxsplit=1, flags=re.M)[0]
                for line in re.findall(r"^#(?![*:#]) *(.+)$", body, re.M):
                    e = {"form": p["title"], "lemma": p["title"], "pos": pos.strip(), "infl": infl, "tag": ""}
                    if infl:
                        links = [x for x in re.findall(r"\[\[([^\]|#]+)#avk", line) if not x.endswith("-")]
                        g = re.findall(r"«\s*(.*?)\s*»", clean(line))
                        e |= {"lemma": links[0] if links else "", "glosses": glosses(g[0]) if g else [], "tag": tag(clean(line))}
                    else: e["glosses"] = glosses(clean(line), "propre" in pos)
                    if not e["glosses"] and not e["lemma"]: st["skipped"] += 1; continue
                    if not infl and not e["glosses"] and re.search(r"préposition|particule|conjonction", pos): e["tag"] = "func"
                    if not e["glosses"]: st["no gloss"] += 1
                    st[("form " if infl else "lemma ") + e["pos"]] += 1; n += 1
                    f.write(json.dumps(e, ensure_ascii=False) + "\n")
    print("entries", n); print(st.most_common(24))

if __name__ == "__main__": main(sys.argv[1] if len(sys.argv) > 1 else R / "raw/wikt_avk.jsonl")
