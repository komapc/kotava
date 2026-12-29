import test from 'node:test'
import assert from 'node:assert/strict'
import { randomArticle, tidy } from '../src/wikipedia.ts'
test('an article is cut after a sentence, without headings', () => {
  assert.equal(tidy('Bat tir.\n\n\n== Izva ==\nBan tir.', 0, 99), 'Bat tir.\n\nBan tir.')
  assert.equal(tidy('Aaa bbb. Ccc ddd. Eee fff.', 0, 20), 'Aaa bbb. Ccc ddd.')
  assert.equal(tidy('Aaa. ' + 'bbb '.repeat(20), 30, 42).length, 40)
})
test('short articles are skipped', async () => {
  const real = globalThis.fetch
  globalThis.fetch = (async (u: string) => Response.json({ query: { pages: u.includes('generator') ? [{ pageid: 1, title: 'A', length: 900 }, { pageid: 2, title: 'B', length: 900 }, { pageid: 3, title: 'C', length: 5 }] : u.endsWith('=1') ? [{ pageid: 1, title: 'A', extract: 'Kle.' }] : [{ pageid: 2, title: 'B', extract: 'x'.repeat(300) }] } })) as typeof fetch
  try { assert.equal(await randomArticle(200, 1500), 'B\n\n' + 'x'.repeat(300)); await assert.rejects(randomArticle(1000, 1500)) } finally { globalThis.fetch = real }
})
