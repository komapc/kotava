// English verb forms and wording for the rough English and for words built from parts.
const IRREGULAR: Record<string, [string, string]> = Object.fromEntries((
  'be was been|have had had|do did done|go went gone|say said said|see saw seen|give gave given|take took taken|come came come|become became become|make made made|find found found|' +
  'know knew known|think thought thought|get got got|tell told told|leave left left|feel felt felt|put put put|bring brought brought|begin began begun|keep kept kept|hold held held|' +
  'write wrote written|stand stood stood|hear heard heard|let let let|mean meant meant|set set set|meet met met|run ran run|pay paid paid|sit sat sat|speak spoke spoken|lie lay lain|lead led led|' +
  'read read read|grow grew grown|lose lost lost|fall fell fallen|send sent sent|build built built|understand understood understood|draw drew drawn|break broke broken|spend spent spent|cut cut cut|' +
  'rise rose risen|drive drove driven|buy bought bought|wear wore worn|choose chose chosen|seek sought sought|throw threw thrown|catch caught caught|deal dealt dealt|win won won|forget forgot forgotten|' +
  'lay laid laid|sell sold sold|fight fought fought|bear bore borne|teach taught taught|eat ate eaten|sing sang sung|strike struck struck|hang hung hung|shake shook shaken|ride rode ridden|feed fed fed|' +
  'shoot shot shot|drink drank drunk|hit hit hit|arise arose arisen|fly flew flown|spread spread spread|sleep slept slept|cost cost cost|beat beat beaten|light lit lit|bind bound bound|cast cast cast|' +
  'hide hid hidden|swing swung swung|swim swam swum|shine shone shone|steal stole stolen|weave wove woven|sweep swept swept|spin spun spun|tear tore torn|sink sank sunk|dig dug dug|sow sowed sown|sew sewed sewn|' +
  'forbid forbade forbidden|foresee foresaw foreseen|undergo underwent undergone|withdraw withdrew withdrawn|overcome overcame overcome|overwhelm overwhelmed overwhelmed|lend lent lent|bend bent bent|' +
  'cling clung clung|dive dived dived|stick stuck stuck|strive strove striven|slide slid slid|spit spat spat|flee fled fled|freeze froze frozen|blow blew blown|ring rang rung|hurt hurt hurt|shut shut shut|' +
  'broadcast broadcast broadcast|rebuild rebuilt rebuilt|wind wound wound|show showed shown|dream dreamt dreamt|burn burnt burnt|learn learnt learnt|undress undressed undressed|prove proved proven'
).split('|').map((x) => { const [a, b, c] = x.split(' '); return [a, [b, c]] }))
const DOUBLE = new Set('admit ban beg chat clap commit confer control cancel compel drag drop emit equip expel forget get grab hug jog kidnap let nod occur omit permit plan plug prefer program propel put quarrel refer regret rob rub run set shut sit slip spin spit spot squat stir stop strum submit swim travel transfer transmit trap trim tug win wrap begin cut dig hit forbid label model rebel pat'.split(' '))
const regular = (v: string) => (/e$/.test(v) ? `${v}d` : /[^aeiou]y$/.test(v) ? `${v.slice(0, -1)}ied` : DOUBLE.has(v) ? `${v}${v.at(-1)}ed` : `${v}ed`)
const past = (v: string) => (Object.hasOwn(IRREGULAR, v) ? IRREGULAR[v][0] : regular(v))
export const pastParticiple = (v: string) => (Object.hasOwn(IRREGULAR, v) ? IRREGULAR[v][1] : regular(v))
const third = (v: string) => (v === 'have' ? 'has' : /[^aeiou]y$/.test(v) ? `${v.slice(0, -1)}ies` : /(?:s|x|z|ch|sh|o)$/.test(v) ? `${v}es` : `${v}s`)
const ingWord = (v: string) => (v === 'lie' || v === 'tie' || v === 'die' ? `${v[0]}ying` : /[^eoy]e$/.test(v) && v !== 'be' ? `${v.slice(0, -1)}ing` : DOUBLE.has(v) ? `${v}${v.at(-1)}ing` : `${v}ing`)
const ADVERB = /^(usually|gradually) (.+)$/

/** The verb of a gloss with "can" turned into something that has all its forms. */
const plain = (gloss: string) => gloss.replace(/^can (?=\S)/, 'be able to ')
/** "be able to go" → "being able to go" */
export function ing(gloss: string): string {
  const a = gloss.match(ADVERB)
  if (a) return `${a[1]} ${ing(a[2])}`
  const [h, ...rest] = plain(gloss).split(' ')
  return /^[a-z-]+$/.test(h) && h !== 'not' ? [ingWord(h), ...rest].join(' ') : gloss
}
const finite = (v: string, p: string, t: string) => {
  if (v === 'be') return t === 'past' ? (p === '1s' || p === '3s' ? 'was' : 'were') : p === '1s' ? 'am' : p === '3s' ? 'is' : 'are'
  return t === 'past' ? past(v) : p === '3s' ? third(v) : v
}
const SUBJECT: Record<string, string> = { '1s': 'I', '2s': 'you', '1p': 'we', '2p': 'you', '4p': 'we' }

export function conjugate(gloss: string, tag: string, withSubject: boolean, perfect: boolean, passive: boolean, neg: string, cond: boolean): string {
  const [p, t] = tag.split('.')
  const who = withSubject ? SUBJECT[p] ?? '' : ''
  let adverb = '', g = gloss
  const a = g.match(ADVERB)
  if (a) { adverb = a[1]; g = a[2] }
  if (g.startsWith('not ')) { neg ||= 'not'; g = g.slice(4) }
  const can = g.match(/^can (\S.*)$/)
  let verb: string[]
  if (can && !perfect && t !== 'fut') {
    const [h, ...rest] = can[1].split(' '), m = cond || t === 'past' ? 'could' : 'can'
    verb = [m === 'can' && neg === 'not' ? 'cannot' : [m, neg].filter(Boolean).join(' '), ...(passive ? ['be', pastParticiple(h)] : [h]), ...rest]
  } else {
    const [h, ...rest] = plain(g).split(' ')
    if (!/^[a-z-]+$/.test(h)) return [who, neg, gloss].filter(Boolean).join(' ')
    const modal = cond ? 'would' : t === 'fut' ? 'will' : ''
    const seq = [...(perfect ? ['have'] : []), ...(passive ? ['be'] : []), h]
    if (!modal && seq.length === 1 && h !== 'be' && neg.startsWith('not')) seq.unshift('do')
    const forms = seq.map((v, i) => {
      if (i === 0) return modal ? v : finite(v, p, t)
      if (seq[i - 1] === 'do') return v
      return pastParticiple(v)                          // after "have" and after passive "be"
    })
    if (modal) forms.unshift(modal)
    if (neg) forms.splice(forms.length === 1 && h !== 'be' ? 0 : 1, 0, neg)
    verb = [...forms, ...rest]
  }
  return [who, adverb, ...verb].filter(Boolean).join(' ')
}
export function participle(gloss: string, active: boolean): string {
  if (active) return ing(gloss)
  const [h, ...rest] = gloss.split(' ')
  return /^[a-z-]+$/.test(h) && !/^(can|usually|gradually|not|be)$/.test(h) ? [pastParticiple(h), ...rest].join(' ') : gloss
}
