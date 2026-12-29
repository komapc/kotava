// Word analysis for the LLM comparison: node test/export_analysis.ts dev|test
import { readFileSync, writeFileSync } from 'node:fs'
import { Engine } from '../src/engine.ts'
const root = new URL('../..', import.meta.url).pathname
const e = new Engine(JSON.parse(readFileSync(root + 'site/public/data/dict.json', 'utf8')))
const s = process.argv[2]
const out = readFileSync(`${root}data/out/${s}.jsonl`, 'utf8').trim().split('\n').map((l) => {
  const avk = JSON.parse(l).avk
  return JSON.stringify({ avk, analysis: e.analysis(e.tokens(avk)) })
})
writeFileSync(`${root}data/out/analysis_${s}.jsonl`, out.join('\n') + '\n')
console.log(s, out.length)
