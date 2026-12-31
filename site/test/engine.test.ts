import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Engine } from '../src/engine.ts'
import { conjugate } from '../src/english.ts'
const e = new Engine(JSON.parse(readFileSync(new URL('../public/data/dict.json', import.meta.url), 'utf8')))
const issues = (s: string) => e.issues(e.tokens(s)).map((i) => [i.kind, i.text, i.fixes[0]])
const tags = (w: string) => e.analyse(w).map((r) => `${r.lemma}:${r.tag}`)
test('verb forms', () => {
  assert.ok(tags('dankal').includes('danká:2s.pres'))
  assert.ok(tags('dankayar').includes('danká:3s.past'))
  assert.ok(tags('dankatá').includes('danká:1s.fut'))
})
test('wrong adjective vowel is reported with the right form', () => {
  assert.deepEqual(issues('warzafa teliz'), [['agreement', 'warzafa', 'warzaf']])
  assert.deepEqual(issues('warzaf teliz'), [])
})
test('missing accent', () => assert.ok(e.issues(e.tokens('jin iruba'))[0]?.fixes.includes('irubá')))
test('names in mid-sentence are not mistakes', () => assert.deepEqual(issues('Jin koe Bezannes tigí.'), []))
test('odd input does not crash', () => { for (const s of ['', '-', '’', '123', 'constructor toString __proto__', '😀 á', 'f', 'a-']) { const t = e.tokens(s); e.issues(t); e.rough(t) } })
test('issue positions match the text', () => { const s = 'Bato mona tir pinafa, voxen warzafa teliz.'; for (const i of e.issues(e.tokens(s))) assert.equal(s.slice(i.start, i.end), i.text) })
test('numerals', () => {
  for (const [w, g] of [['tol-decit-san-anyuste', '2018'], ['decit-lerd-decem-per-san-teve', '1976'], ['decem-balem-san-aluboye', '145'], ['tol-san-decitoy', '20000'], ['per-decemeafe', '700e'], ['bar-san-tandaf', 'de 31 ans']])
    assert.equal(e.analyse(w)[0]?.glosses[0], g, w)
  assert.equal(e.analyse('tol-tol').some((r) => r.glosses[0] === '4'), false)
})
test('derived words are guesses, listed words are not', () => {
  assert.ok(e.analyse('kotavaf')[0]?.guess); assert.ok(!e.analyse('warzaf')[0]?.guess)
})
test('past participles and gerunds are known', () => {
  for (const [w, l] of [['bakayan', 'baká'], ['trovgayan', 'trovgá'], ['kosuxedason', 'kosuxedá'], ['skuyun', 'skú']]) assert.ok(e.analyse(w).some((r) => r.lemma === l && r.tag.startsWith('part')), w)
})
const en = new Engine(JSON.parse(readFileSync(new URL('../public/data/dict.json', import.meta.url), 'utf8')), JSON.parse(readFileSync(new URL('../public/data/en.json', import.meta.url), 'utf8')))
test('English verb forms', () => {
  const c = (g: string, tag: string, o: { subject?: boolean; perfect?: boolean; passive?: boolean; neg?: string; cond?: boolean } = {}) => conjugate(g, tag, !!o.subject, !!o.perfect, !!o.passive, o.neg ?? '', !!o.cond)
  assert.equal(c('go', '3s.past'), 'went')
  assert.equal(c('carry', '3s.pres'), 'carries')
  assert.equal(c('see', '3s.pres', { neg: 'not' }), 'does not see')
  assert.equal(c('be', '1s.pres', { subject: true, neg: 'not' }), 'I am not')
  assert.equal(c('cancel', '3s.pres', { perfect: true, passive: true }), 'has been cancelled')
  assert.equal(c('be able to see', '3s.fut'), 'will be able to see')
  assert.equal(c('can see', '3p.pres', { neg: 'not' }), 'cannot see')
  assert.equal(c('usually eat', '3s.past'), 'usually ate')
  assert.equal(c('write', '1s.pres', { subject: true, cond: true, neg: 'not' }), 'I would not write')
  assert.equal(c('have to go', '3s.pres', { neg: 'no longer' }), 'no longer has to go')
})
test('English and French engines read the same words', () => {
  const s = 'Bato mona tir pinafa, voxen jin va in albá. Tol-decit-san-anyuste zo redur.'
  assert.deepEqual(en.tokens(s).filter((t) => t.readings.length).map((t) => en.best(t).lemma), e.tokens(s).filter((t) => t.readings.length).map((t) => e.best(t).lemma))
  assert.deepEqual(en.issues(en.tokens(s)), e.issues(e.tokens(s)))
})
test('a word without an English meaning keeps the French one and says so', () => {
  const rare = Object.keys(JSON.parse(readFileSync(new URL('../public/data/dict.json', import.meta.url), 'utf8')).lem).find((w) => en.analyse(w)[0]?.french)!
  assert.deepEqual(en.analyse(rare)[0].glosses, e.analyse(rare)[0].glosses)
  assert.ok(!e.analyse(rare)[0].french)
})
test('labels inside a gloss do not reach the rough English', () => {
  const s = en.rough(en.tokens('Va rin albá. Toklize aal ?')).map((p) => p.text).join(' ')
  assert.doesNotMatch(s, /singular|Where\?/)
})

