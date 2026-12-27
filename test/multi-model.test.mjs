import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, mkdir, writeFile, readFile, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { normalizeConfig } from '../lib/config.js'
import { SettingsStore } from '../lib/settings-store.js'
import { createVoteRunner } from '../lib/vote.js'
import { createApi, API_PATHS } from '../lib/api.js'
import { createBus } from '../lib/bus.js'
import { Ledger } from '../lib/ledger.js'
import { validateRoute, routeFor, modelCatalog } from '../lib/routes.js'
import { PERSONAS } from '../lib/personas.js'
const keys = ['melchior', 'balthasar', 'casper']
const fixed = (i = 0) => ({ mode: 'fixed', provider: 'p' + i, model: 'm' + i })
const output = { stance: 'approve', confidence: .8, reason: '独立结论', key_factors: [], risks: [], caveats: '' }
const logger = { info() {}, warn() {} }
async function fixture(t, raw = {}, stream) {
  const dir = await mkdtemp(join(tmpdir(), 'magi-multi-')); t.after(() => rm(dir, { recursive: true, force: true }))
  const calls = [], ctx = {
    settings: { writable: true },
    agentDefaultModel: { currentSelection: () => ({ provider: 'p0', model: 'm0' }) },
    llm: {
      listProviders: () => [0, 1, 2].map((i) => ({ id: 'p' + i, name: 'P' + i, credentials: 'DO-NOT-EXPOSE' })),
      listModels: async (p) => [{ id: 'm' + p.slice(1), name: 'Model', secret: 'DO-NOT-EXPOSE' }],
      resolveModelInfo: async () => ({ reasoning: { efforts: [{ id: 'low', name: 'Low' }] } }),
      stream(options) {
        calls.push(options)
        if (stream) return stream(options, calls.length)
        return (async function* () {
          yield { type: 'reasoning-delta', text: 'PRIVATE-REASONING' }
          yield { type: 'text-delta', text: JSON.stringify(output) }
    yield {type:'finish',reason:{kind:'stop'}}
          yield { type: 'usage', usage: { inputTokens: 100, outputTokens: 30, totalTokens: 130 } }
          yield { type: 'finish', reason: { kind: 'stop' } }
        })()
      },
    },
  }
  const config = normalizeConfig({ stubDelayMs: 0, ...raw }).config
  const store = await new SettingsStore({ dir: join(dir, 'settings'), config, ctx, logger }).init()
  const ledger = new Ledger({ dir: join(dir, 'ledger') }), bus = createBus()
  const runner = createVoteRunner({ ctx, config, store, ledger, bus, logger })
  return { dir, ctx, config, store, calls, ledger, bus, runner }
}
test('三种模型实际 stream 路由、独立上下文、SSE 与账本证据一致', async (t) => {
  const f = await fixture(t, { unitRoutes: Object.fromEntries(keys.map((k, i) => [k, fixed(i)])) })
  const r = await f.runner.runVote({ question: '三路路由验收', criticality: 'normal' })
  assert.deepEqual(f.calls.map(({ provider, model }) => ({ provider, model })), keys.map((_, i) => ({ provider: 'p' + i, model: 'm' + i })))
  for (const [i, call] of f.calls.entries()) {
    assert.equal(call.messages.length, 1); assert.match(call.system, new RegExp(PERSONAS[i].unit))
    for (const p of PERSONAS.filter((_, j) => i !== j)) assert.ok(!call.system.includes(p.prompt))
    assert.ok(!JSON.stringify(call.messages).includes('独立结论'))
    assert.notEqual(call.messages, f.calls[(i + 1) % 3].messages)
    assert.equal(r.opinions[i].provider, call.provider); assert.equal(r.opinions[i].tokens.inputTokens, 100)
    assert.equal(r.opinions[i].personaSha256.length, 64)
    const event = f.bus.recent().find((e) => e.type === 'unit-done' && e.unit === PERSONAS[i].unit)
    assert.equal(event.opinion.model, call.model)
  }
  assert.equal(r.verdict, 'APPROVE'); assert.equal((await f.ledger.get(r.key)).opinions[2].model, 'm2')
  assert.ok(!JSON.stringify(r).includes('PRIVATE-REASONING'))
})
test('同一模型仍使用三个独立 system prompt；未编辑时继承原默认', async (t) => {
  const f = await fixture(t); await f.runner.runVote({ question: '默认验证' })
  assert.ok(f.calls.every((c) => c.provider === 'p0' && c.model === 'm0'))
  assert.equal(new Set(f.calls.map((c) => c.system)).size, 3)
})
test('default 绕过旧全局；legacy 使用旧全局；fixed 优先', async (t) => {
  const f = await fixture(t, { provider: 'p1', model: 'm1', unitRoutes: { melchior: { mode: 'default' }, casper: fixed(2) } })
  await f.runner.runVote({ question: '优先级' }); assert.deepEqual(f.calls.map((c) => c.model), ['m0', 'm1', 'm2'])
})
test('旧全局成对配置与不完整配对的可读错误', async (t) => {
  const f = await fixture(t, { provider: 'p1', model: 'm1' }); await f.runner.runVote({ question: '旧配置' })
  assert.ok(f.calls.every((c) => c.model === 'm1'))
  assert.throws(() => routeFor({ provider: 'p1' }, 'melchior', {}), /成对/)
  assert.throws(() => validateRoute({ mode: 'fixed', provider: 'p1', model: '' }), /Model/)
})
test('路由与 .md 人格重启持久化、下次投票生效、恢复默认不覆盖旧文件', async (t) => {
  const f = await fixture(t)
  await f.store.save({ unit: 'melchior', route: fixed(1), prompt: 'MELCHIOR-1 私人人格 ABC', revision: 0 })
  const reopened = await new SettingsStore({ dir: f.store.dir, config: f.config, ctx: f.ctx, logger }).init()
  assert.equal(reopened.config().unitRoutes.melchior.model, 'm1')
  assert.equal((await reopened.snapshot()).inputs.units[0].prompt, 'MELCHIOR-1 私人人格 ABC')
  await f.runner.runVote({ question: '新人格' })
  assert.match(f.calls[0].system, /私人人格 ABC/); assert.match(f.calls[0].system, /"stance"/)
  assert.ok(f.calls.slice(1).every((c) => !c.system.includes('私人人格 ABC')))
  const file = f.store.state.personas.melchior.file
  await f.store.save({ unit: 'melchior', reset: true, revision: 1 })
  assert.equal((await f.store.snapshot()).inputs.units[0].prompt, PERSONAS[0].prompt)
  assert.match(await readFile(join(f.store.dir, file), 'utf8'), /私人人格 ABC/)
})
test('投票开始冻结 route/default/persona/contract；并发中保存只影响下一次', async (t) => {
  const f = await fixture(t)
  await f.store.save({ unit: 'melchior', prompt: 'MELCHIOR-1 SNAPSHOT-A', revision: 0 })
  const { done } = await f.runner.startVote({ question: '配置冻结' })
  f.ctx.agentDefaultModel.currentSelection = () => ({ provider: 'p2', model: 'm2' })
  await f.store.save({ unit: 'melchior', route: fixed(1), prompt: 'MELCHIOR-1 SNAPSHOT-B', revision: 1 })
  await done
  assert.ok(f.calls.every((c) => c.model === 'm0')); assert.match(f.calls[0].system, /SNAPSHOT-A/)
  f.calls.length = 0; await f.runner.runVote({ question: '下一次' })
  assert.equal(f.calls[0].model, 'm1'); assert.match(f.calls[0].system, /SNAPSHOT-B/)
})
for (const failure of ['error', 'json', 'timeout', 'terminal']) test(`单模型 ${failure} 降级有实际路由、人格哈希及显式错误`, async (t) => {
  const f = await fixture(t, { timeoutMs: 1000, unitRoutes: Object.fromEntries(keys.map((k, i) => [k, fixed(i)])) }, (o) => (async function* () {
    if (o.model === 'm1') {
      if (failure === 'error') throw new Error('测试错误')
      if (failure === 'timeout') await new Promise((resolve) => setTimeout(resolve, 1100))
      yield { type: 'reasoning-delta', text: 'HIDDEN-SECRET' }
      yield { type: 'text-delta', text: failure === 'terminal' ? JSON.stringify(output) : 'invalid-json' }
      yield { type: 'finish', reason: { kind: 'error', failure: '测试终止' } }; return
    }
    yield { type: 'text-delta', text: JSON.stringify(output) }
    yield {type:'finish',reason:{kind:'stop'}}
  })())
  const r = await f.runner.runVote({ question: '失败注入', criticality: 'normal' })
  assert.equal(r.opinions[1].degraded, true); assert.equal(r.opinions[1].model, 'm1')
  assert.equal(r.opinions[1].stance, null); assert.match(r.opinions[1].reason, /未产生有效投票/)
  assert.equal(r.opinions[1].personaSha256.length, 64); assert.equal(r.verdict, 'INCOMPLETE'); assert.equal(r.authorizationEligible, false)
  assert.ok(!JSON.stringify(r).includes('HIDDEN-SECRET'))
})
test('全部失败返回错误、不落账、不发布 verdict', async (t) => {
  const f = await fixture(t, {}, () => { throw new Error('不可用') })
  await assert.rejects(f.runner.runVote({ question: '全部失败' }), /全部调用失败/)
  assert.equal((await f.ledger.read()).length, 0); assert.ok(!f.bus.recent().some((e) => e.type === 'verdict'))
})
test('取消信号终止三台并拒绝伪造结论', async (t) => {
  const f = await fixture(t); const ac = new AbortController(); ac.abort()
  await assert.rejects(f.runner.runVote({ question: '取消' }, { signal: ac.signal }), /全部调用失败/)
  assert.equal(f.calls.length, 0)
})
test('写入失败回滚、非法路径/字段/过长人格/非法模型/推理参数拒绝', async (t) => {
  const f = await fixture(t)
  for (const payload of [
    { unit: '../contract', prompt: 'xx' }, { unit: 'melchior', path: '/tmp/evil', prompt: 'xx' },
    { unit: 'melchior', prompt: 'x'.repeat(32001) }, { unit: 'melchior', route: { ...fixed(), extra: true } },
    { unit: 'melchior', route: { ...fixed(), provider: 'missing' } }, { unit: 'melchior', route: { ...fixed(), model: 'missing' } },
    { unit: 'melchior', route: { ...fixed(), reasoningEffort: 'unsupported' } },
  ]) await assert.rejects(f.store.save({ revision: 0, ...payload }))
  assert.equal(f.store.state.revision, 0)
  await mkdir(join(f.store.dir, 'settings.json'))
  await assert.rejects(f.store.save({ unit: 'melchior', route: fixed(), prompt: 'test', revision: 0 }))
  assert.equal(f.store.state.revision, 0); assert.deepEqual(f.store.state.personas, {})
})
test('符号链接数据目录与恶意持久化人格引用被拒绝', async (t) => {
  const f = await fixture(t); const alias = join(f.dir, 'alias'); await symlink(f.store.dir, alias)
  await assert.rejects(new SettingsStore({ dir: alias, config: f.config }).init(), /符号链接/)
  await writeFile(f.store.path, JSON.stringify({ version: 1, revision: 1, unitRoutes: {}, personas: { melchior: { file: '../../evil' } } }))
  await assert.rejects(new SettingsStore({ dir: f.store.dir, config: f.config }).init(), /非法人格/)
})
test('支持的 reasoningEffort 真实传入 stream；目录白名单不泄漏凭据', async (t) => {
  const f = await fixture(t, { unitRoutes: { melchior: { ...fixed(), reasoningEffort: 'low' } } })
  await f.runner.runVote({ question: '推理参数' }); assert.equal(f.calls[0].reasoningEffort, 'low')
  assert.equal(f.calls[1].reasoningEffort, undefined)
  assert.ok(!JSON.stringify(await modelCatalog(f.ctx)).includes('DO-NOT-EXPOSE'))
  assert.equal((await modelCatalog({})).manual, true)
})
test('HTTP：无认证/跨站拒绝；无 Origin 与 null Origin 交由认证后放行；非法参数拒绝；认证保存可持久化', async (t) => {
  const f = await fixture(t)
  const authorize = (req) => req.headers.authorization === 'test-operator' ? undefined : 401
  const api = createApi({ ...f, authorize, logger })
  const server = createServer((req, res) => {
    const key = Object.keys(API_PATHS).find((k) => API_PATHS[k] === new URL(req.url, 'http://local').pathname)
    if (key) api[key](req, res); else res.writeHead(404).end()
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => new Promise((r) => server.close(r)))
  const base = 'http://127.0.0.1:' + server.address().port
  const put = (headers, payload = { unit: 'melchior', route: fixed(1), prompt: '新提示词', revision: 0 }) => fetch(base + API_PATHS.config, { method: 'PUT', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(payload) })
  assert.equal((await put({ origin: base })).status, 401)
  assert.equal((await put({ authorization: 'test-operator', origin: 'https://evil.example' })).status, 403)
  for (const origin of [undefined, 'null']) {
    assert.equal((await put({ authorization: 'test-operator', ...(origin ? { origin } : {}) }, { unit: '../evil', prompt: 'x', revision: 0 })).status, 400)
  }
  assert.equal((await put({ authorization: 'test-operator', origin: base }, { unit: '../evil', prompt: 'x', revision: 0 })).status, 400)
  assert.equal((await put({ authorization: 'test-operator', origin: base })).status, 200)
  assert.equal(f.store.state.revision, 1)
  assert.equal((await put({ authorization: 'test-operator', origin: base })).status, 409)
  const config = await (await fetch(base + API_PATHS.config, { headers: { authorization: 'test-operator' } })).json()
  assert.equal(config.routes.melchior.model, 'm1'); assert.ok(!JSON.stringify(config).includes('DO-NOT-EXPOSE'))
})
test('三路同时进入 stream 后才输出，证明保留并发编排', async (t) => {
  let count = 0, release
  const gate = new Promise((r) => { release = r })
  const f = await fixture(t, {}, () => (async function* () {
    count++; if (count === 3) release()
    await gate
    yield { type: 'text-delta', text: JSON.stringify(output) }
    yield {type:'finish',reason:{kind:'stop'}}
  })())
  const result = await f.runner.runVote({ question: '并发屏障', criticality: 'critical' })
  assert.equal(count, 3); assert.equal(result.verdict, 'APPROVE')
})
test('错误路由不触发 stream，失败记录区分未发起请求', async (t) => {
  const f = await fixture(t, { unitRoutes: { balthasar: { mode: 'fixed', provider: 'missing', model: 'missing' } } })
  const result = await f.runner.runVote({ question: '注册检查' })
  assert.equal(f.calls.length, 2); assert.equal(result.opinions[1].degraded, true)
  assert.deepEqual(result.opinions[1].attempts, []); assert.match(result.opinions[1].error, /未注册/)
})
test('重试输入输出 token 分单元累计，不公开 reasoning', async (t) => {
  const attempts = new Map()
  const f = await fixture(t, {}, (o) => (async function* () {
    const unit = PERSONAS.find(p=>o.system.includes(p.unit)).unit
    const n = (attempts.get(unit) ?? 0) + 1; attempts.set(unit, n)
    yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 } }
    yield { type: 'text-delta', text: n === 1 ? '{"stance":"approve","reason":"公开依据",' : JSON.stringify(output) };yield{type:'finish',reason:{kind:'stop'}}
  })())
  const result = await f.runner.runVote({ question: '重试用量' })
  assert.ok(result.opinions.every(o=>o.tokens.inputTokens===20 && o.tokens.outputTokens===10 && o.attempts.length===2))
})

