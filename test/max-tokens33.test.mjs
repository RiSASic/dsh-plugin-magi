import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { modelJson, TaskBudget, RETRY_MAX_TOKENS_CAP } from '../lib/model-json.js'
import { DeliberationEngine } from '../lib/deliberation.js'
import { DeliberatorService, deterministicSummary, synthesisInput } from '../lib/deliberator.js'
import { DEFAULT_DELIBERATOR } from '../lib/deliberator-settings.js'
import { defaultSettings31 } from '../lib/settings31.js'
import { normalizeConfig } from '../lib/config.js'
import { PERSONAS } from '../lib/personas.js'
import { digest } from '../lib/v3-state.js'
import { friendlyError, errorKey } from '../lib/errors.js'

const opinion = stance => ({ stance, confidence: .6, reason: '简短公开理由', key_factors: [], risks: [], caveats: '' })
const partial = '{"stance":"approve","confidence":0.6,"reason":"被截断'
const fullVote = JSON.stringify({ ...opinion('approve') })
const ctxWith = handler => ({ llm: { async *stream(options) { yield* handler(options) } } })
const base = { route: { provider: 'fixture', model: 'm-test' }, prompt: '契约', data: { question: '是否执行？' } }

test('T1: 小输出上限截断 → MAX_TOKENS 结构化失败，残缺回答绝不解析为赞成票', async () => {
  const seen = []
  const ctx = ctxWith(function* (options) {
    seen.push(options)
    yield { type: 'text-delta', text: fullVote } // 即使给出完整 JSON……
    yield { type: 'text-delta', text: '，又开始输出但被截断' }
    yield { type: 'usage', usage: { inputTokens: 100, outputTokens: 2000, totalTokens: 2100 } }
    yield { type: 'finish', reason: { kind: 'max-tokens' } } // ……只要被截断就不接受
  })
  await assert.rejects(modelJson({ ctx, ...base, maxTokens: 2000 }), e => {
    assert.equal(e.code, 'MAX_TOKENS')
    assert.equal(e.diagnostics.finishReason, 'max-tokens')
    assert.equal(e.diagnostics.maxOutputTokens, 2000)
    assert.equal(e.tokens.totalTokens, 2100)
    assert.match(e.message, /模型未完整结束：max-tokens/)
    return true
  })
  assert.equal(seen[0].maxTokens, 2000)
  assert.equal(seen[0].provider, 'fixture')
})

test('T2: 合理上限下正常完成，诊断带 attempts 与 maxOutputTokens', async () => {
  const ctx = ctxWith(function* () {
    yield { type: 'text-delta', text: fullVote }
    yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 20, totalTokens: 30 } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  })
  const result = await modelJson({ ctx, ...base, maxTokens: 4096 })
  assert.equal(result.value.stance, 'approve')
  assert.equal(result.modelCalls, 1)
  assert.equal(result.attempts, 1)
  assert.equal(result.maxOutputTokens, 4096)
  assert.equal(result.tokens.outputTokens, 20)
})

test('T3: 隐藏推理耗尽输出预算 → 截断失败并记录 reasoningChars，不产生有效票', async () => {
  const ctx = ctxWith(function* () {
    yield { type: 'reasoning-delta', text: '隐'.repeat(500) }
    yield { type: 'reasoning-delta', text: '藏'.repeat(500) }
    yield { type: 'finish', reason: { kind: 'max-tokens' } }
  })
  await assert.rejects(modelJson({ ctx, ...base, maxTokens: 2000 }), e => {
    assert.equal(e.code, 'MAX_TOKENS')
    assert.equal(e.diagnostics.reasoningChars, 1000)
    return true
  })
})

