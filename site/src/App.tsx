import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowRight, CheckCircle, Copy, Loader2, Search, Shuffle } from 'lucide-react'
import { articleByTitle, randomArticle, suggestTitles } from './wikipedia'
import { Engine, TAG_TEXT, type Data, type Issue, type Reading, type Token } from './engine'

type Mode = 'words' | 'rough' | 'fluent'
type Lang = 'fr' | 'en'
const LANG: Record<Lang, string> = { fr: 'French', en: 'English' }
const POS_EN: Record<string, string> = {
  nom: 'noun', 'nom propre': 'proper noun', verbe: 'verb', adjectif: 'adjective', adverbe: 'adverb', 'adverbe relatif': 'relative adverb', 'préposition': 'preposition', conjonction: 'conjunction',
  'déterminant': 'determiner', pronom: 'pronoun', 'pronom personnel': 'personal pronoun', 'pronom relatif': 'relative pronoun', 'pronom interrogatif': 'interrogative pronoun', particule: 'particle',
  'préfixe': 'prefix', suffixe: 'suffix', 'adjectif possessif': 'possessive', 'adjectif démonstratif': 'demonstrative', 'adjectif numéral': 'numeral', 'locution-phrase': 'phrase',
}
const MAX = 5000
const MAX_AI = 1500   // same limit as in worker/index.ts
const EXAMPLES: [string, string][] = [
  ['A cancelled bus', 'Diremuk gorembureyes va jin kal Bezannes al zo kuider numen koe Paris gozavzagí keri lodirekef diremuk.'],
  ['With mistakes', 'Bato mona tir pinafa, voxen jin va in albá. Jin koe mona iruba. Warzafa teliz tir listaf.'],
]
const label = 'text-xs font-semibold uppercase tracking-wider text-white/60'
const panel = 'bg-white/10 backdrop-blur-sm rounded-xl p-4 sm:p-5 shadow-xl min-w-0'
const box = 'p-4 text-[15px] leading-7 font-sans whitespace-pre-wrap break-words'

const tagText = (tag: string) => {
  if (!tag) return ''
  const [p, t] = tag.split('.')
  return t ? `${TAG_TEXT[p]}, ${TAG_TEXT[t]}` : TAG_TEXT[tag] ?? tag
}

/** The text under the transparent textarea, with a wavy line under every issue. */
const Highlights = ({ text, issues }: { text: string; issues: Issue[] }) => {
  const out = []
  let at = 0
  for (const i of issues) {
    out.push(text.slice(at, i.start))
    out.push(
      <mark key={i.start} className={`bg-transparent text-transparent underline decoration-wavy decoration-2 underline-offset-4 ${i.kind === 'unknown' ? 'decoration-white/40' : i.kind === 'agreement' ? 'decoration-orange-400' : 'decoration-red-400'}`}>
        {text.slice(i.start, i.end)}
      </mark>)
    at = i.end
  }
  out.push(text.slice(at) + '\n')
  return <>{out}</>
}

const Details = ({ token, lang }: { token: Token; lang: Lang }) => (
  <div className="mt-3 p-3 rounded-lg bg-white/10 border border-white/15 text-sm text-white/85" aria-live="polite">
    <p className="font-semibold text-white">{token.text}</p>
    {token.readings.length === 0 && <p>{token.name ? 'Not in the dictionary; probably a name.' : 'Not in the dictionary.'}</p>}
    <ul className="mt-1 space-y-1">
      {token.readings.slice(0, 8).map((r: Reading, i) => (
        <li key={i}>
          {r.lemma !== token.text && <b className="text-white">{r.lemma} </b>}
          <span className="text-white/60">{[lang === 'en' ? POS_EN[r.pos] ?? r.pos : r.pos, tagText(r.tag)].filter(Boolean).join(' · ')}</span>{' '}
          {r.glosses.length ? r.glosses.join(', ') : r.note}
          {r.french && <span className="ml-1 text-amber-200">(French; not translated yet)</span>}
          {r.guess && <span className="ml-1 text-orange-300">(guessed from its parts)</span>}
        </li>
      ))}
    </ul>
  </div>
)

