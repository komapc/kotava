// Random articles of the Kotava Wikipedia that are not too short.
const API = 'https://avk.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*'
interface Page { pageid: number; title: string; length?: number; categories?: unknown[] }

const get = async (query: string) => {
  let r = await fetch(`${API}&${query}`)
  if (r.status === 429) {                                                          // about five quick requests are allowed, then a pause
    await new Promise((done) => setTimeout(done, 1000 * Math.min(Number(r.headers.get('retry-after') ?? 10), 20)))
    r = await fetch(`${API}&${query}`)
  }
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}
/** The text of rendered wiki HTML: paragraphs, lists and "== headings ==", without boxes, galleries and tables.
 *  Not prop=extracts: 8348 of the 14284 articles that are not about animals keep their text in a layout table
 *  (template Teliz_toza, a cell with rowspan="4"), and extracts drops all tables, so it answers with an empty text. */
export function textOf(html: string): string {
  const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' }
  const VOID = /^(br|img|hr|wbr|input|link|meta|source|track|col|area)$/
  const BLOCK = /^(p|li|dd|dt|h[2-6]|blockquote)$/
  let out = '', tables = 0, main = false, skip = 0, block = 0
  for (const [, comment, close, name, attrs, text] of html.matchAll(/(<!--[\s\S]*?-->)|<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|([^<]+)/gi)) {
    if (comment) continue
    if (text) {
      if (block && !skip && (!tables || (tables === 1 && main))) out += text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, x, d, n) => (x ? String.fromCodePoint(parseInt(x, 16)) : d ? String.fromCodePoint(Number(d)) : ENTITY[n] ?? m)).replace(/[\s\u00a0]+/g, ' ')
      continue
    }
    const tag = name.toLowerCase()
    if (tag === 'br' && !skip) out += '\n'
    if (VOID.test(tag)) continue
    if (skip) { skip += close ? -1 : 1; continue }                                 // inside a part left out: only count the depth
    if (!close && (/^(style|script|figure|sup)$/.test(tag) || /class="[^"]*\b(gallery|noprint|mw-editsection|toc)\b/.test(attrs))) { skip = 1; continue }
    if (tag === 'table') { tables += close ? -1 : 1; if (tables === (close ? 0 : 1)) main = false }
    if (tag === 'td' && tables === 1) main = !close && /rowspan="4"/.test(attrs)
    if (!BLOCK.test(tag)) continue
    block = Math.max(0, block + (close ? -1 : 1))
    if (tables > (main ? 1 : 0)) continue
    out += tag[0] === 'h' ? (close ? ' ==\n' : '\n\n== ') : tag === 'p' ? '\n\n' : close ? '' : '\n'
  }
  return out.replace(/ *\n */g, '\n').replace(/ {2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
}
/** Title and text of one article, null if there is none. */
const article = async (which: string): Promise<{ title: string; text: string } | null> => {
  const { parse } = await get(`${which}&prop=text&redirects=1&disableeditsection=1&disabletoc=1&disablelimitreport=1`)
  return parse ? { title: parse.title, text: textOf(parse.text) } : null
}
/** Plain text without headings, cut after a sentence so that it has at most max characters. */
export const tidy = (text: string, min: number, max: number) => {
  const t = text.replace(/^=+ .* =+$/gm, '').replace(/[ \t]+$/gm, '').replace(/\n{2,}/g, '\n\n').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max), end = Math.max(...['. ', '.\n', '! ', '? '].map((x) => cut.lastIndexOf(x))) + 1
  return cut.slice(0, end >= Math.max(min, 1) ? end : cut.lastIndexOf(' ')).trim()
}
// More than half of the encyclopaedia is about animal species, nearly all from one template; they carry this category.
const ANIMALS = 'Loma:Tuveli:Sulemopa'
const ANIMAL_SHARE = 0.1
// Much of an article is tables and links. With markup four times longer than the text we need, over half of the articles do have that text.
const MARKUP = 4
// Pages with almost no text of their own: one-sentence notes on paintings, subpages, lists of towns, years, days, data pages.
const STUB = /\(trutca |\/|^Widava ke |^\d+$|\d-e ke |^\S+(Winka|Utca|Gola)$/

/** An article whose text, without the title, has min to max characters. Animals come up in about one case in ten. */
export async function randomArticle(min: number, max: number, random = Math.random): Promise<string> {
  for (let round = 0; round < 4; round++) {
    const found: Page[] = ((await get(`action=query&generator=random&grnnamespace=0&grnlimit=200&prop=info|categories&cllimit=max&clcategories=${ANIMALS}`)).query?.pages ?? []).filter((p: Page) => (p.length ?? 0) >= MARKUP * min && !(min && STUB.test(p.title)))
    const animals = random() < ANIMAL_SHARE
    const order = new Map(found.map((p) => [p, random() + (!!p.categories?.length === animals ? 0 : 1)]))
    found.sort((a, b) => order.get(a)! - order.get(b)!)
    for (const { pageid } of found.slice(0, 3)) {                                  // one by one: Wikipedia limits the rate of requests
      const p = await article(`action=parse&pageid=${pageid}`)
      if (!p) continue
      const t = tidy(p.text, min, max - p.title.length - 2)
      if (t && t.length >= min) return `${p.title}\n\n${t}`
    }
  }
  throw new Error('no article of this length was found, try again')
}

/** The title in a link to the Kotava Wikipedia, or the text itself. */
export function titleOf(input: string): string {
  const s = input.trim(), m = s.match(/^(?:https?:\/\/)?avk\.(?:m\.)?wikipedia\.org\/(?:wiki\/([^?#]+)|w\/index\.php\?(?:[^#]*&)?title=([^&#]+))/i)
  if (!m) return s
  const t = (m[1] ?? m[2]).replace(/_/g, ' ')
  try { return decodeURIComponent(t).replace(/_/g, ' ') } catch { return t }
}
/** Titles that begin with the text, for the list under the field. */
export async function suggestTitles(text: string): Promise<string[]> {
  const r = await fetch(`${API}&action=opensearch&limit=8&namespace=0&search=${encodeURIComponent(text)}`)
  if (!r.ok) return []
  return (await r.json())[1] ?? []
}
/** The article with this title or link, from its beginning, at most max characters. Headings stay: they can have mistakes too. */
export async function articleByTitle(input: string, max: number): Promise<{ text: string; cut: boolean }> {
  const title = titleOf(input)
  const load = (t: string) => article(`action=parse&page=${encodeURIComponent(t)}`)
  let p = await load(title)
  if (!p) {                                                                        // another case, or only the beginning of the title
    const [near] = await suggestTitles(title)
    p = near ? await load(near) : null
  }
  if (!p) throw new Error(`there is no article “${title}”`)
  const body = p.text.replace(/^=+ (.*?) =+$/gm, '$1')
  if (!body) throw new Error(`the article “${p.title}” has only tables or pictures`)
  const t = tidy(body, 0, max - p.title.length - 2)
  return { text: `${p.title}\n\n${t}`, cut: t.length < tidy(body, 0, Infinity).length }
}
