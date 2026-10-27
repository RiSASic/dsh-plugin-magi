import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { createApi, API_PATHS } from '../lib/api.js'
import { createVoteRunner } from '../lib/vote.js'
import { normalizeConfig } from '../lib/config.js'
import { Ledger } from '../lib/ledger.js'
import { createBus } from '../lib/bus.js'
import { EvidenceBroker } from '../lib/evidence-broker.js'
import { DEFAULT32 } from '../lib/settings32.js'

// No network provider, credentials, or live user inputs. Three streams are mocks.
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'magi-http500-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const ledger = new Ledger({ dir }), bus = createBus({ retainVotes: true })
  const config = normalizeConfig({ llmMode: 'live', provider: 'synthetic', model: 'mock', stubDelayMs: 0 }).config
  let calls = 0
  const ctx = { llm: { async *stream() {
    calls++
    yield { type: 'text-delta', text: JSON.stringify({ stance: 'approve', confidence: 0.8, reason: 'Synthetic result', key_factors: [], risks: [], caveats: '' }) }
    yield { type: 'finish', reason: { kind: 'stop' } }
  } } }
  const protocolSettings = structuredClone(DEFAULT32)
  const evidenceBroker = await new EvidenceBroker({ dir: join(dir, 'evidence'), settings: () => ({ enabled: false }) }).init()
  const dependencies = { ctx, ledger, bus, config, evidenceBroker, preferences32: { snapshot: () => ({ revision: 1, settings: structuredClone(protocolSettings) }) } }
  const runner = createVoteRunner(dependencies)
  const input = { question: '是否整理书桌？', voteId: 'magi-client-synthetic-1' }
  return { dir, ledger, bus, config, ctx, dependencies, runner, protocolSettings, input, calls: () => calls }
}

async function http(t, f, overrides = {}) {
  const logs = []
  const api = createApi({ ...f, logger: { warn: value => logs.push(value) }, ...overrides })
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname
    const key = Object.keys(API_PATHS).find(k => API_PATHS[k] === path)
    if (key) api[key](req, res)
    else { res.writeHead(404); res.end() }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve) }))
  const base = 'http://127.0.0.1:' + server.address().port
  return { logs, post: input => fetch(base + API_PATHS.vote, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) }), get: id => fetch(base + API_PATHS.result + '?id=' + encodeURIComponent(id)) }
}

test('HTTP500 root: explicit packet + disabled EvidenceBroker fails preflight before seq/models/ledger, with actionable 409 and requestId', async t => {
  const f = await fixture(t)
  f.protocolSettings.deliberation.enabled = true
  const server = await http(t, f)
  const response = await server.post({ ...f.input, evidencePacketId: 'ev-00000000-0000-0000-0000-000000000000' }), body = await response.json()
  assert.equal(response.status, 409)
  assert.equal(body.code, 'EVIDENCE_DISABLED')
  assert.match(body.error, /显式指定/)
  assert.equal(body.requestId, response.headers.get('x-request-id'))
  assert.equal(body.voteId, f.input.voteId)
  assert.equal(f.ledger.counter.seq, 0)
  assert.equal(f.calls(), 0)
  assert.equal((await f.ledger.read()).length, 0)
  assert.equal(f.bus.recent().length, 0)
  assert.match(server.logs[0], /createJob/)
  assert.ok(!server.logs[0].includes(f.input.question))
})

test('HTTP500: explicit independent remains available without changing critique/evidence settings', async t => {
  const f = await fixture(t)
  f.protocolSettings.deliberation.enabled = true
  const result = await f.runner.runVote({ ...f.input, protocol: 'independent' })
  assert.deepEqual(result.tally, { approve: 3, reject: 0 })
  assert.equal(f.protocolSettings.deliberation.enabled, true)
  assert.equal(f.dependencies.evidenceBroker.configuration().enabled, false)
  assert.equal(f.calls(), 3)
  assert.equal((await f.ledger.read()).length, 1)
})

test('HTTP500: unavailable EvidenceBroker returns 503 before any model call', async t => {
  const f = await fixture(t)
  f.protocolSettings.deliberation.enabled = true
  const runner = createVoteRunner({ ...f.dependencies, evidenceBroker: undefined })
  await assert.rejects(runner.runVote({ ...f.input, evidencePacketId: 'ev-00000000-0000-0000-0000-000000000000' }), e => e.status === 503 && e.code === 'EVIDENCE_UNAVAILABLE')
  assert.equal(f.calls(), 0)
})

test('HTTP500: parallel same voteId and completed retries share three mock calls and one JSONL record', async t => {
  const f = await fixture(t)
  const results = await Promise.all(Array.from({ length: 5 }, () => f.runner.runVote(f.input)))
  assert.ok(results.every(r => r.key === f.input.voteId))
  await f.runner.runVote(f.input)
  assert.equal(f.calls(), 3)
  assert.equal((await f.ledger.read()).length, 1)
  await assert.rejects(f.runner.runVote({ ...f.input, question: 'A different synthetic request' }), e => e.code === 'VOTE_ID_CONFLICT')
  assert.equal(f.calls(), 3)
})