test('v1 service isolates six calls, hides reviewer identities, disposes each activation and validates scores',async t=>{
  const {runner,ctx,store,calls}=await fixture(t,{llmMode:'live'})
  const {decisionService}=await import('../lib/decision-service.js')
  const {parseDecision,parseRequest}=await import('../lib/decision-contract.js')
  const seen=[],disposed=[]
  ctx.tools={guard:()=>()=>{}}
  ctx.subagents={async startActivation(spec){
    seen.push(spec)
    const review=spec.label.endsWith('peerReview')
    const response=review?{reviews:['A','B'].map(id=>({id,score:.85,critique:'核对来源'})),blindSpots:['来源可靠性']}:output
    return {childId:spec.childId,result:Promise.resolve({stopReason:'completed',output:[{type:'text',text:JSON.stringify(response)}]}),async dispose(){disposed.push(spec.childId)}}
  }}
  const service=decisionService(runner,store,'test',new AbortController().signal)
  const card=await service.decide({question:'是否继续',mode:'peer-review'},{parent:{session:{id:'parent'}}})
  assert.equal(card.status,'completed')
  assert.equal(calls.length,0)
  assert.equal(seen.length,6)
  assert.equal(new Set(disposed).size,6)
  assert.ok(seen.every(x=>x.delivery==='caller'&&x.provider==='spawn'&&x.parent.session.id==='parent'))
  for(const spec of seen.slice(3))assert.doesNotMatch(JSON.stringify(spec.prompt),/melchior|balthasar|casper/i)
  assert.equal(card.rankings.length,3)
  assert.deepEqual(card.blindSpots,['来源可靠性'])
  assert.throws(()=>parseDecision({...card,confidence:2}))
  assert.throws(()=>parseRequest({question:'x',context:{secret:'private'}}))
  assert.equal((await service.decide({question:'是否继续'})).mode,'fast')
})

