// Rough English against the Kotava-English sentence pairs of Tatoeba (test data only, never published).
import { readFileSync, writeFileSync } from 'node:fs'
import { Engine } from '../src/engine.ts'
const root = new URL('../../', import.meta.url).pathname, raw = root + 'data/raw/'
const json = (f: string) => JSON.parse(readFileSync(root + 'site/public/data/' + f, 'utf8'))
const e = new Engine(json('dict.json'), json('en.json'))
const rows = (f: string) => readFileSync(raw + f, 'utf8').trim().split('\n').map((l) => l.split('\t'))
const avk = new Map(rows('avk_sentences.tsv').map((r) => [r[0], r[2]])), eng = new Map(rows('eng_sentences_avk.tsv').map((r) => [r[0], r[2]]))
const out: string[] = []
let words = 0, french = 0, unknown = 0
for (const [a, b] of rows('avk-eng_links.tsv')) {
  const src = avk.get(a), ref = eng.get(b)
  if (!src || !ref) continue
  const t = e.tokens(src)
  for (const x of t) if (x.word && !x.name) { words++; if (!x.readings.length) unknown++; else if (e.best(x).french) french++ }
  out.push(JSON.stringify({ src, ref, set: 'tatoeba-en', hyp: e.rough(t).map((p) => p.text).join(' ').replace(/ ([.,!?;:])/g, '$1') }))
}
writeFileSync(root + 'data/out/preds/site_en.jsonl', out.join('\n') + '\n')
console.log(`${out.length} pairs, ${words} words: French only ${(100 * french / words).toFixed(1)}%, unknown ${(100 * unknown / words).toFixed(1)}%`)
