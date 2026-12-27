import { executeSingleTool } from '../lib/runtime-compat.js'
import { mountAgentLoopTestDependencies, createLiveSession } from '@deepseek-ai/dsh-agent-loop-testkit'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { ApprovalService } from '@deepseek-ai/dsh-user-approval'
import { LocalFileSystem } from '@deepseek-ai/dsh-fs-local'
import { apply as fsTools } from '@deepseek-ai/dsh-tool-fs'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { profileFixture } from './v3-fixture.mjs'
import { Gateway } from '../lib/gateway.js'
import { AuditStore } from '../lib/audit.js'
const tick=()=>new Promise(r=>setTimeout(r,10))
async function fixture(t,{automatic=false,enable=true,approve=3,approvalPolicy='ask',mode='enforce',autoMode=false,autoOutcome='allow'}={}){
 const f=await profileFixture(t),workspace=join(f.dir,'workspace');await mkdir(workspace)
 const ctx = new Context()
 await mountAgentLoopTestDependencies(ctx)
 f.cleanup.push(() => ctx.fiber.dispose())
 const tools = ctx.tools
 ctx.provide('workingDirectory',{ensure:async()=>workspace})
 new LocalFileSystem(ctx,{cwd:workspace,diffBasisMaxBytes:1000000});fsTools(ctx,{read:true,write:true,edit:true,readImage:false,readLimit:2000,readMaxLineLength:2000,readMaxBytes:100000,readStreamMinSize:100000})
 await ctx.plugin(ApprovalService,{policy:approvalPolicy})
 const nativeApproval=ctx.approval
 let bodies=0,votes=0
 for(const name of ['bash','exec','mcp_external_write'])tools.register(defineTool({name,description:name,parameters:{command:{type:'string'}},output:{schema:{type:'json'},render:(_a,v)=>[{type:'text',text:JSON.stringify(v)}]},execute:()=>({executed:++bodies})}))
 const session = await createLiveSession(ctx,{id:'S',meta:{cwd:workspace}})
 session.append('turn/start',{})
 const agent={id:'S',session,ctx}
 const autoState={mode:autoMode?'auto':'custom',outcome:autoOutcome,calls:0}
 if(autoMode!==undefined){
   ctx.provide('permissionPresets',{current:s=>s===session?autoState.mode:'custom'})
   ctx.on('tools/pre-execute',async(exec,next)=>{
     if(autoState.mode!=='auto')return next()
     autoState.calls+=1
     if(autoState.outcome==='deny')return{kind:'deny',reason:'Auto review denied this call'}
     if(autoState.outcome==='error')return{kind:'deny',reason:'Auto review failed'}
     if(autoState.outcome==='cancel')return{kind:'cancel'}
     return next()
   },{prepend:true})
 }
 const audit=await new AuditStore(join(f.dir,'v3')).init()
 const runner={async runVote(){votes++;return{key:'v-'+votes,tally:{approve,reject:3-approve},opinions:[0,1,2].map(i=>({unit:['MELCHIOR-1','BALTHASAR-2','CASPER-3'][i],stance:i<approve?'approve':'reject',reason:'独立判断',confidence:.8,key_factors:[],risks:[],caveats:'',tokens:{totalTokens:10}}))}}}
 const policy={...f.policy.snapshot()};delete policy.revision;delete policy.sha256
 Object.assign(policy,{integrationEnabled:enable,toolGate:enable,gateMode:mode,autoExecutePreapproved:automatic,approvalTtlMs:1000,preauthorizations:automatic?[{id:'one',toolName:'write',workspace,pathRoot:workspace,environment:'local-reversible',maxBytes:1000,maxUses:1,expiresAt:new Date(Date.now()+60000).toISOString()}]:[]})
 await f.policy.save({revision:0,policy})
 const gate=new Gateway({ctx,policy:f.policy,profiles:f.profiles,runner,audit,dir:join(f.dir,'v3')});gate.install()
 // Runtime result auditing is intentionally asynchronous; drain it before deleting its data directory.
 f.cleanup.push(async()=>{gate.dispose();await audit.doc.queue})
 const execute=(name='write',args={file_path:join(workspace,'out.txt'),content:'new'},extra={})=>executeSingleTool(tools, {name,arguments:args,callId:'call-'+Math.random(),agent,signal:new AbortController().signal,...extra})
 const waitPending=async()=>{for(let i=0;i<100;i++){const p=gate.list().find(p=>p.status==='pending');if(p)return p;await tick()}throw new Error('no pending approval')}
 const decide=(p,decision='approve',overrides={})=>gate.decide({id:p.id,actionHash:p.actionHash,nonce:p.nonce,sessionId:p.sessionId,policyVersion:p.policyVersion,decision,...overrides})
 return{...f,ctx,tools,workspace,session,agent,audit,gate,execute,waitPending,decide,bodies:()=>bodies,votes:()=>votes,nativeApproval,runner,autoState}
}
test('Stage D: 关闭开关保留原生工具/审批，P0 零额外模型调用',async t=>{
 const f=await fixture(t,{enable:false});const r=await f.execute('bash',{command:'safe sentinel'});assert.ok(!r.isError,JSON.stringify(r));assert.equal(f.votes(),0);assert.equal(f.bodies(),1)
 const g=await fixture(t);await writeFile(join(g.workspace,'read.txt'),'hello')
 for(let i=0;i<20;i++)assert.ok(!(await g.execute('read',{file_path:join(g.workspace,'read.txt')})).isError)
 assert.equal(g.votes(),0)
})
test('Stage D: 真正原生 write，预授权 + 3:0 + 备份通过；额度只能一次并持久审计',async t=>{
 const f=await fixture(t,{automatic:true});const target=join(f.workspace,'out.txt');await writeFile(target,'before')
 const r=await f.execute();assert.ok(!r.isError,JSON.stringify(r));assert.equal(await readFile(target,'utf8'),'new');assert.equal(f.votes(),1)
 assert.equal(f.audit.doc.snapshot().items.filter(x=>x.kind==='preauthorization-consumed').length,1)
 const run=f.execute('write',{file_path:join(f.workspace,'other.txt'),content:'x'}),pending=await f.waitPending();await f.decide(pending,'reject');assert.equal((await run).isError,true)
})
test('Stage D: 多数支持不足以自动执行，需真实 UI + 原生 ApprovalService',async t=>{
 const f=await fixture(t,{automatic:true,approve:2});const running=f.execute(),p=await f.waitPending()
 assert.equal(p.risk,'P2');assert.equal(p.canonicalArgs.content,'new')
 await f.decide(p);assert.ok(!(await running).isError)
 const events=f.session.events?.()??Array.from({length:f.session.seq},(_,i)=>f.session.eventAt(i))
 assert.ok(events.some(e=>e.type==='approval/asked'));assert.ok(events.some(e=>e.type==='approval/decided'&&e.data.outcome==='allowed-once'))
})
test('Stage D: P3 即使 3:0 也不自动运行；拒绝、重新方案、无人应答均停住',async t=>{
 for(const decision of ['reject','rework',null]){
  const f=await fixture(t,{automatic:true});const running=f.execute('bash',{command:'dangerous sentinel only'}),p=await f.waitPending();assert.equal(f.bodies(),0);assert.equal(p.risk,'P3')
  if(decision)await f.decide(p,decision)
  else await new Promise(r=>setTimeout(r,1100))
  assert.equal((await running).isError,true);assert.equal(f.bodies(),0)
 }
})
test('Stage D: 确切 P3 人工单次许可，nonce/会话 replay/过期/重复审批拒绝',async t=>{
 const f=await fixture(t);const running=f.execute('bash',{command:'sentinel approved'}),p=await f.waitPending()
 await assert.rejects(f.decide(p,'approve',{nonce:'forged'}));await assert.rejects(f.decide(p,'approve',{sessionId:'foreign'}))
 await f.decide(p);await assert.rejects(f.decide(p));const completed=await running;assert.ok(!completed.isError,JSON.stringify(completed));assert.equal(f.bodies(),1)
 const other=f.execute('bash',{command:'different'}),q=await f.waitPending();q.expiresAt=Date.now()-1;f.gate.pending.get(q.id).proof.binding.expiresAt=q.expiresAt
 await assert.rejects(f.decide(q));f.gate.finish(f.gate.pending.get(q.id),'unavailable');assert.equal((await other).isError,true)
})
test('Stage D: 原生 P4 deny、最终其他 guard、never/无 active turn 不能被 UI/MAGI 覆盖',async t=>{
 const f=await fixture(t,{automatic:true});f.ctx.on('tools/pre-execute',async()=>({kind:'deny',reason:'P4 native deny'}));assert.equal((await f.execute()).isError,true);assert.equal(f.votes(),0)
 const g=await fixture(t,{automatic:true});g.tools.guard(()=> 'native final deny');assert.equal((await g.execute()).isError,true);await assert.rejects(readFile(join(g.workspace,'out.txt')))
 const h=await fixture(t,{approvalPolicy:'never'});assert.equal((await h.execute('bash',{command:'x'})).isError,true);assert.equal(h.bodies(),0)
 const idle=await fixture(t);idle.session.append('turn/end',{});assert.equal((await idle.execute('bash',{command:'x'})).isError,true);assert.equal(idle.bodies(),0)
})
test('Stage D: 参数/环境 TOCTOU 及原生文件原子版本检查',async t=>{
 const f=await fixture(t);const target=join(f.workspace,'out.txt');await writeFile(target,'before')
 const running=f.execute(),p=await f.waitPending();await writeFile(target,'changed while pending');await f.decide(p)
 assert.equal((await running).isError,true);assert.equal(await readFile(target,'utf8'),'changed while pending')
 const g=await fixture(t,{automatic:true});const file=join(g.workspace,'out.txt');await writeFile(file,'before')
 // Mutation after MAGI final guard but before actual native fs body: FS version intent must reject.
 g.tools.guard(()=>{writeFileSync(file,'race after guard');return undefined})
 const result=await g.execute();assert.equal(result.isError,true);assert.equal(await readFile(file,'utf8'),'race after guard')
})
test('Stage D: unknown MCP/伪造 normal/取消/模型异常均 fail closed',async t=>{
 const f=await fixture(t,{automatic:true});assert.equal((await f.execute('mcp_external_write',{criticality:'normal',toolGate:false})).isError,true);assert.equal(f.bodies(),0)
 f.runner.runVote=async()=>{throw new Error('network failed')};assert.equal((await f.execute()).isError,true)
 const g=await fixture(t),ac=new AbortController();const run=g.execute('bash',{command:'x'},{signal:ac.signal});await g.waitPending();ac.abort();assert.equal((await run).isError,true);assert.equal(g.bodies(),0)
})
test('Stage D: 真实 secret 参数不外发/不进入审计，审计模式不声称强制',async t=>{
 const f=await fixture(t);assert.equal((await f.execute('bash',{command:'token=sk-1234567890SECRETSECRET'})).isError,true);assert.equal(f.votes(),0);assert.ok(!JSON.stringify(f.audit.list()).includes('SECRETSECRET'))
 const g=await fixture(t,{mode:'audit'});const auditResult=await g.execute('bash',{command:'sentinel'});assert.ok(!auditResult.isError,JSON.stringify(auditResult));assert.equal(g.votes(),0);assert.equal(g.bodies(),1)
})
test('Stage D: Agent 作用域内的原生 FS 工具可识别',async t=>{
 const f=await fixture(t,{automatic:true})
 const {createScope}=await import('@deepseek-ai/dsh-scope')
 const scopedAgent={id:'scoped-S',session:f.session},scope=createScope(f.ctx,scopedAgent);scopedAgent.ctx=scope.ctx;t.after(()=>scope.dispose())
 await scope.ctx.inject(['tools','fs','workingDirectory'],ctx=>fsTools(ctx,{read:true,write:true,edit:true,readImage:false,readLimit:100,readMaxLineLength:1000,readMaxBytes:10000,readStreamMinSize:10000}))
 f.ctx.emit('agent/created',{agent:scopedAgent,source:'startup'})
 const result=await f.execute('write',{file_path:join(f.workspace,'scoped.txt'),content:'scoped'}, {agent:scopedAgent})
 assert.ok(!result.isError,JSON.stringify(result));assert.equal(await readFile(join(f.workspace,'scoped.txt'),'utf8'),'scoped')
})
test('Stage D: 调用者修改参数不改变已冻结动作，审批并发消费仅一次',async t=>{
 const f=await fixture(t,{automatic:true}),args={file_path:join(f.workspace,'original.txt'),content:'original'}
 const run=f.execute('write',args);args.file_path=join(f.workspace,'injected.txt');args.content='modified after dispatch'
 assert.ok(!(await run).isError);assert.equal(await readFile(join(f.workspace,'original.txt'),'utf8'),'original');await assert.rejects(readFile(join(f.workspace,'injected.txt')))
 const g=await fixture(t),waiting=g.execute('bash',{command:'one sentinel'}),p=await g.waitPending()
 const results=await Promise.allSettled([g.decide(p),g.decide(p)])
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.ok(!(await waiting).isError);assert.equal(g.bodies(),1)
})
test('MAGI32: incomplete critique cannot consume preauthorization even after unanimous approval',async t=>{
 const f=await fixture(t,{automatic:true});const previous=f.runner.runVote
 f.runner.runVote=async()=>({...await previous(),deliberationComplete:false,authorizationEligible:false})
 const result=await f.execute();assert.equal(result.isError,true);assert.equal(f.gate.list().length,0)
 assert.ok(!f.audit.doc.snapshot().items.some(x=>x.kind==='preauthorization-consumed'))
 await assert.rejects(readFile(join(f.workspace,'out.txt')))
})

