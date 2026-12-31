// Kotava reader engine: word analysis, rough French, and checks of the Kotava text.
// Glosses are French; with a second file of glosses the same code answers in English.
// Pure TypeScript without DOM, so node runs the same code in test/evaluate.ts.
import * as EN from './english.ts'
/** lemma → one entry per dictionary row: "gloss|gloss", "# definition", or 0 if not translated yet. */
export type English = Record<string, (string | 0)[]>
export interface Data {
  pos: string[]
  lem: Record<string, [number, string, string?][]>
  irr: Record<string, [string, string, string?][]>
  fr: Record<string, string[]>
}
export interface Reading {
  lemma: string
  pos: string
  tag: string          // "", "adj" (vowel agreement) or e.g. "3s.past"
  glosses: string[]
  note?: string        // definition of a purely grammatical word
  guess?: boolean      // built from parts, not listed in the dictionary
  french?: boolean     // English was asked for, but only the French gloss exists
}
export interface Token { text: string; start: number; end: number; word: boolean; readings: Reading[]; name?: boolean }
export interface Issue { start: number; end: number; kind: 'spelling' | 'agreement' | 'unknown'; text: string; message: string; fixes: string[] }

const ACC: Record<string, string> = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú' }
const PLAIN: Record<string, string> = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u' }
const END: Record<string, string> = { l: '2s', r: '3s', t: '1p', c: '2p', d: '3p', v: '4p' }
const FR_KEYS = ['pres', 'past', 'fut'].flatMap((t) => ['1s', '2s', '3s', '1p', '2p', '3p'].map((p) => `${p}.${t}`))
export const TAG_TEXT: Record<string, string> = {
  '1s': 'I', '2s': 'you (sg.)', '3s': 'he/she/it', '1p': 'we (incl.)', '2p': 'you (pl.)', '3p': 'they', '4p': 'we (excl.)',
  pres: 'present', past: 'past', fut: 'future', 'part-act': 'active participle', 'part-pas': 'passive participle', adj: 'agreement vowel',
}
type Say = (g: string) => string
// Prefixes of mood, from the prefix entries and the listed verbs of fr.wiktionary: before a consonant, before a vowel, French, English.
const MOOD: [string, string, Say, Say][] = [
  ['go', 'gon', (g) => `devoir ${g}`, (g) => `have to ${g}`],
  ['gode', 'godef', (g) => `avoir besoin de ${g}`, (g) => `need to ${g}`],
  ['gono', 'gonov', (g) => `être obligé de ${g}`, (g) => `be obliged to ${g}`],
  ['gove', 'goveb', (g) => `s’obliger à ${g}`, (g) => `force oneself to ${g}`],
  ['govo', 'govod', (g) => `se dépêcher de ${g}`, (g) => `hurry to ${g}`],
  ['ro', 'rot', (g) => `pouvoir ${g}`, (g) => `can ${g}`],
  ['rode', 'rodef', (g) => `être en état de ${g}`, (g) => `be physically able to ${g}`],
  ['rono', 'ronov', (g) => `avoir le droit de ${g}`, (g) => `be allowed to ${g}`],
  ['rove', 'roveb', (g) => `se permettre de ${g}`, (g) => `allow oneself to ${g}`],
  ['rovo', 'rovod', (g) => `avoir l’occasion de ${g}`, (g) => `have the opportunity to ${g}`],
  ['dju', 'djum', (g) => `vouloir ${g}`, (g) => `want to ${g}`],
  ['djuga', 'djugal', (g) => `désirer ${g}`, (g) => `wish to ${g}`],
  ['djuka', 'djukar', (g) => `aimer ${g}`, (g) => `like to ${g}`],
  ['djuku', 'djukur', (g) => `vouloir absolument ${g}`, (g) => `be determined to ${g}`],
  ['djupo', 'djupok', (g) => `espérer ${g}`, (g) => `hope to ${g}`],
  ['djupro', 'djuprog', (g) => `accepter de ${g}`, (g) => `be willing to ${g}`],
  ['gru', 'grup', (g) => `savoir ${g}`, (g) => `can ${g}`],
  ['grura', 'grurav', (g) => `apprendre à ${g}`, (g) => `learn to ${g}`],
  ['gi', 'gil', (g) => `avoir l’habitude de ${g}`, (g) => `usually ${g}`],
  ['gibe', 'gibed', (g) => `passer son temps à ${g}`, (g) => `keep ${EN.ing(g)}`],
  ['gita', 'gitab', (g) => `ne plus supporter de ${g}`, (g) => `be fed up with ${EN.ing(g)}`],
  ['la', 'lag', (g) => `essayer de ${g}`, (g) => `try to ${g}`],
  ['laju', 'lajup', (g) => `réussir à ${g}`, (g) => `manage to ${g}`],
  ['lasu', 'lasug', (g) => `s’efforcer de ${g}`, (g) => `strive to ${g}`],
  ['laxu', 'laxuy', (g) => `risquer de ${g}`, (g) => `risk ${EN.ing(g)}`],
  ['nu', 'nuv', (g) => `sembler ${g}`, (g) => `seem to ${g}`],
  ['nuji', 'nujid', (g) => `faire semblant de ${g}`, (g) => `pretend to ${g}`],
  ['nuru', 'nuruy', (g) => `affirmer ${g}`, (g) => `claim to ${g}`],
  ['fo', 'fol', (g) => `croire ${g}`, (g) => `think one can ${g}`],
  ['foge', 'foges', (g) => `s’imaginer ${g}`, (g) => `imagine ${EN.ing(g)}`],
  ['so', 'sok', (g) => g, (g) => g],                                                              // general truths
  ['co-', 'co-', (g) => `(cond.) ${g}`, (g) => `(would) ${g}`],
]
const PREFIX = [...MOOD].sort((a, b) => a[0].length - b[0].length).flatMap(([c, v, fr, en]): [string, boolean | null, Say, Say][] => (c === v ? [[c, null, fr, en]] : [[v, true, fr, en], [c, false, fr, en]]))
const elide = (g: string) => g.replace(/\b(de|ne) (?=[aeiouéèêàâîôœ])/g, (x) => x[0] + '’')
// Verbs made from an adjective: abdaf "humid" → tuabdá "make humid", tuabdawé "become humid".
const STATE: [string, Say, Say, Say, Say][] = [
  ['tu', (g) => `rendre ${g}`, (g) => `devenir ${g}`, (g) => `make ${g}`, (g) => `become ${g}`],
  ['gri', (g) => `faire cesser d’être ${g}`, (g) => `cesser d’être ${g}`, (g) => `make no longer ${g}`, (g) => `stop being ${g}`],
  ['dim', (g) => `rendre à nouveau ${g}`, (g) => `redevenir ${g}`, (g) => `make ${g} again`, (g) => `become ${g} again`],
  ['gu', (g) => `garder ${g}`, (g) => `rester ${g}`, (g) => `keep ${g}`, (g) => `stay ${g}`],
]
const SI: [string, string, string][] = [['decit', 'kilo', 'kilo'], ['celem', 'méga', 'mega'], ['felem', 'giga', 'giga'], ['tung', 'téra', 'tera'], ['decem', 'hecto', 'hecto'], ['sanea', 'déci', 'deci'], ['decemea', 'centi', 'centi'], ['decitea', 'milli', 'milli'], ['celemea', 'micro', 'micro'], ['felemea', 'nano', 'nano'], ['tungea', 'pico', 'pico']]
const UNITS = /^(mètre|gramme|litre|seconde|octet|watt|volt|hertz|joule|ampère|tonne|metre|meter|gram|liter|litre|second|byte|ampere|ton)s?$/
const DEGREE: [string, string][] = [['lolod', 'de plus en plus'], ['leled', 'de moins en moins'], ['lilid', 'toujours aussi'], ['lili', 'toujours aussi'], ['lolo', 'de plus en plus'], ['lele', 'de moins en moins'], ['lod', 'plus'], ['lo', 'plus'], ['led', 'moins'], ['le', 'moins'], ['lid', 'aussi'], ['li', 'aussi']]
const UNIT: Record<string, number> = { tan: 1, tol: 2, bar: 3, balem: 4, alub: 5, tev: 6, per: 7, anyust: 8, lerd: 9 }
const SCALE: Record<string, number> = { san: 10, decem: 100, decit: 1000, kun: 1e4, vunt: 1e5, celem: 1e6 }
/** tol-decit-san-anyust → 2018; NaN if the parts do not form a number. */
export function numeral(stem: string): number {
  let total = 0, group = 0, unit = 0
  for (const p of stem.split('-')) {
    if (Object.hasOwn(UNIT, p)) { if (unit) return NaN; unit = UNIT[p]; continue }
    if (!Object.hasOwn(SCALE, p)) return NaN
    const v = SCALE[p]
    if (v < 1000) { group += (unit || 1) * v } else { total += (group + unit || 1) * v; group = 0 }
    unit = 0
  }
  return total + group + unit
}
const NUM_END: [RegExp, string, (n: number) => string][] = [
  [/oy[aeiou]?$/, 'adjectif numéral', (n) => `${n}`], [/eaf[aeiou]?$/, 'adjectif', (n) => (n === 1 ? '1er' : `${n}e`)],
  [/daf[aeiou]?$/, 'adjectif', (n) => `de ${n} ans`], [/da$/, 'nom', (n) => `${n} ans`], [/eik$/, 'nom', (n) => `${n}e (personne)`],
  [/e$/, 'nom', (n) => `${n}`], [/$/, 'nom', (n) => `${n}`],
]
// Regular word formation: ending, replacement that gives the base, part of speech of the base, gloss.
type Rule = [RegExp, string[], RegExp, string, (g: string) => string]
const RULES: Rule[] = [
  [/uca$/, ['af', 'f'], /^adjectif/, 'nom', (g) => `caractère ${g}`],
  [/on$/, ['af', 'f'], /^adjectif/, 'adverbe', (g) => `de façon ${g}`],
  [/xo$/, [''], /^nom/, 'nom', (g) => `lieu de ${g}`],
  [/inda$/, [''], /^nom/, 'nom', (g) => `sorte de ${g}`],
  [/eem$/, [''], /^nom/, 'nom', (g) => `ensemble de ${g}`],
  [/ya$/, [''], /^nom/, 'nom', (g) => `${g} (f.)`],
  [/ye$/, [''], /^nom/, 'nom', (g) => `${g} (m.)`],
]
const VERBAL: [string, string, (g: string) => string][] = [
  ['ra', 'nom', (g) => `action de ${g}`], ['ks', 'nom', (g) => `chose obtenue par l’action de ${g}`], ['siki', 'nom', (g) => `instrument pour ${g}`],
  ['siko', 'nom', (g) => `appareil pour ${g}`], ['sik', 'nom', (g) => `personne qui fait : ${g}`], ['nik', 'nom', (g) => `personne qui subit : ${g}`],
]
// Adjectives made from nouns. Before a vowel the noun loses its final "a": apta → aptiskaf, but vage → vageiskaf, lum → lumkiraf.
const ADJECTIVE: [string, Say, Say][] = [
  ['iskaf', (g) => `sans ${g}`, (g) => `without ${g}`],
  ['kiraf', (g) => `avec ${g}`, (g) => `with ${g}`],
  ['koraf', (g) => `en forme de ${g}`, (g) => `shaped like ${g}`],
  ['toraf', (g) => `qui détruit ou mange : ${g}`, (g) => `that destroys or eats: ${g}`],
  ['famaf', (g) => `qui aime : ${g}`, (g) => `fond of: ${g}`],
  ['fimaf', (g) => `qui déteste : ${g}`, (g) => `that hates: ${g}`],
  ['enjaf', (g) => `à qui il manque : ${g}`, (g) => `missing: ${g}`],
  ['ukaf', (g) => `couleur ${g}`, (g) => `${g}-coloured`],
]
const TOTAL: [string, string][] = [['vol', 'contraire de :'], ['abdi', 'par avance :']]
// "Total" suffixes, added to any noun, adjective or verb: ewala → ewalama, aptolk → aptolkam, luvakaf → luvakamaf, estú → estumú.
// For each suffix: French for a noun, an adjective or adverb, a verb; then the same in English.
/** "penser à" + beaucoup → "penser beaucoup à" */
const after = (g: string, adverb: string) => g.replace(/( (?:à|de|sur|pour|avec|to|of|on|for|at|with|from|in|about))?$/, (prep) => ` ${adverb}${prep}`)
const INFIX: [string, Say[], Say[]][] = [
  ['ck', [(g) => `${g} ordinaire`, (g) => `moyennement ${g}`, (g) => after(g, 'modérément')], [(g) => `average ${g}`, (g) => `moderately ${g}`, (g) => after(g, 'moderately')]],
  ['ns', [(g) => `trop peu de ${g}`, (g) => `insuffisamment ${g}`, (g) => after(g, 'insuffisamment')], [(g) => `not enough ${g}`, (g) => `insufficiently ${g}`, (g) => after(g, 'too little')]],
  ['rs', [(g) => `trop de ${g}`, (g) => `trop ${g}`, (g) => after(g, 'trop')], [(g) => `too much ${g}`, (g) => `too ${g}`, (g) => after(g, 'too much')]],
  ['ny', [(g) => `bon(ne) ${g}`, (g) => `agréablement ${g}`, (g) => after(g, 'bien')], [(g) => `good ${g}`, (g) => `pleasantly ${g}`, (g) => after(g, 'well')]],
  ['j', [(g) => `mauvais(e) ${g}`, (g) => `désagréablement ${g}`, (g) => after(g, 'mal')], [(g) => `bad ${g}`, (g) => `unpleasantly ${g}`, (g) => after(g, 'badly')]],
  ['m', [(g) => `petit(e) ${g}`, (g) => `légèrement ${g}`, (g) => after(g, 'un peu')], [(g) => `small ${g}`, (g) => `slightly ${g}`, (g) => after(g, 'a little')]],
  ['p', [(g) => `grand(e) ${g}`, (g) => `très ${g}`, (g) => after(g, 'beaucoup')], [(g) => `big ${g}`, (g) => `very ${g}`, (g) => after(g, 'a lot')]],
]
/** Where a total suffix may be taken out of a word, and what is left: the vowel before it is repeated after it, or is a linking "a". */
function withoutInfix(w: string, x: string): string[] {
  const out: string[] = []
  for (let i = w.lastIndexOf(x); i > 2; i = w.lastIndexOf(x, i - 1)) {
    const v = w[i - 1], rest = w.slice(i + x.length), stem = w.slice(0, i - 1)
    if (!ACC[v]) continue
    if (rest && (rest[0] === v || rest[0] === ACC[v])) out.push(stem + rest)
    if (rest === 'on') out.push(stem + v + rest)
    if (v === 'a' && (!rest || rest === 'on')) out.push(stem + rest)
  }
  return out
}
// Linking conjunctions combine in pairs; only the last one takes the ending -e, -en or -u: vox + is → voxis "but also", num + aze → numaze "and so afterwards".
// French at the beginning and further on, then English.
const LINK: Record<string, [string, string, string, string]> = {
  is: ['et', 'aussi', 'and', 'also'], az: ['et puis', 'ensuite', 'and then', 'afterwards'], num: ['et donc', 'donc', 'and so', 'so'], vox: ['mais', 'mais', 'but', 'but'], vols: ['mais pas', 'mais pas', 'but not', 'but not'],
  nek: ['pourtant', 'pourtant', 'yet', 'yet'], ok: ['ou', 'ou', 'or', 'or'], ik: ['et/ou', 'et/ou', 'and/or', 'and/or'], mei: ['ni', 'ni', 'nor', 'nor'], kir: ['car', 'car', 'because', 'because'],
}
const LINKS = new RegExp(`^((?:${Object.keys(LINK).join('|')}){2})(?:en?|u)?$`)
/** Abbreviations end in a hyphen: vuest- stands for vuestexa "reference" in the source lists of Wikipedia articles. */
const ABBR: Record<string, string> = { 'vuest-': 'vuestexa' }
const SUBJECT: Record<string, string> = { '1s': 'je', '2s': 'tu', '1p': 'nous', '2p': 'vous', '4p': 'nous' }
const PRONOUNS = new Set(['jin', 'rin', 'in', 'min', 'win', 'sin', 'cin'])
const VOWEL = /[aeiou]$/
// Also pronouns and numerals take the vowel of the noun (in/ina, toloy/toloya).
const takesVowel = (pos: string) => /^(adjectif|déterminant|article|pronom)/.test(pos)
const isAdj = (pos: string) => /^(adjectif|déterminant|article)/.test(pos) && !pos.includes('numéral')

