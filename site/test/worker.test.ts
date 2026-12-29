import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PROMPT, PROMPT_EN } from '../worker/prompt.ts'
test('the site uses the prompt that was measured', () => {
  const py = readFileSync(new URL('../../eval/llm_compare.py', import.meta.url), 'utf8')
  assert.equal(PROMPT, py.match(/BASE = """([\s\S]*?)"""/)![1] + py.match(/MEMO = BASE \+ """([\s\S]*?)"""/)![1])
})
test('the English prompt asks for English everywhere', () => {
  assert.equal(PROMPT_EN.match(/anglais/g)!.length, 3)
  assert.doesNotMatch(PROMPT_EN, /français/)
})