test('trusted project settings only accept role routes and decision mode',async t=>{
  const {projectSettings}=await import('../lib/child-sessions.js')
  const dir=await mkdtemp(join(tmpdir(),'magi-project-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const path=join(dir,'magi.json')
  const ctx = {
    workspaceRegistry: {
      resolveBySession: id => id === 'parent' && ({defaultEnvironmentId:'second'}),
      environments: { mainDirectory(id) { assert.equal(id,'second'); return dir } },
    },
    fs: { resolve: (name,{cwd}) => join(cwd,name), readText: async file => (await import('node:fs/promises')).readFile(file,'utf8') },
  }
  const load = () => projectSettings('magi.json',ctx,{sessionId:'parent'})
  const ok={mode:'peer-review',models:{casper:{provider:'local',model:'test'}}}
  await writeFile(path,JSON.stringify(ok))
  assert.deepEqual(await load(),ok)
  await writeFile(path,JSON.stringify({...ok,apiKey:'invalid'}))
  await assert.rejects(load(),/Invalid MAGI/)
})

test('cancelling a native child disposes only the requested activation',async()=>{
  const {openSessions}=await import('../lib/child-sessions.js')
  const ac=new AbortController()
  let stopped=0,notify
  const result=new Promise(resolve=>{notify=resolve})
  const ctx={tools:{guard:()=>()=>{}},subagents:{async startActivation(spec){
    assert.ok(!('request' in spec))
    return {childId:spec.childId,result,async dispose(){stopped++;notify({stopReason:'cancelled'})}}
  }}}
  const sessions=await openSessions(ctx,{key:'magi-cancel'},{parent:{session:{id:'p'}}},true)
  const stream=sessions.wrap(ctx,'CASPER-3','independent').llm.stream({messages:[],signal:ac.signal})
  const pending=stream.next()
  await new Promise(resolve=>setImmediate(resolve))
  ac.abort()
  await assert.rejects(pending,{name:"AbortError"})
  await sessions.close()
  assert.equal(stopped,1)
})