// The same wording in English, keyed like the French tables above.
const DEGREE_EN: Record<string, string> = { lolod: 'more and more', leled: 'less and less', lilid: 'still as', lili: 'still as', lolo: 'more and more', lele: 'less and less', lod: 'more', lo: 'more', led: 'less', le: 'less', lid: 'as', li: 'as' }
const nth = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
const NUM_EN: ((n: number) => string)[] = [(n) => `${n}`, nth, (n) => `of ${n} years`, (n) => `${n} years`, (n) => `${nth(n)} (person)`, (n) => `${n}`, (n) => `${n}`]
const RULES_EN: ((g: string) => string)[] = [(g) => `being ${g}`, (g) => `in ${/^[aeiou]/.test(g) ? 'an' : 'a'} ${g} way`, (g) => `place of ${g}`, (g) => `kind of ${g}`, (g) => `set of ${g}`, (g) => `${g} (f.)`, (g) => `${g} (m.)`]
const VERBAL_EN: ((g: string) => string)[] = [(g) => EN.ing(g), (g) => `result of ${EN.ing(g)}`, (g) => `tool for ${EN.ing(g)}`, (g) => `device for ${EN.ing(g)}`, (g) => `person who does: ${g}`, (g) => `person who undergoes: ${g}`]
// A listed word may take its English from its parts only if the French gloss has the wording of that formation.
const SAYS: [RegExp, RegExp][] = [
  [/^gon?- /, /^devoir /], [/^rot?- /, /^pouvoir /], [/^djum?- /, /^(désirer|vouloir|avoir envie d)/], [/^grup?- /, /^savoir /], [/^gil?- /, /^avoir l’habitude d/], [/^fol?- /, /^croire /],
  [/^lod?- /, /^plus /], [/^led?- /, /^moins /], [/^lid?- /, /^(aussi|autant) /], [/ -uca$/, /^(caractère|fait d’être|état)/], [/ -on$/, /^(de façon|.+ment$)/], [/ -eem$/, /^(ensemble|les) /],
  [/ -inda$/, /^(sorte|type|genre|espèce) d/], [/ -ra$/, /^(action|fait) d/], [/ -siki$/, /^(outil|instrument)/], [/ -siko$/, /^(machine|appareil)/], [/ -f$/, /^(relatif|qui concerne) /],
]
const TOTAL_EN: Record<string, string> = { vol: 'opposite of:', abdi: 'in advance:' }

