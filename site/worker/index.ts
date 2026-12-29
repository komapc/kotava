// Serves the site and /api/translate. Holds the OpenRouter key and a daily spending cap in dollars.
import { DurableObject } from 'cloudflare:workers'
import { PROMPT, PROMPT_EN } from './prompt'

interface Env {
  OPENROUTER_API_KEY: string; MODEL: string; DAILY_USD: string
  LIMITER: RateLimit; SPEND: DurableObjectNamespace<Spend>; ASSETS: Fetcher; API_URL?: string
}
const MAX_TEXT = 1500, MAX_ANALYSIS = 20000, MAX_OUT = 1200
const PRICE = { prompt: 0.1, completion: 0.5 }       // USD per 1M tokens: dearer providers are never used

/** One object for the whole world. Money is reserved before a call and corrected to the real cost after it. */
export class Spend extends DurableObject {
  private async today() {
    const day = new Date().toISOString().slice(0, 10)
    const s = await this.ctx.storage.get<{ day: string; usd: number }>('s')
    return s?.day === day ? s : { day, usd: 0 }
  }
  async reserve(usd: number, cap: number) {
    const s = await this.today()
    if (!(s.usd + usd <= cap)) return ''
    await this.ctx.storage.put('s', { ...s, usd: s.usd + usd })
    return s.day
  }
  async settle(day: string, diff: number) {
    const s = await this.today()
    if (s.day === day) await this.ctx.storage.put('s', { ...s, usd: Math.max(0, s.usd + diff) })
  }
  async spent() { return (await this.today()).usd }
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
/** An IPv6 client owns a whole /64, so count the network and not the address. */
const network = (ip: string) => {
  if (!ip.includes(':')) return ip || 'anon'
  const [h, t = ''] = ip.split('::'), left = h ? h.split(':') : [], right = t ? t.split(':') : []
  return [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right].slice(0, 4).join(':')
}

async function translate(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  if (req.headers.get('origin') !== new URL(req.url).origin) return json({ error: 'origin not allowed' }, 403)
  if (!env.LIMITER || !env.SPEND || !env.OPENROUTER_API_KEY || !(Number(env.DAILY_USD) > 0)) return json({ error: 'The AI translation is not configured.' }, 503)
  if (!(await env.LIMITER.limit({ key: network(req.headers.get('cf-connecting-ip') ?? '') })).success) return json({ error: 'Too many requests. Wait a minute and try again.' }, 429)
  const raw = await req.text()
  if (raw.length > 60000) return json({ error: 'The text is too long.' }, 413)
  let b: { text?: unknown; analysis?: unknown; to?: unknown } | null = null
  try { b = JSON.parse(raw) } catch { /* answered below */ }
  const text = typeof b?.text === 'string' ? b.text.trim() : '', analysis = typeof b?.analysis === 'string' ? b.analysis : ''
  if (!text || !analysis) return json({ error: 'text and analysis are required' }, 400)
  if (text.length > MAX_TEXT || analysis.length > MAX_ANALYSIS) return json({ error: `The AI takes up to ${MAX_TEXT} characters.` }, 413)

  const prompt = b?.to === 'en' ? PROMPT_EN : PROMPT
  const user = `${text}\n\nAnalyse :\n${analysis}`
  const worst = ((prompt.length + user.length) * PRICE.prompt + MAX_OUT * PRICE.completion) / 1e6   // a token is at least one character here
  const purse = env.SPEND.get(env.SPEND.idFromName('global'))
  const day = await purse.reserve(worst, Number(env.DAILY_USD))
  if (!day) return json({ error: 'Today’s AI budget is used up. Try again tomorrow; the word-by-word reading still works.' }, 429)
  let cost = worst                                     // unknown outcome counts as the worst case
  try {
    const r = await fetch(env.API_URL || 'https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(45000),
      headers: { authorization: `Bearer ${env.OPENROUTER_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: env.MODEL, temperature: 0, max_tokens: MAX_OUT, reasoning: { enabled: false }, usage: { include: true },
        provider: { zdr: true, data_collection: 'deny', max_price: PRICE, sort: 'price' },
        messages: [{ role: 'system', content: prompt }, { role: 'user', content: user }],
      }),
    })
    if (!r.ok) { cost = 0; console.error('model HTTP', r.status); return json({ error: 'The AI translator is unavailable now. Try again later.' }, 502) }
    const d = await r.json<{ choices?: { message?: { content?: string }; finish_reason?: string }[]; usage?: { cost?: number } }>()
    if (typeof d.usage?.cost === 'number') cost = d.usage.cost
    const c = d.choices?.[0], out = c?.message?.content?.trim()
    if (!out) return json({ error: 'The AI returned an empty answer. Try again.' }, 502)
    return json({ text: c?.finish_reason === 'length' ? `${out} […]` : out })
  } catch (e) {
    console.error('model call failed', e instanceof Error ? e.name : 'error')
    return json({ error: 'The AI translator did not answer. Try again later.' }, 502)
  } finally {
    await purse.settle(day, cost - worst)
  }
}

export default {
  async fetch(req, env) {
    return new URL(req.url).pathname === '/api/translate' ? translate(req, env) : env.ASSETS.fetch(req)
  },
} satisfies ExportedHandler<Env>
