"""Export the dictionary for the site: site/public/data/dict.json.
{pos:[..], lem:{form:[[pos,"gloss|gloss",note?],..]}, irr:{form:[[lemma,tag],..]}, fr:{infinitive:[18 forms + past participle]}}
Regular verb and adjective forms are left out: site/src/engine.ts derives them. Source: fr.wiktionary, CC BY-SA 4.0."""
import collections, gzip, json, re, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(R / "corpus")); import build_dict as bd
PLAIN = str.maketrans("áéíóú", "aeiou"); V = "áéíóú"
KEYS = [f"{p}.{t}" for t in ("pres", "past", "fut") for p in ("1s", "2s", "3s", "1p", "2p", "3p")]
END = {"1s": "", "2s": "l", "3s": "r", "1p": "t", "2p": "c", "3p": "d", "4p": "v"}
def regular(lem, form, tag):
    if tag == "adj": return form[:-1] == lem and form[-1] in "aeiou"
    if "." not in tag or lem[-1:] not in V: return False
    k, t = tag.split("."); p = lem[-1].translate(PLAIN); base = lem[:-1] + ("" if t == "pres" else p + ("y" if t == "past" else "t"))
    return form == base + (lem[-1] if k == "1s" else p + END.get(k, "?"))
D = [json.loads(l) for l in open(R / "data/out/dict.jsonl")]
fixes = {(w, p): g.split("|") for w, p, g, _ in (l.split("\t") for l in (R / "data/fixes.tsv").read_text().splitlines() if l[:1] != "#")}
for e in D:                                            # hand corrections, data/fixes.tsv
    if not e["infl"]: e["glosses"] = fixes.get((e["form"], e["pos"]), e["glosses"])
notes = {}
for l in open(R / "data/raw/wikt_avk.jsonl"):          # definitions of purely grammatical words
    p = json.loads(l); q = bd.SEC.split(p["text"])
    for pos, rest, body in zip(q[1::3], q[2::3], q[3::3]):
        if re.search(r"préposition|particule|conjonction", pos) and "flexion" not in rest:
            for x in re.findall(r"^#(?![*:#]) *(.+)$", re.split(r"^=", body, maxsplit=1, flags=re.M)[0], re.M):
                notes.setdefault((p["title"], pos.strip()), bd.clean(x)[:160])
pos, lem, irr = [], collections.defaultdict(list), collections.defaultdict(list)
for e in D:
    if e["infl"]: continue
    if e["pos"] not in pos: pos.append(e["pos"])
    row = [pos.index(e["pos"]), "|".join(e["glosses"][:4])]
    if not e["glosses"]:
        n = notes.get((e["form"], e["pos"]))
        if not n: continue
        row.append(n)
    if row not in lem[e["form"]]: lem[e["form"]].append(row)
for e in D:
    if e["infl"] and e["lemma"] and e["lemma"] != e["form"] and not (e["lemma"] in lem and regular(e["lemma"], e["form"], e["tag"])):
        g = "|".join(e["glosses"][:3]) if e["lemma"] not in lem else ""
        row = [e["lemma"], e["tag"]] + ([g] if g else [])
        if row not in irr[e["form"]]: irr[e["form"]].append(row)
def head(g):
    m = re.match(r"(?:se |s[’'])(\S+)", g); return m[1] if m else g.split()[0]
heads = {"être", "avoir"} | {head(e["glosses"][0]) for e in D if not e["infl"] and e["pos"] == "verbe" and e["glosses"]}
PN = {"première": "1", "deuxième": "2", "troisième": "3"}; fr = {h: [""] * 19 for h in heads}
for l in open(R / "data/raw/fra_forms.jsonl"):
    x = json.loads(l)
    if x["lemma"] not in fr or not x["pos"].startswith("verbe"): continue
    d = x["desc"].lower(); t = fr[x["lemma"]]
    if "participe passé" in d and "féminin" not in d and "pluriel" not in d: t[18] = t[18] or x["form"]
    if re.search(r"subjonctif|conditionnel|impératif|participe|antérieur|passé simple", d): continue
    for a, b in re.findall(r"(première|deuxième|troisième) personne du (singulier|pluriel)", d):
        for w, k in (("présent", "pres"), ("imparfait", "past"), ("futur", "fut")):
            if w in d: i = KEYS.index(PN[a] + b[0] + "." + k); t[i] = t[i] or x["form"]
fr["avoir"][:6] = ["ai", "as", "a", "avons", "avez", "ont"]   # the page "a" does not parse
for h, x in {"prendre": "pris", "apprendre": "appris", "compromettre": "compromis", "démettre": "démis", "dériver": "dérivé"}.items():
    if h in fr: fr[h][18] = x                                 # missing or wrong in the French data
fr = {h: t for h, t in fr.items() if any(t)}
out = json.dumps({"pos": pos, "lem": lem, "irr": irr, "fr": fr}, ensure_ascii=False, separators=(",", ":"))
p = R / "site/public/data/dict.json"; p.write_text(out)
print("lemmas", len(lem), "irregular forms", len(irr), "French verbs", len(fr), "of", len(heads), "| MB %.1f, gzip %.2f" % (len(out.encode()) / 1e6, len(gzip.compress(out.encode())) / 1e6))
print("être", fr["être"], "\nchanter", fr["chanter"]); print({t: n for t, n in collections.Counter(r[1] for v in irr.values() for r in v).most_common(12)})
print("prefixes", [(k, r[1]) for k, v in lem.items() for r in v if pos[r[0]] == "préfixe"][:70])