/** Regular verb forms: danká → dankayal = danká + past + 2nd person. Every verb the form could belong to, with its tag. */
function lemmasOf(w: string): [string, string][] {
  const last = w.at(-1)!, out: [string, string][] = []
  if (PLAIN[last]) {
    out.push([w, '1s.pres'])
    const m = w.match(/^(.*)([aeiou])([yt])([áéíóú])$/)
    if (m && PLAIN[m[4]] === m[2]) out.push([m[1] + m[4], `1s.${m[3] === 'y' ? 'past' : 'fut'}`])
  } else if (END[last]) {
    const t = w.match(/^(.*)([aeiou])([yt])\2.$/)
    if (t) out.push([t[1] + ACC[t[2]], `${END[last]}.${t[3] === 'y' ? 'past' : 'fut'}`])
    const v = w.at(-2)!
    if (ACC[v]) out.push([w.slice(0, -2) + ACC[v], `${END[last]}.pres`])
  }
  // participles, with or without the vowel of agreement: geltrayan "proved", pulvis "speaking"
  const q = w.match(/^(.*?)([aeiou])(?:[yt]\2)?([sn])(?:on|[aeiou])?$/)
  if (q) out.push([q[1] + ACC[q[2]], q[3] === 's' ? 'part-act' : 'part-pas'])
  return out
}

