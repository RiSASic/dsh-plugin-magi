import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Context } from '@deepseek-ai/cordis'
import { evaluatePluginCompatibility, getDshRuntimeVersion } from '@deepseek-ai/dsh-app-boot'
import { LlmRuntime, LlmAdapter } from '@deepseek-ai/dsh-llm'
import { normalizeConfig } from '../lib/config.js'
import { SettingsStore } from '../lib/settings-store.js'
import { createVoteRunner } from '../lib/vote.js'
import { Ledger } from '../lib/ledger.js'
import { createBus } from '../lib/bus.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertHostCapabilities, gatewayCapabilities } from '../lib/runtime-compat.js'
import { Gateway } from '../lib/gateway.js'
const meta = JSON.parse(await readFile(new URL('../package.json', import.meta.url)))
const supported = ['0.2.0-rc.2', '0.2.1-rc.2', '0.2.1-rc.3']
test('Compatibility: test runtime is the declared dev runtime, never a stale shared host', () => {
  assert.equal(getDshRuntimeVersion(), meta.devDependencies['@deepseek-ai/dsh'], 'Use an isolated build with matching locked dev dependencies')
})
test('Compatibility: beta.1 exact peers explain the three 0.2.1 rejections', () => {
  const old = { name: meta.name, version: '3.0.0-beta.1', peerDependencies: Object.fromEntries(Object.keys(meta.peerDependencies).map(n => [n, supported[0]])) }
  const issue = evaluatePluginCompatibility(old, {}, supported[1])
  // 0.2.0 reports `peers`; 0.2.1 reports unified `requirements` (engines.dsh or peers).
  assert.deepEqual(issue.requirements ?? issue.peers, old.peerDependencies)
  assert.equal(issue.exempted, false)
})
test('Compatibility: bounded 0.2.1 policy accepts tested releases and excludes the next patch line', () => {
  assert.equal(meta.engines.dsh, '0.2.0-rc.2 || >=0.2.1-rc.2 <0.2.2-0')
  for (const range of Object.values(meta.peerDependencies)) assert.equal(range, meta.engines.dsh)
  const peersOnly = structuredClone(meta); delete peersOnly.engines.dsh
  for (const version of supported) {
    assert.equal(evaluatePluginCompatibility(meta, {}, version), undefined)
    assert.equal(evaluatePluginCompatibility(peersOnly, {}, version), undefined)
  }
  // Admitted by policy, not claimed as tested host releases.
  for (const version of ['0.2.1-rc.4', '0.2.1']) {
    assert.equal(evaluatePluginCompatibility(meta, {}, version), undefined)
    assert.equal(evaluatePluginCompatibility(peersOnly, {}, version), undefined)
  }
  for (const version of ['0.2.0-rc.1', '0.2.1-rc.1', '0.2.2-alpha.1', '0.2.2', '0.3.0']) {
    assert.ok(evaluatePluginCompatibility(meta, {}, version))
    assert.ok(evaluatePluginCompatibility(peersOnly, {}, version))
  }
})
test('Compatibility: missing essential host APIs fail before touching settings', () => {
  const ctx={tools:{register(){},get(){}},llm:{stream(){}},webServer:{register(){}},connection:{requestRejection(){}},on(){},effect(){}}
  assert.doesNotThrow(()=>assertHostCapabilities(ctx))
  for(const [owner,key] of [[ctx.tools,'register'],[ctx.llm,'stream'],[ctx.connection,'requestRejection']]){
    const prior=owner[key];delete owner[key];assert.throws(()=>assertHostCapabilities(ctx),/宿主接口不兼容/);owner[key]=prior
  }
})
test('Compatibility: enforcement never silently becomes advisory when native guards or approval disappear', () => {
  const ctx={tools:{get(){},guard(){}},on(){},get:()=>({request(){}})}
  assert.equal(gatewayCapabilities(ctx).supported,true)
  for(const broken of [{...ctx,tools:{get(){}}},{...ctx,get:()=>undefined}]){
    const gate=new Gateway({ctx:broken,policy:{snapshot:()=>({integrationEnabled:true,toolGate:true,gateMode:'enforce'})},audit:{doc:{snapshot:()=>({items:[]})}}})
    assert.throws(()=>gate.install(),/强制网关不能启动/)
    gate.policy={snapshot:()=>({integrationEnabled:false,toolGate:false})}
    assert.equal(gate.install().mode,'advisory')
  }
})
test('Compatibility: runtime packages are host peers, never production or bundled dependencies', () => {
  assert.deepEqual(meta.dependencies ?? {}, {})
  assert.deepEqual(meta.optionalDependencies ?? {}, {})
  assert.equal(meta.bundledDependencies, undefined)
  assert.equal(meta.bundleDependencies, undefined)
  assert.ok(!meta.files.some(p => /node_modules|pnpm-lock|vendor/.test(p)))
})
test('Compatibility: actual LlmRuntime dispatches three independent MAGI routes without network', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'magi-llm-compat-')), ctx = new Context(), calls = []
  t.after(async () => { await ctx.fiber.dispose(); await rm(dir, { recursive: true, force: true }) })
  const llm = new LlmRuntime(ctx)
  class Adapter extends LlmAdapter {
    async listModels(provider) { return [{ id: 'model-' + provider, name: provider }] }
    async *stream(options) {
      calls.push(options)
      yield { type: 'text-delta', text: JSON.stringify({ stance: 'approve', confidence: .9, reason: '合成适配器验证', key_factors: [], risks: [], caveats: '' }) }
      yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 20, totalTokens: 30 } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }
  llm.registerAdapter(['fixture-a', 'fixture-b', 'fixture-c'], new Adapter())
  ctx.provide('agentDefaultModel', { currentSelection: () => ({ provider: 'fixture-a', model: 'model-fixture-a' }) })
  const routes = Object.fromEntries(['melchior', 'balthasar', 'casper'].map((key, i) => [key, { mode: 'fixed', provider: ['fixture-a', 'fixture-b', 'fixture-c'][i], model: 'model-' + ['fixture-a', 'fixture-b', 'fixture-c'][i] }]))
  const config = normalizeConfig({ llmMode: 'live', unitRoutes: routes }).config
  const store = await new SettingsStore({ dir: join(dir, 'settings'), config, ctx }).init()
  const runner = createVoteRunner({ ctx, config, store, ledger: new Ledger({ dir: join(dir, 'ledger') }), bus: createBus() })
  const vote = await runner.runVote({ question: '只用合成数据验证实际模型运行接口？', criticality: 'critical' })
  assert.equal(vote.verdict, 'APPROVE')
  assert.equal(calls.length, 3)
  assert.deepEqual(calls.map(c => c.provider).sort(), ['fixture-a', 'fixture-b', 'fixture-c'])
  for (const call of calls) { assert.equal(call.purpose, 'magi-vote'); assert.ok(call.messages.length); assert.ok(call.system.length) }
  for (const opinion of vote.opinions) { assert.equal(opinion.degraded, undefined); assert.equal(opinion.tokens.totalTokens, 30) }
})