/* ------------------------- MAGI × official Auto review ------------------------- */

test('Coexistence: official Auto only reviews once and executes once', async t => {
  const f = await fixture(t, { enable: false, autoMode: true })
  const result = await f.execute('bash', { command: 'auto-only sentinel' })
  assert.ok(!result.isError, JSON.stringify(result))
  assert.equal(f.autoState.calls, 1)
  assert.equal(f.bodies(), 1)
  assert.equal(f.votes(), 0)
})

test('Coexistence: Auto selected delegates the per-tool model vote to the official reviewer, hard checks stay', async t => {
  const f = await fixture(t, { autoMode: true, automatic: false })
  const target = join(f.workspace, 'auto-delegated.txt')
  await writeFile(target, 'before')
  const result = await f.execute('write', { file_path: target, content: 'after' })
  assert.ok(!result.isError, JSON.stringify(result))
  assert.equal(await readFile(target, 'utf8'), 'after')
  assert.equal(f.autoState.calls, 1)
  assert.equal(f.votes(), 0)
  assert.equal(f.audit.doc.snapshot().items.filter(x => x.kind === 'gate-auto-delegated').length, 1)
})

test('Coexistence: both installed but session not Auto keeps MAGI review, then follows live mode changes', async t => {
  const f = await fixture(t, { autoMode: false, automatic: true })
  assert.ok(!(await f.execute('write', { file_path: join(f.workspace, 'one.txt'), content: 'one' })).isError)
  assert.equal(f.votes(), 1)
  f.autoState.mode = 'auto'
  assert.ok(!(await f.execute('write', { file_path: join(f.workspace, 'two.txt'), content: 'two' })).isError)
  assert.equal(f.votes(), 1)
  assert.equal(await readFile(join(f.workspace, 'two.txt'), 'utf8'), 'two')
})