export class Engine {
  private cache = new Map<string, Reading[]>()
  private d: Data
  private en?: English
  constructor(data: Data, english?: English) { this.d = data; this.en = english }

  private lemma(w: string): Reading[] {
    if (!Object.hasOwn(this.d.lem, w)) return []
    const en = this.en && Object.hasOwn(this.en, w) ? this.en[w] : []
    return this.d.lem[w].map(([p, g, note], i) => {
      const r: Reading = { lemma: w, pos: this.d.pos[p], tag: '', glosses: g ? g.split('|') : [], note }
      const e = en[i]
      if (!this.en) return r
      if (!e) {
        const parts = g ? this.fromParts(w, r.pos, r.glosses) : ''
        return parts ? { ...r, glosses: [parts], guess: true } : { ...r, french: true }
      }
      return e.startsWith('# ') ? { ...r, glosses: [], note: e.slice(2) } : { ...r, glosses: e.split('|'), note: undefined }
    })
  }
  /** English for a listed word whose French gloss only repeats its regular formation ("devoir transporter"). */
  private fromParts(w: string, pos: string, french: string[]): string {
    const c = this.compound(w.toLowerCase())[0]
    if (!c?.glosses.length || c.french || c.lemma.split(' + ').length !== 2 || !SAYS.some(([part, re]) => part.test(c.lemma) && re.test(french[0]))) return ''
    return c.pos.split(' ')[0] === pos.split(' ')[0] ? c.glosses[0] : ''
  }
  /** English for a word that only its inflected forms mention (jugemena → jugemen): translated, or worked out from the verb or the parts. */
  private unlisted(w: string, french: string[]): Pick<Reading, 'glosses' | 'guess' | 'french'> {
    const e = Object.hasOwn(this.en!, w) ? this.en![w][0] : 0
    if (e) return { glosses: e.split('|') }
    const v = this.verbForm(w).find((r) => r.tag.startsWith('part') && r.glosses.length && !r.french)
    if (v) return { glosses: v.glosses.map((g) => EN.participle(g, v.tag === 'part-act')) }
    const c = this.compound(w)[0]
    if (c?.glosses.length && !c.french && SAYS.some(([part, re]) => part.test(c.lemma) && re.test(french[0]))) return { glosses: [c.glosses[0]], guess: true }
    return { glosses: french, french: true }
  }
  private verbs(w: string): Reading[] { return this.lemma(w).filter((r) => r.pos === 'verbe') }

  private verbForm(w: string): Reading[] {
    return lemmasOf(w).filter(([, tag]) => tag !== '1s.pres').flatMap(([lemma, tag]) => this.verbs(lemma).map((r) => ({ ...r, tag })))
  }

