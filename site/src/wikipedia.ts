// Random articles of the Kotava Wikipedia that are not too short.
const API = 'https://avk.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&origin=*'
interface Page { pageid: number; title: string; length?: number; extract?: string }

const pages = async (query: string): Promise<Page[]> => {
  const r = await fetch(`${API}&${query}`)
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return (await r.json()).query?.pages ?? []
}
/** Plain text without headings, cut after a sentence so that it has at most max characters. */
export const tidy = (text: string, min: number, max: number) => {
  const t = text.replace(/^=+ .* =+$/gm, '').replace(/[ \t]+$/gm, '').replace(/\n{2,}/g, '\n\n').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max), end = Math.max(...['. ', '.\n', '! ', '? '].map((x) => cut.lastIndexOf(x))) + 1
  return cut.slice(0, end >= Math.max(min, 1) ? end : cut.lastIndexOf(' ')).trim()
}
/** An article whose text, without the title, has min to max characters. */
export async function randomArticle(min: number, max: number): Promise<string> {
  for (let round = 0; round < 4; round++) {
    const found = (await pages('generator=random&grnnamespace=0&grnlimit=40&prop=info')).filter((p) => (p.length ?? 0) >= min)
    found.sort(() => Math.random() - 0.5)
    for (const { pageid } of found.slice(0, 3)) {                                  // one by one: Wikipedia limits the rate of requests
      const [p] = await pages(`prop=extracts&explaintext=1&pageids=${pageid}`)
      if (!p) continue
      const t = tidy(p.extract ?? '', min, max - p.title.length - 2)
      if (t && t.length >= min) return `${p.title}\n\n${t}`
    }
  }
  throw new Error('no article of this length was found, try again')
}