const App = () => {
  const [engines, setEngines] = useState<Partial<Record<Lang, Engine>>>({})
  const [lang, setLang] = useState<Lang>('fr')
  const data = useRef<Data | null>(null)
  const [error, setError] = useState('')
  const [text, setText] = useState(EXAMPLES[0][1])
  const [mode, setMode] = useState<Mode>('words')
  const [picked, setPicked] = useState<number | null>(null)
  const [minSize, setMinSize] = useState(200)
  const [loadingArticle, setLoadingArticle] = useState(false)
  const [title, setTitle] = useState('')
  const [titles, setTitles] = useState<string[]>([])
  const [notice, setNotice] = useState('')
  const [copied, setCopied] = useState(false)
  const [ai, setAi] = useState<{ source: string; lang: Lang; text: string; error: string } | null>(null)
  const [asking, setAsking] = useState(false)
  const back = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetch('/data/dict.json')
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
      .then((d: Data) => { data.current = d; setEngines({ fr: new Engine(d) }) })
      .catch((e: Error) => setError(`The dictionary did not load (${e.message}). Reload the page to try again.`))
  }, [])

  const engine = engines[lang] ?? null
  const choose = async (l: Lang) => {
    setLang(l); setError('')
    if (engines[l] || !data.current) return
    try {
      const r = await fetch('/data/en.json')
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const en = new Engine(data.current, await r.json())
      setEngines((x) => ({ ...x, en }))
    } catch (e) {
      setLang('fr')
      setError(`The English dictionary did not load (${e instanceof Error ? e.message : 'network error'}). Try again.`)
    }
  }

  const tokens = useMemo(() => (engine ? engine.tokens(text) : []), [engine, text])
  const issues = useMemo(() => (engine ? engine.issues(tokens) : []), [engine, tokens])
  const rough = useMemo(() => (engine ? engine.rough(tokens) : []), [engine, tokens])
  const words = tokens.filter((t) => t.word && !t.name)
  const known = words.length ? Math.round((100 * words.filter((t) => t.readings.length).length) / words.length) : 100
  const mistakes = issues.filter((i) => i.kind !== 'unknown')
  const unknown = issues.filter((i) => i.kind === 'unknown')

  const change = (t: string) => { setText(t.slice(0, MAX)); setPicked(null); setNotice('') }
  const fix = (i: Issue, to: string) => change(text.slice(0, i.start) + to + text.slice(i.end))

  const translate = async () => {
    if (!engines.fr) return
    const source = text
    setAsking(true); setAi(null)
    try {
      const r = await fetch('/api/translate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: source, to: lang, analysis: engines.fr.analysis(engines.fr.tokens(source)) }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d.text) throw new Error(d.error || `The translator did not answer (HTTP ${r.status}).`)
      setAi({ source, lang, text: d.text, error: '' })
      // GA4, once the shared consent script has loaded it: direction and size, never the text itself
      ;(window as unknown as { gtag?: (...a: unknown[]) => void }).gtag?.('event', 'translate', { direction: `avk-${lang}`, chars: source.length })
    } catch (e) {
      setAi({ source, lang, text: '', error: e instanceof Error ? e.message : 'The translator did not answer.' })
    } finally { setAsking(false) }
  }
  const answer = ai?.source === text && ai.lang === lang ? ai : null           // an edited text needs a new translation

  useEffect(() => {                                                                // titles for the list under the field
    const t = title.trim()
    if (t.length < 3 || /wikipedia\.org/i.test(t)) { setTitles([]); return }
    let old = false
    const timer = setTimeout(() => suggestTitles(t).then((x) => { if (!old) setTitles(x) }).catch(() => {}), 500)
    return () => { old = true; clearTimeout(timer) }
  }, [title])

  const loadArticle = async (get: () => Promise<{ text: string; cut?: boolean }>) => {
    setLoadingArticle(true)
    try {
      const a = await get()
      change(a.text)
      if (a.cut) setNotice(`The article is longer than ${MAX} characters; only its beginning is shown.`)
      setError('')
    } catch (e) {
      setError(`Could not load a Wikipedia article (${e instanceof Error ? e.message : 'network error'}).`)
    } finally { setLoadingArticle(false) }
  }
  const loadRandom = () => loadArticle(async () => ({ text: await randomArticle(minSize, MAX_AI) }))   // short enough for the AI
  const loadTitle = (e: FormEvent) => { e.preventDefault(); if (title.trim()) loadArticle(() => articleByTitle(title, MAX)) }

  const joined = rough.map((p, i) => {
    const prev = rough[i - 1]
    return (i && !/^[.,)\]”»…]/.test(p.text) && !/[’([«“]$/.test(prev.text) ? ' ' : '') + p.text
  })
  const copy = async () => {
    await navigator.clipboard.writeText(mode === 'fluent' ? answer?.text ?? '' : joined.join(''))
    setCopied(true); setTimeout(() => setCopied(false), 2000)
  }

  const small = 'flex items-center gap-1.5 px-2.5 py-1 text-white/70 hover:text-white hover:bg-white/10 disabled:opacity-50 text-sm rounded-md transition-all'

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-br from-[#1f3f7a] via-[#1f3f7a] to-[#1f7a3a]">
      <div className="container mx-auto px-4 py-4 sm:py-6 flex-1">
        <header className="text-center mb-5 sm:mb-6 mt-4">
          <h1 className="text-2xl sm:text-4xl font-bold text-white mb-1">Kotava → {LANG[lang]} Reader</h1>
          <p className="text-white/70 text-sm sm:text-base">Word-by-word reading, rough translation and a spelling check </p>
        </header>

        <main className="max-w-7xl mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div className="inline-flex items-center gap-1 bg-white/10 rounded-lg px-1 py-1 text-white font-medium">
              <span className="px-2 py-1">Kotava</span><ArrowRight className="w-4 h-4" aria-label="to" /><span className="inline-flex" role="radiogroup" aria-label="Translate to">
                {(['fr', 'en'] as Lang[]).map((l) => (
                  <button key={l} role="radio" aria-checked={lang === l} onClick={() => choose(l)} disabled={!engines.fr}
                    className={`px-2 py-1 rounded-md transition-all ${lang === l ? 'bg-white/25' : 'text-white/70 hover:text-white hover:bg-white/10'}`}>{LANG[l]}</button>
                ))}
              </span>
            </div>
            <div className="inline-flex bg-white/10 rounded-lg p-1 text-sm" role="radiogroup" aria-label="Output">
              {([['words', 'Word by word'], ['rough', `Rough ${LANG[lang]}`], ['fluent', 'Fluent (AI)']] as [Mode, string][]).map(([v, name]) => (
                <button key={v} role="radio" aria-checked={mode === v} onClick={() => setMode(v)}
                  className={`px-3 py-1 rounded-md transition-all ${mode === v ? 'bg-white/25 text-white font-medium shadow-sm' : 'text-white/70 hover:text-white hover:bg-white/10'}`}>
                  {name}
                </button>
              ))}
            </div>
          </div>

          {error && <p role="alert" className="mb-3 p-3 rounded-lg bg-red-500/20 border border-red-300/30 text-white text-sm">{error}</p>}

          <div className="grid md:grid-cols-2 gap-4">
            <section className={panel}>
              <div className="flex justify-between items-center mb-2 min-h-8">
                <h2 className={label}>Kotava</h2>
                <div className="flex flex-wrap justify-end items-center gap-x-1">
                  <button onClick={loadRandom} disabled={loadingArticle} className={small} title="Load a random Kotava Wikipedia article">
                    {loadingArticle ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shuffle className="w-4 h-4" />} Random article
                  </button>
                  <select value={minSize} onChange={(e) => setMinSize(Number(e.target.value))} aria-label="Minimum article length" title="Minimum article length"
                    className="bg-white/10 hover:bg-white/20 text-white/80 text-sm rounded-md px-1.5 py-1 focus:outline-none focus:ring-2 focus:ring-purple-400">
                    {[0, 200, 500, 1000].map((n) => <option key={n} value={n} className="text-black">{n ? `${n}+ characters` : 'any length'}</option>)}
                  </select>
                </div>
              </div>
              <form onSubmit={loadTitle} className="flex items-center gap-1 mb-2">
                <input value={title} onChange={(e) => setTitle(e.target.value)} list="titles" aria-label="Title or link of a Kotava Wikipedia article" placeholder="Wikipedia article: title or link"
                  className="flex-1 min-w-0 bg-white/5 border border-white/20 rounded-md px-3 py-1 text-sm text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-purple-400" />
                <datalist id="titles">{titles.map((t) => <option key={t} value={t} />)}</datalist>
                <button type="submit" disabled={loadingArticle || !title.trim()} className={small}><Search className="w-4 h-4" /> Load</button>
              </form>
              <div className="relative h-52 sm:h-72 bg-white/5 border border-white/20 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-purple-400">
                <div ref={back} aria-hidden="true" className={`${box} absolute inset-0 overflow-y-scroll text-transparent pointer-events-none`}>
                  <Highlights text={text} issues={issues} />
                </div>
                <textarea
                  value={text} onChange={(e) => change(e.target.value)} maxLength={MAX} spellCheck={false} data-gramm="false"
                  onScroll={(e) => { if (back.current) back.current.scrollTop = e.currentTarget.scrollTop }}
                  placeholder="Enter Kotava text here..." aria-label="Kotava text"
                  className={`${box} absolute inset-0 w-full h-full overflow-y-scroll bg-transparent text-white placeholder-white/50 resize-none focus:outline-none`}
                />
              </div>
              {notice && <p role="status" className="mt-2 text-sm text-white/70">{notice}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-1">
                <span className="text-white/60 text-sm mr-1">Examples:</span>
                {EXAMPLES.map(([n, t]) => <button key={n} className={small} onClick={() => change(t)}>{n}</button>)}
              </div>
            </section>

            <section className={panel}>
              <div className="flex justify-between items-center mb-2 min-h-8">
                <div className="flex items-center gap-3">
                  <h2 className={label}>{LANG[lang]}</h2>
                  {engine && words.length > 0 && (
                    <span title="Share of words found in the dictionary, names excluded"
                      className={`px-2 py-0.5 rounded-full text-xs font-medium ${known >= 95 ? 'bg-green-500/20 text-green-300' : known >= 80 ? 'bg-yellow-500/20 text-yellow-300' : 'bg-red-500/20 text-red-300'}`}>
                      Words found: {known}%
                    </span>
                  )}
                </div>
                {((mode === 'rough' && rough.length > 0) || (mode === 'fluent' && answer?.text)) && (
                  <button onClick={copy} className="p-1.5 text-white/70 hover:text-white hover:bg-white/10 rounded-md" aria-label={`Copy the ${LANG[lang]} text`} title="Copy">
                    {copied ? <CheckCircle className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                )}
              </div>
              <div className="min-h-[13rem] sm:h-72 overflow-y-auto p-4 bg-white/5 border border-white/20 rounded-lg text-white">
                {!engine && !error && <p className="text-white/60 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading the dictionary…</p>}
                {engine && !tokens.length && <p className="text-white/50">The reading will appear here...</p>}
                {engine && mode === 'rough' && (
                  <p className="text-[15px] leading-7 break-words">
                    {rough.map((p, i) => <span key={i} className={p.unknown ? 'text-red-300' : p.french ? 'text-amber-200 italic' : ''}>{joined[i]}</span>)}
                  </p>
                )}
                {engine && mode === 'fluent' && tokens.length > 0 && (
                  <div className="mb-4 pb-4 border-b border-white/15" aria-live="polite">
                    {answer?.text
                      ? <p className="text-[15px] leading-7 whitespace-pre-wrap break-words">{answer.text.split(/(\[[^\]\n]+\])/).map((x, i) => <span key={i} className={i % 2 ? 'text-red-300' : ''}>{x}</span>)}</p>
                      : <button onClick={translate} disabled={asking || text.length > MAX_AI}
                          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-medium">
                          {asking && <Loader2 className="w-4 h-4 animate-spin" />} {asking ? 'Translating…' : 'Translate with AI'}
                        </button>}
                    {answer?.error && <p role="alert" className="mt-2 text-sm text-red-200">{answer.error}</p>}
                    {text.length > MAX_AI && <p className="mt-2 text-sm text-white/70">The AI takes up to {MAX_AI} characters; this text has {text.length}.</p>}
                  </div>
                )}
                {engine && mode !== 'rough' && (
                  <div className="flex flex-wrap gap-x-1 gap-y-2">
                    {tokens.map((t, i) => {
                      if (!t.word) return <span key={i} className="text-white/70 self-start leading-6">{t.text}</span>
                      const r = t.readings.length ? engine.best(t) : null
                      return (
                        <button key={i} onClick={() => setPicked(picked === i ? null : i)} aria-pressed={picked === i}
                          className={`text-left px-1.5 py-0.5 rounded-md hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-purple-400 ${picked === i ? 'bg-white/20' : ''}`}>
                          <span className="block text-[15px] leading-6">{t.text}</span>
                          <span className={`block text-xs leading-4 max-w-[11rem] ${r?.french ? 'text-amber-200 italic' : r ? 'text-green-200/90' : t.name ? 'text-white/50' : 'text-red-300'}`}>
                            {r ? r.glosses[0] ?? '·' : t.name ? 'name?' : 'unknown'}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
              {mode !== 'rough' && (picked !== null && tokens[picked]
                ? <Details token={tokens[picked]} lang={lang} />
                : <p className="mt-2 text-sm text-white/60">Select a word to see its base form and all its meanings.</p>)}
              {mode === 'fluent' && <p className="mt-2 text-sm text-white/60">The AI can be wrong or smooth over nonsense: compare it with the word-by-word reading. Your text and its analysis go to DeepSeek through OpenRouter, only to providers that do not store them.</p>}
              {mode === 'rough' && <p className="mt-2 text-sm text-white/60">Built from the dictionary and a few rules, without articles or word reordering. Unknown words are red.</p>}
              {lang === 'en' && tokens.some((t) => t.readings.length > 0 && engine?.best(t).french) && <p className="mt-2 text-sm text-amber-200">Words in yellow italics have only a French meaning so far.</p>}
            </section>
          </div>

          {engine && text.trim() && (
            <section className={`${panel} mt-4`} aria-label="Kotava check">
              <h2 className={`${label} mb-2`}>Kotava check</h2>
              {mistakes.length === 0
                ? <p className="text-white/85 text-sm flex items-center gap-2"><CheckCircle className="w-4 h-4 text-green-400 shrink-0" /> No likely mistakes found. The check covers spelling and adjective agreement only.</p>
                : <ul className="space-y-2">
                    {mistakes.map((i) => (
                      <li key={i.start} className="flex flex-wrap items-center gap-2 text-sm text-white/85">
                        <AlertTriangle className={`w-4 h-4 shrink-0 ${i.kind === 'agreement' ? 'text-orange-400' : 'text-red-400'}`} />
                        <b className="text-white">{i.text}</b> <span>{i.message}</span>
                        {i.fixes.map((f) => (
                          <button key={f} onClick={() => fix(i, f)} className="px-2 py-0.5 rounded-md bg-white/15 hover:bg-white/25 text-white" aria-label={`Replace ${i.text} with ${f}`}>{f}</button>
                        ))}
                      </li>
                    ))}
                  </ul>}
              {unknown.length > 0 && <p className="mt-3 text-sm text-white/60">Not in the dictionary, may still be correct: {[...new Set(unknown.map((i) => i.text))].join(', ')}</p>}
            </section>
          )}

          <section className="mt-8 max-w-3xl mx-auto text-white/75 text-sm space-y-2">
            <p><a className="underline" href="https://en.wikipedia.org/wiki/Kotava">Kotava</a> is a constructed language whose vocabulary is not based on any existing language.</p>
            <p>Your text is analysed on your device and is sent only when you press “Translate with AI”. Articles are loaded from the Kotava Wikipedia, which receives the title you type in the article field. Google Analytics counts visits and AI translations; it never gets your text.</p>
          </section>
        </main>
      </div>
      <footer className="mt-12 py-6 border-t border-white/10 text-white/60 text-sm">
        <div className="container mx-auto px-4 flex flex-wrap justify-center gap-x-5 gap-y-2">
          <a href="https://lipu.dev/" className="hover:text-white font-semibold text-white/80">lipu.dev</a>
          <span>Dictionary: <a className="underline hover:text-white" href="https://fr.wiktionary.org/wiki/Cat%C3%A9gorie:kotava">French Wiktionary</a> contributors, adapted, <a className="underline hover:text-white" href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>{lang === 'en' && '; English meanings translated from the French ones by AI'}</span>
          <a href="#" data-lipu-consent-open className="underline hover:text-white">Analytics settings</a>
        </div>
      </footer>
    </div>
  )
}
export default App
