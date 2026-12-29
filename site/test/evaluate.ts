// Quality of the engine on the corpus (local data only): node test/evaluate.ts [dev|test]
import { readFileSync, writeFileSync } from 'node:fs'
import { Engine } from '../src/engine.ts'
const root = new URL('../..', import.meta.url).pathname
const e = new Engine(JSON.parse(readFileSync(root + 'site/public/data/dict.json', 'utf8')))
const load = (s: string) => readFileSync(`${root}data/out/${s}.jsonl`, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
const join = (p: { text: string }[]) => p.map((x) => x.text).join(' ').replace(/ ([.,)])/g, '$1').replace(/’ /g, '’')
const split = process.argv[2] ?? 'dev'
writeFileSync(`${root}data/out/preds/site_${split}.jsonl`, load(split).map((r) => JSON.stringify({ src: r.avk, ref: r.fra, set: r.src, hyp: join(e.rough(e.tokens(r.avk))) })).join('\n') + '\n')
// False alarms on real text, and how many artificially broken adjectives are caught.
const st: Record<string, number> = {}; const ex: Record<string, string[]> = {}
let words = 0, broken = 0, caught = 0
for (const r of load('train')) {
  const tk = e.tokens(r.avk); words += tk.filter((t) => t.word).length
  for (const i of e.issues(tk)) { st[i.kind] = (st[i.kind] ?? 0) + 1; (ex[i.kind] ??= []).push(`${i.text}→${i.fixes.join('/')}`) }
  for (const t of tk) {
    if (!/^[a-z]{3,}f[aeiou]$/.test(t.text) || !t.readings.some((x) => x.tag === 'adj')) continue
    broken++
    const bad = r.avk.slice(0, t.end - 1) + (t.text.endsWith('a') ? 'o' : 'a') + r.avk.slice(t.end)
    if (e.issues(e.tokens(bad)).some((i) => i.kind === 'agreement' && i.start === t.start && i.fixes[0] === t.text)) caught++
  }
}
console.log('train words', words, 'issues', st, '| broken adjectives', broken, 'caught', caught)
for (const k in ex) console.log(k, ex[k].filter((_, i) => i % Math.ceil(ex[k].length / 22) === 0).join('  '))