test('T4: 截断后有界重试成功 —— 上限翻倍 + 压缩提示，且只重试一次', async () => {
  const seen = [], retries = []
  const ctx = ctxWith(function* (options) {
    seen.push(options)
    if (seen.length === 1) {
      yield { type: 'text-delta', text: partial }
      yield { type: 'finish', reason: { kind: 'max-tokens' } }
    } else {
      yield { type: 'text-delta', text: fullVote }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  })
  const result = await modelJson({ ctx, ...base, maxTokens: 2000, onRetry: info => retries.push(info) })
  assert.equal(result.value.stance, 'approve')
  assert.equal(result.modelCalls, 2)
  assert.equal(result.attempts, 2)
  assert.equal(retries.length, 1)
  assert.equal(retries[0].nextMaxTokens, 4000)
  assert.equal(seen[0].maxTokens, 2000)
  assert.equal(seen[1].maxTokens, 4000)
  assert.ok(seen[1].system.includes('压到最短'))
})

test('T5: 两次都截断 → 如实失败；重试上限翻倍但受硬顶约束', async () => {
  const seen = [], retries = []
  const ctx = ctxWith(function* (options) {
    seen.push(options)
    yield { type: 'text-delta', text: partial }
    yield { type: 'finish', reason: { kind: 'max-tokens' } }
  })
  await assert.rejects(modelJson({ ctx, ...base, maxTokens: 20000, onRetry: info => retries.push(info) }), e => {
    assert.equal(e.code, 'MAX_TOKENS')
    assert.equal(e.diagnostics.attempt, 2)
    return true
  })
  assert.equal(retries.length, 1)
  assert.equal(seen.length, 2)
  assert.equal(seen[1].maxTokens, RETRY_MAX_TOKENS_CAP) // 40000 → 被 32000 硬顶夹住
})

test('T6: 重试受预算限制 —— 钩子拒绝时不发起第二次调用，预算错误与截断可区分', async () => {
  let calls = 0
  const ctx = ctxWith(function* () {
    calls++
    yield { type: 'text-delta', text: partial }
    yield { type: 'finish', reason: { kind: 'max-tokens' } }
  })
  await assert.rejects(modelJson({
    ctx, ...base, maxTokens: 2000,
    onRetry: () => { throw Object.assign(new Error('任务预算耗尽'), { code: 'BUDGET' }) },
  }), e => {
    assert.equal(e.code, 'BUDGET')
    assert.equal(e.truncation.finishReason, 'max-tokens') // 截断诊断仍随错误保留
    return true
  })
  assert.equal(calls, 1) // 没有绕过预算偷偷重投
  assert.equal(errorKey('任务预算耗尽'), 'error.budget')
  assert.equal(errorKey('模型未完整结束：max-tokens'), 'error.outputLimit')
  assert.notEqual(friendlyError(Object.assign(new Error('模型未完整结束：max-tokens'), { code: 'MAX_TOKENS' })).message, '任务预算耗尽')
})

test('T7: 首轮截断重试成功时不重投已完成单元；失败单元保留模型/阶段/调用编号', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'magi33-maxtok-'))
  const counts = {}
  const answer = i => JSON.stringify({
    ...opinion(i === 2 ? 'reject' : 'approve'),
    claims: [{ claimId: 'C' + i, issueKey: 'boundary', kind: 'fact', statement: '公开主张' + i, position: i === 2 ? 'no' : 'yes', sourceIds: [] }],
  })
  const ctx = ctxWith(function* (options) {
    const i = PERSONAS.findIndex(p => 'm' + p.temperatureKey === options.model)
    counts[options.model] = (counts[options.model] ?? 0) + 1
    if (i === 2 && counts[options.model] === 1) {
      yield { type: 'text-delta', text: partial }
      yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 2000, totalTokens: 2010 } }
      yield { type: 'finish', reason: { kind: 'max-tokens' } }
    } else {
      yield { type: 'text-delta', text: answer(i) }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  })
  try {
    const engine = await new DeliberationEngine({ dir, ctx }).init()
    const out = await engine.run({
      voteId: 'vote-maxtok', question: '是否执行？', protocol: 'independent',
      snapshot: snapshot(), limits: { ...limits() },
    })
    assert.equal(out.trace.initialVotes[2].status, 'completed') // 重试成功
    assert.equal(counts['mcasper'], 2) // 只有被截断的单元重投一次
    assert.equal(counts['mmelchior'], 1)
    assert.equal(counts['mbalthasar'], 1)
    assert.equal(out.trace.complete, true)
    assert.ok(out.trace.initialVotes.every(v => v.callNo >= 1)) // 调用编号保留
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('T8: 复判截断（重试仍失败）→ 保留首轮票、verdict INCOMPLETE，绝不冒充赞成/反对', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'magi33-maxtok-rev-'))
  const answer = (i, phase) => {
    if (phase === 'initial') return JSON.stringify({
      ...opinion(i === 2 ? 'reject' : 'approve'),
      claims: [{ claimId: 'C' + i, issueKey: 'boundary', kind: 'fact', statement: '公开主张' + i, position: i === 2 ? 'no' : 'yes', sourceIds: [] }],
    })
    if (phase === 'critique') return JSON.stringify({ questions: [{ targetUnit: PERSONAS[(i + 1) % 3].unit, claimId: 'C' + ((i + 1) % 3), sourceIds: [], question: '请复核该主张的边界条件与适用范围。', uncertainty: '边界未独立核验' }] })
    return JSON.stringify({ ...opinion(i === 2 ? 'reject' : 'approve'), changeReason: '保持原票', changeKind: 'no_change', basisClaimIds: [], basisSourceIds: [], unresolved: [] })
  }
  const calls = {}
  const ctx = ctxWith(function* (options) {
    const i = PERSONAS.findIndex(p => 'm' + p.temperatureKey === options.model)
    const phase = options.system.includes('独立复判') ? 'revision' : options.system.includes('仅对给定公开主张') ? 'critique' : 'initial'
    const key = options.model + ':' + phase
    calls[key] = (calls[key] ?? 0) + 1
    if (i === 2 && phase === 'revision') {
      yield { type: 'text-delta', text: partial }
      yield { type: 'finish', reason: { kind: 'max-tokens' } }
    } else {
      yield { type: 'text-delta', text: answer(i, phase) }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  })
  try {
    const engine = await new DeliberationEngine({ dir, ctx }).init()
    const out = await engine.run({
      voteId: 'vote-maxtok-rev', question: '是否执行？', protocol: 'full_critique',
      snapshot: snapshot(), limits: { ...limits() },
    })
    const revision = out.trace.revisions[2]
    assert.equal(revision.status, 'failed')
    assert.equal(revision.errorKey, 'error.outputLimit')
    assert.match(revision.error, /输出上限/)
    assert.equal(revision.errorDetail.stage, 'revision')
    assert.equal(revision.errorDetail.model, 'mcasper') // 诊断带模型
    assert.equal(calls['mcasper:revision'], 2) // 只对被截断调用重试一次
    assert.equal(calls['mmelchior:revision'], 1) // 已完成单元不重投
    assert.equal(out.trace.finalVotes[2].retainedAfterRevisionFailure, true)
    assert.equal(out.trace.finalVotes[2].stance, 'reject') // 保留首轮真实票
    assert.equal(out.trace.stopReason, 'revision-incomplete')
    assert.equal(out.tally.verdict, 'INCOMPLETE')
    assert.equal(out.authorizationEligible, false)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('T9: 质询截断（重试仍失败）→ 质询阶段单独失败，首轮票不被改写', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'magi33-maxtok-cri-'))
  const answer = (i, phase) => {
    if (phase === 'initial') return JSON.stringify({
      ...opinion(i === 2 ? 'reject' : 'approve'),
      claims: [{ claimId: 'C' + i, issueKey: 'boundary', kind: 'fact', statement: '公开主张' + i, position: i === 2 ? 'no' : 'yes', sourceIds: [] }],
    })
    return JSON.stringify({ questions: [{ targetUnit: PERSONAS[(i + 1) % 3].unit, claimId: 'C' + ((i + 1) % 3), sourceIds: [], question: '请复核该主张的边界条件与适用范围。', uncertainty: '边界未独立核验' }] })
  }
  const ctx = ctxWith(function* (options) {
    const i = PERSONAS.findIndex(p => 'm' + p.temperatureKey === options.model)
    const phase = options.system.includes('仅对给定公开主张') ? 'critique' : 'initial'
    if (i === 1 && phase === 'critique') {
      yield { type: 'text-delta', text: partial }
      yield { type: 'finish', reason: { kind: 'max-tokens' } }
    } else {
      yield { type: 'text-delta', text: answer(i, phase) }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  })
  try {
    const engine = await new DeliberationEngine({ dir, ctx }).init()
    const out = await engine.run({
      voteId: 'vote-maxtok-cri', question: '是否执行？', protocol: 'full_critique',
      snapshot: snapshot(), limits: { ...limits() },
    })
    const critique = out.trace.critiques[1]
    assert.equal(critique.status, 'failed')
    assert.equal(critique.errorKey, 'error.outputLimit')
    assert.equal(critique.errorDetail.stage, 'critique')
    assert.equal(out.trace.stopReason, 'critique-incomplete')
    assert.ok(out.trace.initialVotes.every(v => v.status === 'completed')) // 首轮票保留
    assert.equal(out.authorizationEligible, false)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('T10: 第四综合器截断 —— 一次重试成功；重试也失败时确定性回退且不改三票', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'magi33-maxtok-syn-'))
  const record = () => ({
    key: 'magi-33-maxtok', question: 'Should we adopt this plan?', criticality: 'critical', verdict: 'VETO',
    tally: { approve: 2, reject: 1 },
    opinions: PERSONAS.map((p, i) => ({ unit: p.unit, stance: i === 2 ? 'reject' : 'approve', confidence: .8, reason: 'Bounded benefit.', key_factors: [], risks: [], caveats: '', status: 'completed' })),
  })
  const settings = defaultSettings31(normalizeConfig({ llmMode: 'live' }).config)
  settings.deliberator = { ...structuredClone(DEFAULT_DELIBERATOR), enabled: true, route: { mode: 'fixed', provider: 'fixture', model: 'synthesis-only' } }
  // 情形 A：第一次截断，重试成功
  let calls = 0
  const synInput = synthesisInput(record(), 'zh-CN')
  const okCtx = ctxWith(function* (options) {
    calls++
    if (calls === 1) { yield { type: 'text-delta', text: '{"summary":"截' }; yield { type: 'finish', reason: { kind: 'max-tokens' } } }
    else { yield { type: 'text-delta', text: JSON.stringify(deterministicSummary(synInput)) }; yield { type: 'finish', reason: { kind: 'stop' } } }
  })
  const service = await new DeliberatorService({ dir, ctx: okCtx, settings: () => settings }).init()
  const { reportId } = await service.start(record())
  const report = await service.wait(reportId)
  assert.equal(report.status, 'completed', report.error)
  assert.equal(calls, 2)
  assert.equal(report.usage.retryCalls, 1)
  // 情形 B：两次都截断 → 确定性回退、错误对用户可读、三票不动
  const badCtx = ctxWith(function* () {
    yield { type: 'text-delta', text: '{"summary":"截' }
    yield { type: 'finish', reason: { kind: 'max-tokens' } }
  })
  const service2 = await new DeliberatorService({ dir: join(dir, 'v2'), ctx: badCtx, settings: () => settings }).init()
  const original = record(), before = JSON.stringify(original)
  const started = await service2.start(original)
  const failed = await service2.wait(started.reportId)
  assert.equal(failed.status, 'failed')
  assert.equal(failed.errorKey, 'error.outputLimit')
  assert.match(failed.error, /输出上限/)
  assert.equal(failed.errorDetail.stage, 'synthesis')
  assert.equal(failed.errorDetail.model, 'synthesis-only')
  assert.ok(failed.fallback.unitSummaries.length === 3)
  assert.equal(JSON.stringify(original), before) // 原始三票不可变
  assert.equal(failed.usage.retryCalls, 1)
  await rm(dir, { recursive: true, force: true })
})

