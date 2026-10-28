import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { UsageBudget } from '../lib/usage-budget.js'
import { normalizeConfig } from '../lib/config.js'
import { Settings31 } from '../lib/settings31.js'
import { createVoteRunner } from '../lib/vote.js'
import { createBus } from '../lib/bus.js'
import { Ledger } from '../lib/ledger.js'
const options = { system: 'synthetic', messages: [], maxTokens: 10 }
const collect = async stream => { for await (const _ of stream) {} }
test('Business budget: parallel reservations cannot exceed daily call cap; usage and restart persist', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'magi-usage-')); t.after(() => rm(dir, { recursive: true, force: true }))
  const limits = { dailyMaxCalls: 1 }, usage = await new UsageBudget({ dir, limits: () => limits }).init()
  let calls = 0
  const ctx = { llm: { async *stream() { calls++; yield { type: 'usage', usage: { totalTokens: 7 } } } } }
  const result = await Promise.allSettled(['melchior', 'casper'].map(key => collect(usage.context(ctx, key).llm.stream(options))))
  assert.equal(result.filter(r => r.status === 'fulfilled').length, 1); assert.equal(calls, 1)
  assert.equal(result.find(r => r.status === 'rejected').reason.code, 'MAGI_BUDGET')
  assert.equal(Object.values(usage.snapshot().units).reduce((n, u) => n + u.observedTokens, 0), 7)
  assert.deepEqual((await new UsageBudget({ dir, limits: () => limits }).init()).snapshot(), usage.snapshot())
  limits.dailyMaxCalls = null; limits.monthlyMaxCalls = 1
  await assert.rejects(collect(usage.context(ctx, 'casper').llm.stream(options)), /monthly/)
  assert.equal(calls, 1)
})
test('Business budget: token admission, unknown pricing, unknown usage and failed persistence fail closed', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'magi-usage-')); t.after(() => rm(dir, { recursive: true, force: true }))
  const limits = { dailyMaxTokens: 1 }, usage = await new UsageBudget({ dir, limits: () => limits }).init()
  let calls = 0
  const ctx = { llm: { async *stream() { calls++; yield { type: 'text-delta', text: 'no usage provided' } } } }
  await assert.rejects(collect(usage.context(ctx, 'melchior').llm.stream(options)), /Token预算/); assert.equal(calls, 0)
  limits.dailyMaxTokens = null; limits.dailyMaxCost = 1
  await assert.rejects(collect(usage.context(ctx, 'melchior').llm.stream(options)), /可信价格/); assert.equal(calls, 0)
  limits.dailyMaxCost = null
  await collect(usage.context(ctx, 'melchior').llm.stream(options))
  assert.equal(usage.snapshot().units.melchior.unknownUsage, 1)
  assert.ok(usage.snapshot().units.melchior.reservedTokens > 10)
  usage.doc.path = join(dir, 'missing-dir', 'usage.json')
  await collect(usage.context(ctx, 'melchior').llm.stream(options))
  assert.equal(calls, 2)
  limits.dailyMaxCalls = 10
  await assert.rejects(collect(usage.context(ctx, 'melchior').llm.stream(options)), /预算记录不可用/)
  assert.equal(calls, 2)
})
test('Business budget preferences validate nullable limits and preserve unlimited defaults', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'magi-usage-settings-')); t.after(() => rm(dir, { recursive: true, force: true }))
  const preferences = await new Settings31({ dir, config: normalizeConfig({}).config }).init(), settings = preferences.snapshot().settings
  assert.ok(Object.values(settings.budgets).every(v => v === null))
  settings.budgets.dailyMaxCalls = -1
  await assert.rejects(preferences.save({ revision: 0, settings }), /dailyMaxCalls/)
  settings.budgets.dailyMaxCalls = 0
  await preferences.save({ revision: 0, settings })
})
test('Business budget: actual vote bridge admits one parallel stream and does not retry blocked units', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'magi-budget-vote-')); t.after(() => rm(dir, { recursive: true, force: true }))
  let calls = 0
  const ctx = { llm: { async *stream() { calls++; yield { type: 'text-delta', text: JSON.stringify({ stance: 'approve', confidence: .5, reason: 'synthetic result', key_factors: [], risks: [], caveats: '' }) }; yield { type: 'usage', usage: { totalTokens: 5 } };yield {type:'finish',reason:{kind:'stop'}} } } }
  const config = normalizeConfig({ llmMode: 'live', provider: 'synthetic', model: 'synthetic-v1' }).config
  const usage = await new UsageBudget({ dir, limits: () => ({ dailyMaxCalls: 1 }) }).init()
  const runner = createVoteRunner({ ctx, config, usage, bus: createBus(), ledger: new Ledger({ dir: join(dir, 'ledger') }) })
  const result = await runner.runVote({ question: 'synthetic budget validation', criticality: 'normal' })
  assert.equal(calls, 1); assert.equal(result.opinions.filter(o => o.error).length, 2)
  for (const o of result.opinions.filter(o => o.error)) assert.equal(o.attempts.length, 1)
  assert.equal(usage.snapshot().units[Object.keys(usage.snapshot().units)[0]].observedTokens, 5)
})