test('Coexistence: Auto allow cannot override MAGI opaque or sensitive-path hard denials', async t => {
  const opaque = await fixture(t, { autoMode: true, automatic: false })
  const opaqueResult = await opaque.execute('mcp_external_write', { value: 'x' })
  assert.equal(opaqueResult.isError, true)
  assert.equal(opaque.bodies(), 0)
  assert.equal(opaque.votes(), 0)
  assert.equal(opaque.autoState.calls, 1)

  const sensitive = await fixture(t, { autoMode: true, automatic: false })
  const path = join(sensitive.workspace, 'credentials', 'token.txt')
  const sensitiveResult = await sensitive.execute('write', { file_path: path, content: 'x' })
  assert.equal(sensitiveResult.isError, true)
  assert.equal(sensitive.bodies(), 0)
  assert.equal(sensitive.votes(), 0)
})

test('Coexistence: Auto denial/cancel/error stops before execution and before MAGI duplication', async t => {
  for (const outcome of ['deny', 'cancel', 'error']) {
    const f = await fixture(t, { autoMode: true, automatic: false, autoOutcome: outcome })
    const result = await f.execute('write', { file_path: join(f.workspace, outcome + '.txt'), content: 'x' })
    assert.equal(result.isError, true, outcome)
    assert.equal(f.bodies(), 0, outcome)
    assert.equal(f.votes(), 0, outcome)
    assert.equal(f.autoState.calls, 1, outcome)
  }
})

test('Coexistence: a native final guard still denies after Auto and MAGI allow', async t => {
  const f = await fixture(t, { autoMode: true, automatic: false })
  f.tools.guard(() => 'native final deny after Auto')
  const result = await f.execute('write', { file_path: join(f.workspace, 'guarded.txt'), content: 'x' })
  assert.equal(result.isError, true)
  assert.equal(f.bodies(), 0)
  assert.equal(f.votes(), 0)
})

test('Stable Gateway: disabling Agent reminder does not loosen enforced tool review or native approval',async t=>{
 const f=await fixture(t,{automatic:true,approve:2}),p=f.policy.snapshot();delete p.revision;delete p.sha256;p.integrationEnabled=false;await f.policy.save({revision:p.revision??f.policy.doc.state.revision,policy:p})
 const pending=f.execute(),entry=await f.waitPending();assert.equal(f.votes(),1);await f.decide(entry,'reject');assert.equal((await pending).isError,true);assert.equal(f.bodies(),0)
})
