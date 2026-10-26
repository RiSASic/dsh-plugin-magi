import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { generateCaseTitle, CASE_TITLE_VERSION } from '../lib/case-title.js'
import { normalizeConfig } from '../lib/config.js'
import { Ledger } from '../lib/ledger.js'
import { createBus } from '../lib/bus.js'
import { createVoteRunner } from '../lib/vote.js'
import { buildUserContent } from '../lib/personas.js'

test('Case title: UK study example becomes a short non-voting Japanese-kanji title', () => {
  const result = generateCaseTitle('一个去英国留学的项目，资金完全没有问题，没有个人费用负担，发生在大四的时候，两边的课程内容也差不多。')
  assert.equal(result.title, '英国留学進路')
  assert.equal(result.source, 'heuristic')
  assert.ok(result.title.length >= 4 && result.title.length <= 10)
  assert.ok(!result.title.includes('资金'))
})

test('Case title: explicit labels win, unknown subjects fall back honestly, and vocabulary stays kanji-only', () => {
  assert.deepEqual(generateCaseTitle('一个去英国留学的项目', '英伦进路'), { title: '英伦进路', source: 'label' })
  assert.deepEqual(generateCaseTitle('hello world'), { title: '', source: 'fallback' })
  assert.equal(generateCaseTitle('我该不该辞掉现在的工作？').title, '退職判断')
  assert.equal(generateCaseTitle('是否要做手术？').title, '医療判断')
  assert.equal(generateCaseTitle('请评估这个数据库迁移方案').title, '開発方針')
  for (const question of ['一个去英国留学的项目', '要不要辞职', '是否手术', '数据库迁移']) {
    const title = generateCaseTitle(question).title
    assert.match(title, /^[\u3400-\u9fff々ー]+$/u)
  }
})

test('Case title: the runner persists title metadata once and never feeds it to the persona prompt', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'magi33-title-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const config = normalizeConfig({ llmMode: 'stub', stubDelayMs: 0 }).config
  const ledger = new Ledger({ dir: join(dir, 'ledger') })
  const runner = createVoteRunner({ ctx: {}, config, ledger, bus: createBus() })
  const question = '一个去英国留学的项目，资金完全没有问题，没有个人费用负担。'
  const result = await runner.runVote({ question, context: '只用于标题测试的背景。' })
  assert.equal(result.caseTitle, '英国留学進路')
  assert.equal(result.caseTitleSource, 'heuristic')
  assert.equal(result.caseTitleVersion, CASE_TITLE_VERSION)
  assert.equal(result.question, question)
  const stored = await ledger.get(result.key)
  assert.equal(stored.caseTitle, '英国留学進路')
  assert.equal(stored.question, question)
  const prompt = buildUserContent({ question, context: '只用于标题测试的背景。', criticality: 'normal' })
  assert.ok(!prompt.includes('英国留学進路'))
  const raw = await readFile(join(dir, 'ledger', 'ledger.jsonl'), 'utf8')
  assert.equal(raw.trim().split('\n').length, 1)
  assert.ok(JSON.parse(raw.trim()).caseTitle === '英国留学進路')
})
