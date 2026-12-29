// Dictionary rows that the texts use but that have no English yet, most frequent first: lemma, part of speech, French.
// With --all, every untranslated row of the dictionary follows.
// node test/missing_en.ts [--all] > ../data/out/missing_en.tsv ; then corpus/translate_glosses.py
import { readFileSync } from 'node:fs'
import { Engine, type Data, type English } from '../src/engine.ts'
const root = new URL('../../', import.meta.url).pathname
const json = (f: string) => JSON.parse(readFileSync(root + 'site/public/data/' + f, 'utf8'))
const d: Data = json('dict.json'), en: English = json('en.json'), e = new Engine(d, en)
const unlisted = new Map<string, string>()                 // lemmas without an entry: "-" as the part of speech
for (const rows of Object.values(d.irr)) for (const [lemma, , g] of rows) if (g && !Object.hasOwn(d.lem, lemma) && !unlisted.has(lemma)) unlisted.set(lemma, g)
const n = new Map<string, number>()
for (const f of ['train', 'dev', 'articles']) for (const l of readFileSync(`${root}data/out/${f}.jsonl`, 'utf8').trim().split('\n'))
  for (const t of e.tokens(JSON.parse(l).avk)) {
    const r = t.readings.length ? e.best(t) : undefined
    if (!r?.french) continue
    for (const w of r.lemma.split(' + ')) {
      if (Object.hasOwn(d.lem, w)) d.lem[w].forEach(([p, g], i) => { if (g && !en[w]?.[i]) add(w, d.pos[p], g) })
      else if (unlisted.has(w) && !en[w]) add(w, '-', unlisted.get(w)!)
    }
  }
function add(w: string, pos: string, g: string) { const k = [w, pos, g.split('|').slice(0, 3).join('|')].join('\t'); n.set(k, (n.get(k) ?? 0) + 1) }
if (process.argv.includes('--all')) {
  for (const [w, rows] of Object.entries(d.lem)) rows.forEach(([p, g], i) => { if (g && !en[w]?.[i]) add(w, d.pos[p], g) })
  for (const [w, g] of unlisted) if (!en[w]) add(w, '-', g)
}
console.log([...n].sort((a, b) => b[1] - a[1]).map(([k]) => k).join('\n'))