test('T11: 取消后不重试；单次截断错误与 200k 任务总预算错误是两种不同消息', async () => {
  const controller = new AbortController()
  let calls = 0
  const ctx = ctxWith(function* (options) {
    calls++
    yield { type: 'text-delta', text: partial }
    controller.abort()
    yield { type: 'finish', reason: { kind: 'aborted', failure: { message: 'aborted' } } }
  })
  await assert.rejects(modelJson({ ctx, ...base, signal: controller.signal, onRetry: () => { throw new Error('不应重试') } }), e => {
    assert.equal(e.code, 'CANCELLED')
    return true
  })
  assert.equal(calls, 1)
  // 预算语义区分：TaskBudget 的 200000 是任务预留总预算，不是单次输出上限
  const budget = new TaskBudget({ maxCalls: 9, maxCallsPerRound: 3, maxTokens: 200000, maxCost: null, timeoutMs: 60000 }, { mock: true })
  budget.reserve({ prompt: 'p', data: {} }, 'initial', { provider: 'x', model: 'y' }, 2000)
  assert.ok(budget.reservedTokens < 200000)
  assert.equal(budget.snapshot().limits.maxTokens, 200000)
  const tiny = new TaskBudget({ maxCalls: 9, maxCallsPerRound: 3, maxTokens: 5000, maxCost: null, timeoutMs: 60000 }, { mock: true })
  tiny.reserve({ prompt: 'p', data: {} }, 'initial', { provider: 'x', model: 'y' }, 2000)
  assert.throws(() => tiny.retry({ prompt: 'p', data: {} }, 'initial-retry', { provider: 'x', model: 'y' }, 4000), /任务预算耗尽/)
})

// —— 测试辅助 ——
function limits() { return { enabled: true, defaultProtocol: 'selective_critique', sceneProtocols: {}, checkCriticalEvidenceConflict: true, triggers: ['fact', 'evidence', 'reasoning', 'risk', 'omission'], maxRounds: 1, maxCallsPerRound: 3, maxCalls: 9, maxTokens: 200000, maxCost: null, timeoutMs: 90000, requireComplete: true, saveDetailedTrace: true } }
function snapshot() {
  return {
    config: normalizeConfig({ llmMode: 'live' }).config,
    profile: { id: 'research', revision: 1, sha256: 'profile-hash' },
    policy: { revision: 2, sha256: 'policy-hash' },
    routes: PERSONAS.map(p => ({ provider: 'fixture', model: 'm' + p.temperatureKey })),
    inputs: { units: PERSONAS.map(p => ({ ...p, prompt: p.prompt, sha256: digest(p.prompt) })), contract: { prompt: 'JSON contract', sha256: 'contract-hash' } },
  }
}