  /** Readings of a form listed in the dictionary or derived from it by regular inflection. */
  private known(w: string): Reading[] {
    const out = this.lemma(w).map((r) => (r.pos === 'verbe' && PLAIN[w.at(-1)!] ? { ...r, tag: '1s.pres' } : r))
    if (Object.hasOwn(this.d.irr, w)) {
      for (const [lemma, tag, g] of this.d.irr[w]) {
        const base = this.lemma(lemma)
        if (base.length) out.push(...base.slice(0, 2).map((r) => ({ ...r, tag })))
        else if (g) out.push({ lemma, pos: '', tag, ...(this.en ? this.unlisted(lemma, g.split('|')) : { glosses: g.split('|') }) })
      }
    }
    out.push(...this.verbForm(w))
    if (VOWEL.test(w)) out.push(...this.lemma(w.slice(0, -1)).filter((r) => takesVowel(r.pos)).map((r) => ({ ...r, tag: 'adj' })))
    const seen = new Set<string>()
    return out.filter((r) => { const k = `${r.lemma}|${r.pos}|${r.tag}|${r.glosses[0] ?? r.note}`; return !seen.has(k) && !!seen.add(k) })
  }

  /** Words not in the dictionary but made of known parts; always marked as a guess. */
  private compound(w: string, depth = 0): Reading[] {
    for (const [i, [end, pos, say]] of NUM_END.entries()) {
      const n = end.test(w) ? numeral(w.replace(end, '')) : NaN
      if (n) return [{ lemma: w.replace(/([oa][yf]|eaf)[aeiou]$/, '$1'), pos, tag: '', glosses: [(this.en ? NUM_EN[i] : say)(n)] }]
    }
    const links = w.match(LINKS)?.[1].match(new RegExp(Object.keys(LINK).join('|'), 'g'))
    if (links && new Set(links).size === links.length) return [{ lemma: [...links.slice(0, -1), links.at(-1)! + w.slice(links.join('').length)].join(' + '), pos: 'conjonction', tag: '',
      glosses: [links.map((x, i) => LINK[x][(this.en ? 2 : 0) + (i ? 1 : 0)]).join(' ')], guess: true }]
    const base = (x: string) => { const k = this.known(x); return k.length || depth > 1 ? k : this.compound(x, depth + 1) }
    // basic prefixes come first: gonomal is gon + omal, not gono + mal; only then verbs that are compounds themselves (somerewar = so + me + rewar)
    for (const find of depth > 1 ? [(x: string) => this.known(x)] : [(x: string) => this.known(x), base]) for (const [p, beforeVowel, french, english] of PREFIX) {
      const rest = w.slice(p.length)
      if (!w.startsWith(p) || (beforeVowel !== null && /^[aeiouáéíóú]/.test(rest) !== beforeVowel)) continue
      const r = find(rest).find((x) => x.pos === 'verbe' && x.glosses.length)
      if (r) return [{ ...r, lemma: `${p.replace('-', '')}- + ${r.lemma}`, glosses: r.glosses.slice(0, 1)
        .map((g) => (this.en && !r.french ? english(g) : elide(french(g)))), note: undefined, guess: true }]
    }
    for (const [p, fr] of DEGREE) {
      if (!w.startsWith(p)) continue
      const a = this.known(w.slice(p.length)).filter((r) => isAdj(r.pos) || r.pos === 'adverbe')
      if (a.length) return a.slice(0, 1).map((r) => ({ ...r, lemma: `${p}- + ${r.lemma}`, glosses: [`${this.en ? DEGREE_EN[p] : fr} ${r.glosses[0] ?? ''}`.trim()], guess: true }))
    }
    // me-: negation of any word. metrelaf "not short"
    if (w.startsWith('me') && w.length > 4) {
      const r = base(w.slice(2)).find((x) => x.glosses.length && /^(nom$|nom commun|adjectif|adverbe|verbe)/.test(x.pos) && !x.pos.includes('numéral') && (x.pos === 'verbe' || w.length > 5))
      if (r) {
        const en = this.en && !r.french, g = r.glosses[0]
        return [{ ...r, lemma: `me- + ${r.lemma}`, glosses: [r.pos === 'verbe' ? (en ? (g.startsWith('can ') ? `be unable to ${g.slice(4)}` : `not ${g}`) : `ne pas ${g}`) : !r.pos.startsWith('nom') ? `${en ? 'not' : 'non'} ${g}` : g.includes(' ') ? `${en ? 'lack of:' : 'absence de :'} ${g}` : `non-${g}`], note: undefined, guess: true }]
      }
    }
    const adj = w.match(/^(.+f)([aeiou]?)$/)
    // but tazukaf is tazuk "shape" + -f, not taza "tool" + -ukaf
    if (adj && ![adj[1].slice(0, -1), adj[1].slice(0, -2)].some((x) => this.lemma(x).some((r) => /^nom/.test(r.pos)))) {
      const tag = adj[2] ? 'adj' : ''
      for (const [end, french, english] of ADJECTIVE) {
        const stem = adj[1].slice(0, -end.length)
        if (!adj[1].endsWith(end) || stem.length < 2) continue
        const nouns = [stem, ...(/^[aeiou]/.test(end) ? [stem + 'a'] : [])].flatMap((x) => [...base(x), ...this.lemma(x[0].toUpperCase() + x.slice(1))])
        const r = nouns.find((x) => /^nom/.test(x.pos) && !x.tag && x.glosses.length && !/^(lettre|letter) /.test(x.glosses[0]))
        if (r) return [{ ...r, lemma: `${r.lemma} + -${end}`, pos: 'adjectif', tag, glosses: [this.en && !r.french ? english(r.glosses[0]) : elide(french(r.glosses[0]))], note: undefined, guess: true }]
      }
      // from verbs: -naf, a lasting result (arbenaf "broken"); -saf, a permanent quality (avlasaf "who always walks")
      const v = adj[1].match(/^(.{2,})([aeiou])([ns])af$/)
      const r = v && this.verbs(v[1] + ACC[v[2]]).find((x) => x.glosses.length && !/(^|[ ’])(être|be)$/.test(x.glosses[0]))
      if (r) {
        const active = v[3] === 's', en = this.en && !r.french, g = r.glosses[0]
        const say = en ? (active ? `always ${EN.ing(g)}` : EN.participle(g, false)) : this.participle(g, active) + (active ? ' en permanence' : '')
        return [{ ...r, lemma: `${r.lemma} + -${v[3]}af`, pos: 'adjectif', tag, glosses: [say], note: undefined, guess: true }]
      }
    }
    for (const [x, french, english] of INFIX) for (const put of withoutInfix(w, x)) {
      const r = this.known(put).find((y) => y.glosses.length && /^(nom|adjectif|adverbe|verbe)/.test(y.pos) && !/propre|numéral/.test(y.pos))
      if (!r) continue
      const say = (this.en && !r.french ? english : french)[r.pos.startsWith('nom') ? 0 : r.pos === 'verbe' ? 2 : 1]
      return [{ ...r, lemma: `${r.lemma} + -${x}-`, glosses: [say(r.glosses[0])], note: undefined, guess: true }]
    }
    const make = (r: Reading, affix: string, pos: string, gloss: string): Reading[] => [{ ...r, lemma: `${r.lemma} + ${affix}`, pos, glosses: [gloss], note: undefined, guess: true }]
    for (const [i, [end, puts, from, pos, french]] of RULES.entries()) {
      const gloss = this.en ? RULES_EN[i] : french
      const m = w.match(end)
      if (!m || m.index! < 3) continue
      if (/^y[ae]$/.test(m[0]) && !w.slice(0, m.index).endsWith('ik')) continue
      for (const put of puts) {
        const r = base(w.slice(0, m.index) + put).find((x) => from.test(x.pos) && !x.tag && x.glosses.length)
        if (r) return make(r, `-${m[0]}`, pos, gloss(r.glosses[0]))
      }
    }
    for (const [i, [end, pos, french]] of VERBAL.entries()) {
      const v = w.at(-end.length - 1)
      if (!w.endsWith(end) || !v || !ACC[v] || w.length < end.length + 3) continue
      const r = base(w.slice(0, -end.length - 1) + ACC[v]).find((x) => x.pos === 'verbe' && x.glosses.length)
      if (r) return make({ ...r, tag: '' }, `-${end}`, pos, (this.en && !r.french ? VERBAL_EN[i] : french)(r.glosses[0]))
    }
    const rel = w.match(/^(.{3,}?)(a?f)([aeiou]?)$/)          // noun → adjective: Kotava → kotavaf
    if (rel) for (const x of rel[2] === 'af' ? [rel[1], rel[1] + 'a'] : [rel[1]]) {
      const r = [...base(x), ...this.lemma(x[0].toUpperCase() + x.slice(1))].find((y) => /^nom/.test(y.pos) && !y.tag && y.glosses.length)
      if (r) return make({ ...r, tag: rel[3] ? 'adj' : '' }, '-f', 'adjectif', `${this.en ? 'relating to:' : 'relatif à :'} ${r.glosses[0]}`)
    }
    for (const [p, fr] of TOTAL) {
      if (!w.startsWith(p) || w.length < p.length + 4) continue
      const r = base(w.slice(p.length)).find((x) => x.glosses.length)
      if (r) return [{ ...r, lemma: `${p}- + ${r.lemma}`, glosses: [`${this.en ? TOTAL_EN[p] : fr} ${r.glosses[0]}`], guess: true }]
    }
    const unit = SI.filter(([p]) => w.startsWith(p)).sort((a, b) => b[0].length - a[0].length)[0]
    if (unit) {
      const r = this.known(w.slice(unit[0].length)).find((x) => x.pos.startsWith('nom') && UNITS.test(x.glosses[0] ?? ''))
      if (r) return [{ ...r, lemma: `${unit[0]}- + ${r.lemma}`, glosses: [(this.en ? unit[2] : unit[1]) + r.glosses[0]], guess: true }]
    }
    for (const [lemma, tag] of lemmasOf(w)) {
      const stem = lemma.slice(0, -1), v = PLAIN[lemma.at(-1)!]
      for (const [p, make, become, makeEn, becomeEn] of STATE) {
        if (!stem.startsWith(p) || stem.length < p.length + 3) continue
        const self = lemma.endsWith('awé'), x = self ? lemma.slice(p.length, -3) : stem.slice(p.length)
        const r = (self ? [x + 'af', x + 'f'] : [x + v + 'f', x + 'af']).flatMap((y) => this.lemma(y)).find((y) => isAdj(y.pos) && y.glosses.length)
        const en = this.en && !r?.french
        if (r) return [{ ...r, lemma: `${p}- + ${r.lemma}`, pos: 'verbe', tag, glosses: [(self ? (en ? becomeEn : become) : en ? makeEn : make)(r.glosses[0])], note: undefined, guess: true }]
      }
    }
    if (w.includes('-')) {
      const parts = w.split('-').filter(Boolean).map((x) => this.known(x)[0])
      if (parts.length > 1 && parts.every((x) => x?.glosses.length)) return [{ lemma: parts.map((x) => x.lemma).join(' + '), pos: '', tag: '', glosses: [parts.map((x) => x.glosses[0]).join(' + ')], guess: true, ...(parts.some((x) => x.french) && { french: true }) }]
    }
    return []
  }

