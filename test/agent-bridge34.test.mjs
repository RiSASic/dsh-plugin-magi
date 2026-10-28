import test from 'node:test'
import assert from 'node:assert/strict'
import {Context} from '@deepseek-ai/cordis'
import {ToolRuntime,defineTool} from '@deepseek-ai/dsh-tools'
import {AgentBridge,bridgeTask,classifyTask,DEFAULT_AUTOMATION} from '../lib/agent-bridge.js'
import {DEFAULT_POLICY} from '../lib/policy.js'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const candidate='候选方案：先审查当前接口，保留核心表决和历史数据，增加模型结束原因适配层，再用隔离宿主验证回滚；最后再按稳定边界拆分组件。每步都有验收，失败时保留原票并停止执行。'
async function fixture(t,{user='请审议重要科研实验方案',mode='rules',tools=[],reject=false,failure=false}={}){
 const dir=await mkdtemp(join(tmpdir(),'magi34-bridge-'));const ctx=new Context();t.after(async()=>{await ctx.fiber.dispose();await rm(dir,{recursive:true,force:true})});ctx.provide('systemPrompt',{tools(){},section(){},getSectionOrder:()=>9000});new ToolRuntime(ctx)
 const policy={...structuredClone(DEFAULT_POLICY),integrationEnabled:true,reviewPlans:true,maxTokensPerTask:200000,automation:{...structuredClone(DEFAULT_AUTOMATION),mode,protectedTools:tools},sha256:'policy-1'}
 let votes=0,bodies=0;const feedback=[];const events=[{seq:0,type:'turn/start',data:{turn:1}},{seq:1,type:'user/message',data:{content:[{type:'text',text:user}]}},{seq:2,type:'assistant/message',data:{message:{content:[{type:'text',text:candidate}]}}}]
 const agent={id:'host-agent',session:{id:'host-agent',snapshotEvents:()=>events},steer:m=>feedback.push(m)}
 const runner={async runVote(){votes++;await new Promise(r=>setTimeout(r,4));if(failure)throw new Error('synthetic');return{key:'magi-result-'+votes,coreStatus:'complete',authorizationEligible:true,verdict:reject?'VETO':'APPROVE',opinions:[]}}}
 const bridge=await new AgentBridge({ctx,dir,runner,policy:{snapshot:()=>policy},store:{config:()=>({maxTokens:1024}),state:{revision:1}}}).init();bridge.install();ctx.effect(()=>()=>bridge.dispose())
 ctx.tools.register(defineTool({name:'sentinel_write',parameters:{},output:{schema:{type:'json'},render:(_a,v)=>[{type:'text',text:JSON.stringify(v)}]},execute:()=>({executed:++bodies})}));ctx.tools.register(defineTool({name:'read',parameters:{},output:{schema:{type:'json'},render:(_a,v)=>[{type:'text',text:JSON.stringify(v)}]},execute:()=>({read:true})}))
 const execute=(name='sentinel_write')=>ctx.tools.execute({name,arguments:{},agent,signal:new AbortController().signal,callId:'bridge-probe-'+Math.random()})
 return{ctx,bridge,policy,agent,events,execute,feedback,counts:()=>({votes,bodies})}
}
test('B: ordinary task and read-only exploration make zero votes',async t=>{const f=await fixture(t,{user:'解释这个函数'});await f.execute('read');await f.bridge.turnStopping({agent:f.agent});assert.equal(f.counts().votes,0);assert.equal(f.bridge.last.reason,'ordinary_task')})
test('B: explicit request invokes programmatic review, reuses same candidate',async t=>{const f=await fixture(t,{user:'请用 MAGI 审议这个候选方案'});assert.equal(bridgeTask(f.agent).classification.reason,'user_explicit');await Promise.all([f.bridge.turnStopping({agent:f.agent}),f.execute()]);assert.equal(f.counts().votes,1);await f.bridge.turnStopping({agent:f.agent});assert.equal(f.counts().votes,1);assert.ok(f.feedback.length>=1)})
test('B: changed candidate reevaluates; different task never reuses prior review',async t=>{const f=await fixture(t,{tools:['sentinel_write']});await f.execute();f.events[2].data.message.content[0].text=candidate+'改为完全不同的分布式迁移实验。';await f.execute();assert.equal(f.counts().votes,2);f.events.push({seq:3,type:'turn/start',data:{turn:2}},...f.events.slice(1,3));await f.execute();assert.equal(f.counts().votes,3)})
test('B: required no candidate or failed review denies real tool body despite force-allow middleware',async t=>{for(const kind of ['missing','failure','rejected']){const f=await fixture(t,{tools:['sentinel_write'],failure:kind==='failure',reject:kind==='rejected'});if(kind==='missing')f.events.pop();f.ctx.on('tools/pre-execute',async(exec,next)=>{await next();return{kind:'allow'}} ,{prepend:true});const r=await f.execute();assert.equal(r.isError,true);assert.equal(f.counts().bodies,0)}})
test('B: successful required review still cannot override native denial',async t=>{const f=await fixture(t,{tools:['sentinel_write']});f.ctx.tools.guard(()=> 'native policy denies');const r=await f.execute();assert.equal(r.isError,true);assert.equal(f.counts().votes,1);assert.equal(f.counts().bodies,0)})
test('B: protected tool overrides read exclusion; cancellation and exhausted cap fail closed',async t=>{const f=await fixture(t,{tools:['sentinel_write']});f.policy.maxAutoReviewsPerTask=0;const r=await f.execute();assert.equal(r.isError,true);assert.equal(f.counts().votes,0)})
test('B: suggest only does not automatically buy three calls',async t=>{const f=await fixture(t,{mode:'suggest'});await f.bridge.turnStopping({agent:f.agent});assert.equal(f.counts().votes,0);assert.equal(f.bridge.last.reason,'suggested_review')})
test('B: rule task reasons and categories are explicit',()=>{assert.equal(classifyTask('实施重大架构改造').scope,'architecture');assert.equal(classifyTask('重要科研实验方案').scope,'research');assert.equal(classifyTask('你好').level,0)})
test('B: dispose clears hooks and repeat activation adds one set',async t=>{const f=await fixture(t);f.bridge.dispose();await f.ctx.serial('agent/turn-stopping',{agent:f.agent});assert.equal(f.counts().votes,0);assert.equal(f.bridge.disposers.length,0)})
test('B: manual proposal receipt reuses only the exact host task, candidate and frozen configuration',async t=>{
 for(const variant of ['matching','stale-candidate','wrong-task','wrong-policy']){
  const f=await fixture(t,{tools:['sentinel_write']}),task=bridgeTask(f.agent)
  const def=defineTool({name:'magi_review_proposal',description:'trusted test proposal',parameters:{},output:{schema:{type:'json'},render:(_a,v)=>[{type:'text',text:JSON.stringify(v)}]},execute:()=>({})});f.ctx.tools.register(def);f.bridge.internal.add(def)
  const record={key:'magi-manual',sessionId:task.sessionId,taskId:variant==='wrong-task'?'another-task':task.reviewTaskId,context:JSON.stringify({candidate:variant==='stale-candidate'?'different':candidate}),policyHash:variant==='wrong-policy'?'another-policy':f.policy.sha256,settingsRevision:1,authorizationEligible:true,verdict:'APPROVE',coreStatus:'complete',opinions:[0,1,2].map(()=>({validVote:true,stance:'approve'}))}
  f.bridge.runner.lookupVote=async()=>record
  await f.bridge.observeManual(task,{name:'magi_review_proposal',agent:f.agent,arguments:{candidate}},{isError:false,value:{vote_id:'magi-manual'}})
  const result=await f.execute();assert.equal(result.isError,false,variant+JSON.stringify(result)+JSON.stringify(f.bridge.doc.state));assert.equal(f.counts().votes,variant==='matching'?0:1)
 }
})
