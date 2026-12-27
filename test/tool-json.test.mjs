import { executeSingleTool } from '../lib/runtime-compat.js'
import { nativeTools } from './native-tools.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { toolJson, defineJsonTool } from '../lib/tool-json.js'
import { ReviewService } from '../lib/review.js'
import { AuditStore } from '../lib/audit.js'
import { profileFixture } from './v3-fixture.mjs'
import { join } from 'node:path'

const payload = { title: 'GAQM guide plan', goal: 'Compile whitelisted problems into a styled review-guide PDF.', candidate: 'ctexbook fandol, clone ddlx style, three chapters, four-part per-problem structure, XeLaTeX output.' }
const output = { schema: { type: 'json' }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] }
async function native(t) {
  const ctx = new Context()
  ctx.provide('systemPrompt', { tools() {}, section() {}, getSectionOrder: () => 1000 })
  const tools = nativeTools(ctx)
  t.after(() => ctx.fiber.dispose())
  const call = (name, args = {}) => executeSingleTool(tools, { name, arguments: args, callId: 'json-regression', signal: new AbortController().signal })
  return { tools, call }
}

test('lossless JSON: reproduce native DSH rejection, then normalize optional nested fields without changing values', async t => {
  const { tools, call } = await native(t)
  const value = { error: undefined, votes: [{ stance: 'approve', tokens: undefined, route: { model: 'synthetic', reasoningEffort: undefined } }], authorized: false }
  tools.register(defineTool({ name: 'broken_json', parameters: {}, output, execute: () => value }))
  const bad = await call('broken_json')
  assert.equal(bad.isError, true)
  assert.match(JSON.stringify(bad.content), /lossless JSON/)
  tools.register(defineJsonTool({ name: 'fixed_json', parameters: {}, output, execute: () => value }))
  const good = await call('fixed_json')
  assert.equal(good.isError, false)
  assert.deepEqual(good.value, { votes: [{ stance: 'approve', route: { model: 'synthetic' } }], authorized: false })
  assert.equal(Object.hasOwn(value, 'error'), true, 'Authored/cached input is not mutated')
})

for (const scenario of ['success', 'rework', 'error', 'incomplete']) test('proposal native lossless boundary: ' + scenario + ', context retained and retry does not call models again', async t => {
  const fixture = await profileFixture(t), host = await native(t)
  let calls = 0, receivedContext
  const runner = { async runVote(input) {
    calls++; receivedContext = input.context
    if (scenario === 'error') throw new Error('Synthetic provider failure')
    return {
      key: 'magi-synthetic-proposal', verdict: 'APPROVE', deliberationComplete: scenario !== 'incomplete', authorizationEligible: scenario !== 'incomplete',
      opinions: [0, 1, 2].map(i => ({ unit: String(i), stance: scenario === 'rework' && i > 0 ? 'reject' : 'approve', reason: 'Synthetic public reason', risks: undefined, caveats: '', tokens: undefined, route: { reasoningEffort: undefined } })),
    }
  } }
  const audit = await new AuditStore(join(fixture.dir, 'review')).init()
  const review = await new ReviewService({ dir: join(fixture.dir, 'review'), runner, profiles: fixture.profiles, policy: fixture.policy, audit }).init()
  const exec = { agent: { id: 'synthetic-actor', session: { id: 'synthetic-actor', seq: 1, eventAt: () => ({ type: 'turn/start' }), header: { cwd: '/synthetic' } } } }
  host.tools.register(defineJsonTool({ name: 'magi_review_proposal', parameters: { title: { type: 'string', required: true }, goal: { type: 'string', required: true }, candidate: { type: 'string', required: true } }, output, execute: args => review.proposal(args, exec) }))
  const first = await host.call('magi_review_proposal', payload)
  assert.equal(first.isError, false)
  assert.equal(first.value.executionAuthorized, false)
  assert.equal(JSON.parse(receivedContext).candidate, payload.candidate)
  assert.equal(Object.hasOwn(first.value, 'error'), scenario === 'error')
  if (['error', 'incomplete'].includes(scenario)) assert.equal(first.value.nextAction, 'INCOMPLETE')
  const again = await host.call('magi_review_proposal', payload)
  assert.equal(again.isError, false)
  assert.equal(again.value.cached, true)
  assert.equal(calls, 1)
})

test('lossless projection rejects corrupt values instead of silently replacing them', () => {
  for (const value of [NaN, Infinity, -0, 1n, undefined, new Date(), [, 1], [undefined]]) assert.throws(() => toolJson(value), TypeError)
  const cycle = {}; cycle.self = cycle
  assert.throws(() => toolJson(cycle), TypeError)
  assert.deepEqual(toolJson({ absent: undefined, explicit: null, zero: 0 }), { explicit: null, zero: 0 })
})

test('proposal forwards explicit protocol and retains optional critique failure details with three real votes',async t=>{
 const fixture=await profileFixture(t),audit=await new AuditStore(join(fixture.dir,'protocol-review')).init();let protocol
 const trace={status:'incomplete',stopReason:'insufficient-structured-claims',initialVotes:[],critiques:[],revisions:[]}
 const runner={async runVote(input){protocol=input.protocol;return{key:input.voteId,coreStatus:'complete',deliberationComplete:false,deliberationTrace:trace,verdict:'APPROVE',opinions:[0,1,2].map(i=>({unit:String(i),stance:'approve',reason:'真实公开理由'})),enhancements:{critique:{status:'degraded',message:'缺少结构化主张'}}}}}
 const review=await new ReviewService({dir:join(fixture.dir,'protocol-review'),runner,profiles:fixture.profiles,policy:fixture.policy,audit}).init()
 const exec={agent:{id:'native-protocol',session:{id:'native-protocol',seq:1,eventAt:()=>({type:'turn/start'})}}}
 const r=await review.proposal({...payload,protocol:'independent'},exec)
 assert.equal(protocol,'independent');assert.equal(r.votes.length,3);assert.equal(r.coreStatus,'complete');assert.equal(r.nextAction,'INCOMPLETE');assert.deepEqual(r.deliberationTrace,trace);assert.equal(r.executionAuthorized,false)
})