  analyse(word: string): Reading[] {
    const hit = this.cache.get(word)
    if (hit) return hit
    let r = this.known(word)
    const low = word.toLowerCase()
    if (!r.length && low !== word) r = this.known(low)
    if (!r.length && Object.hasOwn(ABBR, low)) r = this.lemma(ABBR[low])
    if (!r.length) r = this.compound(low)
    if (this.cache.size > 20000) this.cache.clear()
    this.cache.set(word, r)
    return r
  }

  tokens(text: string): Token[] {
    const out: Token[] = []
    for (const m of text.matchAll(/[\p{L}\p{M}]+(?:[-’'][\p{L}\p{M}]+)*-?|\d+(?:[.,]\d+)*|[^\s\p{L}\d]/gu)) {
      const word = /^\p{L}/u.test(m[0])
      let t = m[0]
      if (word && t.endsWith('-') && !this.analyse(t).length) t = t.slice(0, -1)
      let readings = word ? this.analyse(t) : []
      // A capital in mid-sentence is a name (Valaam, Azis), not a word with a total suffix or two conjunctions.
      if (out.at(-1)?.word && t[0] !== t[0].toLowerCase() && (/ \+ -(ck|ns|rs|ny|j|m|p)-/.test(readings[0]?.lemma ?? '') || (readings[0]?.guess && LINKS.test(t.toLowerCase())))) readings = []
      out.push({ text: t, start: m.index, end: m.index + t.length, word, readings })
    }
    out.forEach((t) => { t.name = t.word && !t.readings.length && t.text[0] !== t.text[0].toLowerCase() })
    return out
  }

  // ---- rough translation -------------------------------------------------------
  private conj(gloss: string, tag: string, withSubject: boolean, perfect: boolean, passive: boolean, neg: string, cond: boolean): string {
    const [p0, t] = tag.split('.')
    const p = p0 === '4p' ? '1p' : p0
    const not = gloss.match(/^ne (pas|plus) (.+)$/)
    if (not) { gloss = not[2]; neg ||= not[1] }
    const refl = gloss.match(/^(?:se |s[’'])(\S+)(.*)$/)
    const [head, ...rest] = refl ? [refl[1], ...refl[2].trim().split(' ')] : gloss.split(' ')
    const fr = this.d.fr
    const has = (h: string) => Object.hasOwn(fr, h)
    const at = (h: string, k: string) => {
      if (!has(h)) return ''
      if (!cond) return fr[h][FR_KEYS.indexOf(k)]
      const person = ['1s', '2s', '3s', '1p', '2p', '3p'].indexOf(p), fut = fr[h][12]   // chanterai → chanterais
      return fut.endsWith('ai') ? fut.slice(0, -2) + ['ais', 'ais', 'ait', 'ions', 'iez', 'aient'][person] : ''
    }
    let verb = at(head, `${p}.${t}`) || head
    let tail = ''
    const pp = has(head) ? fr[head][18] : ''
    if (pp && passive) { verb = at(perfect ? 'avoir' : 'être', `${p}.${t}`); tail = perfect ? `été ${pp}` : pp }
    else if (pp && perfect) { verb = at(refl ? 'être' : 'avoir', `${p}.${t}`); tail = pp }
    const me = refl ? { '1s': 'me', '2s': 'te', '1p': 'nous', '2p': 'vous' }[p] ?? 'se' : ''
    return [withSubject ? SUBJECT[p0] ?? '' : '', neg ? 'ne' : '', me, verb, neg, tail, ...rest].filter(Boolean).join(' ')
  }

  private participle(gloss: string, active: boolean): string {
    const [head, ...rest] = gloss.split(' ')
    const f = Object.hasOwn(this.d.fr, head) ? this.d.fr[head] : undefined
    const form = active ? f?.[2] && `qui ${f[2]}` : f?.[18]
    return form ? [form, ...rest].join(' ') : gloss
  }

  /** The rough translation, in English if the engine has English glosses. */
  rough(tokens: Token[]): { text: string; unknown: boolean; french?: boolean; token?: number }[] {
    const out: { text: string; unknown: boolean; french?: boolean; token?: number }[] = []
    let perfect = false, passive = false, cond = false, neg = '', subject = false
    tokens.forEach((t, i) => {
      if (!t.word) {
        if (/[.!?;:]/.test(t.text)) { perfect = passive = cond = subject = false; neg = '' }
        out.push({ text: t.text, unknown: false, token: i }); return
      }
      const low = t.text.toLowerCase()
      if (!t.readings.length) { out.push({ text: t.text, unknown: true, token: i }); return }
      if (low === 'al' || low === 'su') { perfect = true; return }
      if (low === 'co') { cond = true; return }
      if (low === 'zo') { passive = true; return }
      const NEG: Record<string, string> = this.en ? { me: 'not', mea: 'no longer', men: 'not yet' } : { me: 'pas', mea: 'plus', men: 'pas encore' }
      if (NEG[low]) {
        const next = tokens.slice(i + 1, i + 5).find((x) => x.word && !['al', 'su', 'zo', 'di', 'fu', 'co', 'en'].includes(x.text.toLowerCase()))
        if (next?.readings.some((r) => r.tag.includes('.'))) { neg = NEG[low]; return }
        out.push({ text: NEG[low], unknown: false, token: i }); return
      }
      if (PRONOUNS.has(low) && !['va', 'pu', 'gu', 'do', 'ke', 'den', 'gan'].includes(tokens[i - 1]?.text.toLowerCase() ?? '')) subject = true
      const r = this.best(t)
      if (!r.glosses.length) return
      let s = r.glosses[0].replace(/\s*…\s*/g, ' ')
      if (this.en && !r.french) s = s.replace(/ \((?:singular|plural|said by a woman|on the contrary)\)$/, '').replace(/[?!]$/, '')
      if (r.tag.includes('.')) {
        if (!this.en && !tokens[i + 1]?.word) s = s.replace(/(\S) (à|de)$/, '$1')      // "plaire à" with nothing after it
        s = this.en && !r.french ? EN.conjugate(s, r.tag, !subject, perfect, passive, neg, cond) : this.conj(s, r.tag, !subject, perfect, passive, neg, cond)
        perfect = passive = cond = false; neg = ''
      }
      else if (r.tag.startsWith('part')) s = this.en && !r.french ? EN.participle(s, r.tag === 'part-act') : this.participle(s, r.tag === 'part-act')
      out.push({ text: s, unknown: false, french: r.french, token: i })
    })
    // elision and capitals
    const parts = out.filter((x) => x.text)
    parts.forEach((x, i) => {
      const next = parts[i + 1]?.text ?? ''
      if (this.en) {
        if (x.text === 'a' && /^[aeiou]/i.test(next)) x.text = 'an'
      } else {
      x.text = x.text.replace(/(^| )(je|ne|de|que|me|te|se|le|la|ce) (?=[aeiouéèêàâîôœ])/gi, (_, a, b) => `${a}${b.slice(0, -1)}’`)
      if (/(^| )(je|ne|de|que|me|te|se)$/i.test(x.text) && /^[aeiouéèêàâîôœ]/i.test(next) && !/^(il|elle|on)$/i.test(next)) x.text = x.text.slice(0, -1) + '’'
      }
      if (i === 0 || /^[.!?]$/.test(parts[i - 1].text)) x.text = x.text.charAt(0).toUpperCase() + x.text.slice(1)
    })
    return parts
  }

  /** The reading shown first: a listed word beats an inflected form, a word with a gloss beats one without. */
  best(t: Token): Reading {
    const score = (r: Reading) => (r.tag === '' || r.tag === '1s.pres' ? 0 : r.tag === 'adj' ? 1 : 2) + (r.glosses.length || r.note ? 0 : 5) + (/^(lettre|letter) /.test(r.glosses[0] ?? '') ? 4 : 0)
    return t.readings.reduce((a, b) => (score(b) < score(a) ? b : a))
  }

  /** The word analysis given to the language model, one word per line. */
  analysis(tokens: Token[]): string {
    return tokens.filter((t) => t.word).map((t) => {
      const best = t.readings.length ? this.best(t) : null
      const rs = best ? [best, ...t.readings.filter((r) => r !== best)].slice(0, 4) : []
      return `${t.text}: ` + (rs.map((r) => [r.lemma, r.pos, r.tag, r.glosses.join(', ') || r.note, r.guess ? 'deviné' : ''].filter(Boolean).join('; ')).join(' / ') || (t.name ? 'nom propre ?' : 'inconnu'))
    }).join('\n')
  }

  // ---- checks of the Kotava text ------------------------------------------
  private suggest(word: string, accentsOnly: boolean): string[] {
    const w = word.toLowerCase()
    const ok = (x: string) => x !== w && this.known(x).length > 0
    const accents = new Set<string>()
    const last = w.at(-1)!
    if (ACC[last]) accents.add(w.slice(0, -1) + ACC[last])
    if (PLAIN[last]) accents.add(w.slice(0, -1) + PLAIN[last])
    accents.add(w.replace(/[áéíóú]/g, (c) => PLAIN[c]))
    accents.add(w.replace(/[àâèêìîòôùû]/g, (c) => c.normalize('NFD')[0]).replace(/[aeiou]$/, (c) => (/[àâèêìîòôùû]$/.test(w) ? ACC[c] : c)))
    if (w.includes('h')) accents.add(w.replace(/h/g, 'y'))   // spelling before H was replaced by Y
    const first = [...accents].filter(ok)
    if (first.length || accentsOnly || w.length < 4) return first.slice(0, 3)
    const near: string[] = []
    const letters = 'abcdefgijklmnoprstuvwxyzáéíóú'
    for (let i = 0; i <= w.length; i++) {
      const a = w.slice(0, i), b = w.slice(i)
      if (b.length > 1) near.push(a + b[1] + b[0] + b.slice(2))
      if (b) near.push(a + b.slice(1))
      for (const c of letters) { if (b) near.push(a + c + b.slice(1)); near.push(a + c + b) }
    }
    return [...new Set(near)].filter(ok).slice(0, 3)
  }

  issues(tokens: Token[]): Issue[] {
    const out: Issue[] = []
    const keepCase = (src: string, x: string) => (src[0] !== src[0].toLowerCase() ? x.charAt(0).toUpperCase() + x.slice(1) : x)
    tokens.forEach((t, i) => {
      if (!t.word) return
      if (!t.readings.length) {
        const starts = i === 0 || /[.!?]/.test(tokens[i - 1].text)
        if (t.name && !starts) return                    // most likely a proper name
        const fixes = this.suggest(t.text, !!t.name).map((x) => keepCase(t.text, x))
        if (t.name && !fixes.length) return
        const old = /h/i.test(t.text) && fixes[0]?.toLowerCase() === t.text.toLowerCase().replace(/h/g, 'y')
        out.push({ start: t.start, end: t.end, kind: fixes.length ? 'spelling' : 'unknown', text: t.text, fixes,
          message: old ? 'Old spelling: the letter H was replaced by Y.' : fixes.length ? 'Not in the dictionary. Did you mean:' : 'Not in the dictionary.' })
        return
      }
      // An adjective before its noun takes the noun's final vowel, or none after a consonant.
      const n = tokens[i + 1]
      if (!n?.word || t.readings[0].guess) return
      const low = t.text.toLowerCase(), noun = n.text.toLowerCase()
      if (!t.readings.every((r) => isAdj(r.pos) && (r.tag === '' || r.tag === 'adj'))) return
      const stem = t.readings[0].lemma.toLowerCase()
      if (/[aeiouáéíóú]$/.test(stem) || (low !== stem && low.slice(0, -1) !== stem) || !t.readings.every((r) => r.lemma.toLowerCase() === stem)) return
      if (!n.readings.length || !n.readings.every((r) => r.pos === 'nom' && !r.tag)) return
      const lastN = noun.at(-1)!, v = PLAIN[lastN] ?? lastN
      const want = stem + (ACC[v] ? v : '')
      if (want !== low) out.push({ start: t.start, end: t.end, kind: 'agreement', text: t.text, fixes: [keepCase(t.text, want)],
        message: `The adjective takes the final sound of “${n.text}”.` })
    })
    return out
  }
}
