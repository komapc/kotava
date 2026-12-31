import test from 'node:test'
import assert from 'node:assert/strict'
import { articleByTitle, randomArticle, tidy, textOf, titleOf } from '../src/wikipedia.ts'
test('an article is cut after a sentence, without headings', () => {
  assert.equal(tidy('Bat tir.\n\n\n== Izva ==\nBan tir.', 0, 99), 'Bat tir.\n\nBan tir.')
  assert.equal(tidy('Aaa bbb. Ccc ddd. Eee fff.', 0, 20), 'Aaa bbb. Ccc ddd.')
  assert.equal(tidy('Aaa. ' + 'bbb '.repeat(20), 30, 42).length, 40)
})
const withPages = async (answer: (u: string) => unknown, run: () => Promise<void>) => {
  const real = globalThis.fetch
  globalThis.fetch = (async (u: string) => Response.json(answer(u))) as typeof fetch
  try { await run() } finally { globalThis.fetch = real }
}
interface P { pageid: number; title: string; length: number; body?: string; categories?: unknown[] }
/** A small Wikipedia: the random query lists all pages, action=parse gives one. */
const wiki = (list: P[]) => (u: string) => {
  if (u.includes('generator=random')) return { query: { pages: list } }
  const p = list.find((x) => u.includes(`pageid=${x.pageid}&`) || u.includes(`page=${encodeURIComponent(x.title)}&`))
  return p ? { parse: { title: p.title, text: p.body ?? `<p>${'x'.repeat(300)}</p>` } } : { error: { code: 'missingtitle' } }
}
test('text is taken from the layout table, not from boxes, galleries and notes', () => {
  assert.equal(textOf('<div><b>Box</b></div><table><tr><td rowspan="4" style="a>b"><p>Bat <a href="x">tir</a><sup class="reference">[1]</sup> A&amp;B&#160;c.</p><div><h2 id="i">Izva</h2></div><ul><li>tan</li><li>tol</li></ul><table><tr><td><p>inner</p></td></tr></table><ul class="gallery"><li><p>pic<br></p></li></ul><p>Ban.</p></td><td><p>side</p></td></tr></table><!-- <p>no</p> -->'),
    'Bat tir A&B c.\n\n== Izva ==\n\ntan\ntol\n\nBan.')
  assert.equal(textOf('<table><tr><td><p>infobox</p></td></tr></table><p>Text.</p>'), 'Text.')
})
test('short articles are skipped', () => withPages(wiki([{ pageid: 1, title: 'A', length: 900, body: '<p>Kle.</p>' }, { pageid: 2, title: 'B', length: 900 }, { pageid: 3, title: 'C', length: 5 }]), async () => {
  assert.equal(await randomArticle(200, 1500), 'B\n\n' + 'x'.repeat(300)); await assert.rejects(randomArticle(1000, 1500))
}))
test('animals come up in one random article out of ten', () => withPages(wiki(Array.from({ length: 10 }, (_, i) => ({ pageid: i + 1, title: `T${i + 1}`, length: 900, ...(i > 0 && { categories: [{}] }) }))), async () => {
  assert.match(await randomArticle(0, 1500, () => 0.5), /^T1\n/)
  assert.doesNotMatch(await randomArticle(0, 1500, () => 0.05), /^T1\n/)
}))
test('pages without much text are not tried when a length is asked for', () => withPages(
  wiki(['Runta (trutca ke Bierstadt)', 'Lebrija/liwot', 'Widava ke Gambia', '1867', '28-e ke bareaksat', 'AntioquiaWinka', 'Halmstad'].map((title, i) => ({ pageid: i + 1, title, length: 9000 }))),
  async () => { for (let i = 0; i < 20; i++) assert.match(await randomArticle(200, 1500), /^Halmstad/) }))
test('a title is taken from a link', () => {
  assert.equal(titleOf(' Halmstad '), 'Halmstad')
  assert.equal(titleOf('https://avk.wikipedia.org/wiki/Pedro_Fernandes_de_Queir%C3%B3s#Izva'), 'Pedro Fernandes de Queirós')
  assert.equal(titleOf('https://avk.m.wikipedia.org/wiki/Elmol_(Mogera)?x=1'), 'Elmol (Mogera)')
  assert.equal(titleOf('https://avk.wikipedia.org/w/index.php?title=A_b&action=edit'), 'A b')
  assert.equal(titleOf('https://avk.wikipedia.org/wiki/100%'), '100%')
})
test('an article by title keeps its headings and says when it is cut', () => {
  const one = wiki([{ pageid: 1, title: 'Halmstad', length: 90, body: '<p>Bat tir.</p><h2>Izva</h2><p>Ban tir.</p>' }])
  return withPages((u) => (u.includes('opensearch') ? ['x', u.includes('halm') ? ['Halmstad'] : []] : one(u)), async () => {
    assert.deepEqual(await articleByTitle('Halmstad', 5000), { text: 'Halmstad\n\nBat tir.\n\nIzva\n\nBan tir.', cut: false })
    assert.deepEqual(await articleByTitle('halm', 20), { text: 'Halmstad\n\nBat tir.', cut: true })
    await assert.rejects(articleByTitle('zzz', 5000), /no article “zzz”/)
  })
})
test('a request over the rate limit is repeated after the pause', async () => {
  const real = globalThis.fetch
  let n = 0
  globalThis.fetch = (async () => n++ ? Response.json({ parse: { title: 'A', text: '<p>Kle.</p>' } }) : new Response('', { status: 429, headers: { 'retry-after': '0' } })) as typeof fetch
  try { assert.equal((await articleByTitle('A', 99)).text, 'A\n\nKle.') } finally { globalThis.fetch = real }
})