test('total suffixes on nouns, adjectives and verbs', () => {
  const first = (w: string, x = e) => x.analyse(w)[0]
  assert.equal(first('ewalama').lemma, 'ewala + -m-'); assert.equal(first('ewalama').glosses[0], 'petit(e) île')
  assert.equal(first('ewalapa').glosses[0], 'grand(e) île'); assert.equal(first('ewalaja').glosses[0], 'mauvais(e) île')
  assert.equal(first('aptolkam').lemma, 'aptolk + -m-'); assert.equal(first('balkapon').lemma, 'balkon + -p-')
  assert.equal(first('kusackafa').lemma, 'kusaf + -ck-'); assert.equal(first('kusackafa').tag, 'adj')
  assert.equal(first('estumuyur').lemma, 'estú + -m-'); assert.equal(first('estumuyur').tag, '3s.past')
  assert.equal(first('trakupú').glosses[0], 'penser beaucoup à')
  assert.ok(first('ewalama').guess); assert.deepEqual(issues('Bat ewalam tir.').length, 1)
})
test('a name in mid-sentence is not read as a word with a total suffix', () => assert.ok(e.tokens('koe Valaam ewala')[1].name))
test('English for words that only their inflected forms mention', () => {
  assert.equal(en.analyse('jugemena')[0].glosses[0], 'desired'); assert.ok(!en.analyse('jugemena')[0].french)   // from the verb
  assert.ok(!en.analyse('vedeyafa')[0].french); assert.deepEqual(en.analyse('vedeyafa')[0].glosses, ['national'])  // translated
})
test('prefixes of mood', () => {
  const g = (w: string, x = e) => x.analyse(w)[0]?.glosses[0]
  for (const [w, fr, english] of [
    ['rodefulir', 'être en état de boire', 'be physically able to drink'], ['djupokulí', 'espérer boire', 'hope to drink'], ['fogesestur', 's’imaginer manger', 'imagine eating'],
    ['laxuyulir', 'risquer de boire', 'risk drinking'], ['gibekivar', 'passer son temps à craindre', 'keep fearing'], ['rodefestú', 'être en état de manger', 'be physically able to eat'], ['soblid', 'vivre', 'live'],
  ]) { assert.equal(g(w), fr); assert.equal(g(w, en), english) }
  assert.equal(e.analyse('gonomal')[0].lemma, 'gon- + omá')
})
test('me- negates any word', () => {
  assert.equal(en.analyse('metrelaf')[0].glosses[0], 'not short'); assert.equal(e.analyse('metrelaf')[0].lemma, 'me- + trelaf')
  assert.equal(en.analyse('someblir')[0].glosses[0], 'not live'); assert.match(en.rough(en.tokens('Kabay someblir.')).map((p) => p.text).join(' '), /does not live/)
  assert.match(e.rough(e.tokens('Kabay someblir.')).map((p) => p.text).join(' '), /ne vit pas/)
})
test('verbs of state made from adjectives', () => { assert.equal(en.analyse('tuyatkawer')[0].glosses[0], 'become furious'); assert.equal(en.analyse('tuyatkawer')[0].tag, '3s.pres') })
test('vuest- is short for vuestexa', () => {
  const s = '(en) vuest- : CITES', t = e.tokens(s)
  assert.equal(t.find((x) => x.text === 'vuest-')?.readings[0].lemma, 'vuestexa'); assert.equal(en.analyse('vuest-')[0].glosses[0], 'reference')
  assert.ok(!e.issues(t).some((i) => i.text.startsWith('vuest')))
})
test('adjectives made from nouns and verbs', () => {
  const g = (w: string, x = e) => x.analyse(w)[0]
  assert.equal(g('aptiskafa').lemma, 'apta + -iskaf'); assert.equal(g('aptiskafa').tag, 'adj'); assert.equal(g('aptiskafa').glosses[0], 'sans variété')
  assert.equal(g('lumkirafa').lemma, 'lum + -kiraf'); assert.equal(g('lumkirafa', en).glosses[0], 'with dimension')
  assert.equal(g('gratcakorafo').glosses[0], 'en forme de jupe'); assert.equal(g('tazukafa').lemma, 'tazuk + -f'); assert.equal(g('latinafa'), undefined)
  assert.equal(g('felinafa').glosses[0], 'dominé'); assert.equal(g('felinafa').lemma, 'felí + -naf')
  assert.ok(!g('vageiskaf').guess); assert.equal(g('vageiskaf').glosses[0], 'dévêtu')          // listed words keep their own meaning
  assert.equal(g('komars').lemma, 'kom + -rs-')
})
test('combined conjunctions', () => {
  for (const [w, lemma, fr, english] of [['voxis', 'vox + is', 'mais aussi', 'but also'], ['numaze', 'num + aze', 'et donc ensuite', 'and so afterwards'], ['voxisen', 'vox + isen', 'mais aussi', 'but also'], ['isnumen', 'is + numen', 'et donc', 'and so']]) {
    assert.equal(e.analyse(w)[0].lemma, lemma); assert.equal(e.analyse(w)[0].glosses[0], fr); assert.equal(en.analyse(w)[0].glosses[0], english)
  }
  assert.deepEqual(issues('Va iewafa gerlanta estuyú numaze ve akoleyé.'), [])
  assert.match(en.rough(en.tokens('Va eyelt voxis zolpa buré.')).map((p) => p.text).join(' '), /but also/)
  assert.ok(!e.analyse('voxen')[0].guess); assert.equal(e.analyse('isis').length, 0); assert.equal(e.analyse('nekisik')[0].lemma, 'nekí + -sik'); assert.ok(e.tokens('Jin koe Azis tigí.')[2].name)
})