test('HTTP500: failed ledger append emits persistence error, retains result across runner restart and retries without models', async t => {
  const f = await fixture(t)
  const append = f.ledger.append.bind(f.ledger)
  f.ledger.append = async () => { throw new Error('synthetic disk failure') }
  await assert.rejects(f.runner.runVote(f.input), e => e.code === 'LEDGER_WRITE_FAILED' && e.voteId === f.input.voteId)
  assert.equal(f.bus.recent().some(e => e.type === 'verdict'), false)
  assert.equal(f.bus.recent().at(-1).stage, 'persistence')
  const pending = await f.runner.lookupVote(f.input.voteId)
  assert.equal(pending.persistence.status, 'pending')
  assert.equal(pending.authorizationEligible, false)
  assert.deepEqual(pending.tally, { approve: 3, reject: 0 })
  f.ledger.append = append
  const restarted = createVoteRunner(f.dependencies)
  const result = await restarted.runVote(f.input)
  assert.equal(result.persistence.status, 'recorded')
  assert.equal(f.calls(), 3)
  assert.equal((await f.ledger.read()).length, 1)
})

test('HTTP500: success is broadcast only after actual persistence', async t => {
  const f = await fixture(t)
  const append = f.ledger.append.bind(f.ledger)
  let saved = false
  const observed = []
  f.ledger.append = async result => { await append(result); saved = true }
  f.bus.subscribe(event => { if (event.type === 'verdict') observed.push(saved) })
  await f.runner.runVote(f.input)
  assert.deepEqual(observed, [true])
  assert.equal(f.bus.recent().at(-1).type, 'verdict')
})

test('HTTP500: append succeeds but index fails; retries check real JSONL and cannot duplicate it', async t => {
  const f = await fixture(t)
  await f.ledger.init()
  await mkdir(join(f.dir, 'ledger.index.json'))
  const result = await f.runner.runVote(f.input)
  assert.equal(result.verdict, 'APPROVE')
  await assert.rejects(f.ledger.append(result))
  const lines = (await readFile(f.ledger.ledgerPath, 'utf8')).trim().split('\n')
  assert.equal(lines.length, 1)
  assert.equal((await f.runner.runVote(f.input)).key, result.key)
  assert.equal(f.calls(), 3)
})

test('HTTP500: response serialization failure returns voteId/requestId, GET restores real result, retry never recalls models', async t => {
  const f = await fixture(t)
  const runner = { ...f.runner, async startVote(input) {
    const handle = await f.runner.startVote(input)
    await handle.done
    const circular = {}; circular.self = circular
    return { ...handle, job: { ...handle.job, profile: circular } }
  } }
  const server = await http(t, f, { runner })
  const response = await server.post(f.input), error = await response.json()
  assert.equal(response.status, 500)
  assert.equal(error.voteId, f.input.voteId)
  assert.ok(error.requestId)
  const recovered = await (await server.get(f.input.voteId)).json()
  assert.equal(recovered.persistence.status, 'recorded')
  assert.deepEqual(recovered.tally, { approve: 3, reject: 0 })
  await server.post(f.input)
  assert.equal(f.calls(), 3)
  assert.equal((await f.ledger.read()).length, 1)
  assert.match(server.logs[0], /sendJson/)
})

test('HTTP500: interrupted durable checkpoint blocks repeated models after process restart', async t => {
  const f = await fixture(t)
  await f.ledger.checkpointVote({ key: f.input.voteId, question: f.input.question }, 'running')
  await assert.rejects(f.runner.runVote(f.input), e => e.code === 'VOTE_INTERRUPTED')
  assert.equal(f.calls(), 0)
})

test('HTTP500: API unexpected errors expose correlation only, never provider credentials or private context', async t => {
  const f = await fixture(t)
  const secret = 'SYNTHETIC_CREDENTIAL_AND_PRIVATE_CONTEXT'
  const server = await http(t, f, { runner: { startVote() { throw new Error(secret) } } })
  const response = await server.post(f.input), body = await response.json()
  assert.equal(response.status, 500)
  assert.equal(body.code, 'INTERNAL_ERROR')
  assert.ok(body.requestId)
  assert.ok(!JSON.stringify(body).includes(secret))
  assert.ok(!server.logs.join('\n').includes(secret))
})

test('HTTP500: synchronous synthesizer failure cannot undo a recorded vote', async t => {
  const f = await fixture(t)
  const runner = createVoteRunner({ ...f.dependencies, synthesizer: { freezeSettings: () => ({}), automatic() { throw new Error('synthetic auxiliary failure') } } })
  assert.equal((await runner.runVote(f.input)).verdict, 'APPROVE')
  assert.equal((await f.ledger.read()).length, 1)
  assert.equal(f.bus.recent().at(-1).type, 'verdict')
})

test('HTTP500: legacy recorded voteId is checked before models; malformed result IDs remain 404', async t => {
  const f = await fixture(t)
  const record = { key: 'magi-0010-aaaaaa', id: 'MAGI-DECISION No.0010', question: f.input.question, opinions: [], tally: { approve: 3, reject: 0 }, verdict: 'APPROVE' }
  await f.ledger.append(record)
  assert.equal((await f.runner.runVote({ ...f.input, voteId: record.key })).key, record.key)
  assert.equal(f.calls(), 0)
  assert.equal((await f.ledger.read()).length, 1)
  const server = await http(t, f)
  assert.equal((await server.get('missing')).status, 404)
  assert.equal((await server.get('../../invalid')).status, 404)
})
