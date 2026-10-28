import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, mkdir, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { LlmRuntime, LlmAdapter } from '@deepseek-ai/dsh-llm'
import { createVoteRunner } from '../lib/vote.js'
import { normalizeConfig } from '../lib/config.js'
import { Ledger } from '../lib/ledger.js'
import { createBus } from '../lib/bus.js'
import { EvidenceBroker } from '../lib/evidence-broker.js'
import { DeliberationEngine } from '../lib/deliberation.js'
import { UsageBudget } from '../lib/usage-budget.js'
import { DEFAULT32 } from '../lib/settings32.js'
import { TaskBudget } from '../lib/model-json.js'
import { tallyOpinions } from '../lib/tally.js'
import { Gateway } from '../lib/gateway.js'
import { createApi, API_PATHS } from '../lib/api.js'
import { createServer } from 'node:http'
const units = ['MELCHIOR-1','BALTHASAR-2','CASPER-3']
const opinion = (stance='approve') => ({stance,confidence:.8,reason:'合成适配器公开意见',key_factors:[],risks:[],caveats:''})
async function fixture(t,{protocol='independent',fault,criticality='normal'}={}) {
  const dir=await mkdtemp(join(tmpdir(),'magi-core-fi-')),ctx=new Context(),calls=[],bus=createBus({retainVotes:true}),config=normalizeConfig({llmMode:'live',maxTokens:8000,timeoutMs:1000,unitRoutes:Object.fromEntries(['melchior','balthasar','casper'].map((u,i)=>[u,{mode:'fixed',provider:'fixture-'+i,model:'model-'+i,maxTokens:8000}]))}).config
  t.after(async()=>{await ctx.fiber.dispose();await rm(dir,{recursive:true,force:true})})
  const control={fault}
  class Adapter extends LlmAdapter {
    async listModels(provider){return [{id:'model-'+provider.at(-1)}]}
    async *stream(options) {
      calls.push({provider:options.provider,maxTokens:options.maxTokens,purpose:options.purpose})
      if(options.provider==='fixture-2'&&control.fault==='disconnect')throw new Error('synthetic disconnect')
      if(options.provider==='fixture-2'&&control.fault==='truncate'){yield{type:'usage',usage:{totalTokens:19}};yield{type:'finish',reason:{kind:'max-tokens'}};return}
      if(options.provider==='fixture-2'&&control.fault==='timeout'){await new Promise(r=>options.signal.addEventListener('abort',r,{once:true}));throw new Error('aborted')}
      const value={...opinion(),claims:[{claimId:options.provider+'-c',issueKey:'boundary',kind:'reasoning',statement:'公开且未外部核验的论点',position:'yes',sourceIds:[]}]}
      yield {type:'text-delta',text:JSON.stringify(value)};yield{type:'usage',usage:{inputTokens:4,outputTokens:6,totalTokens:10}};yield{type:'finish',reason:{kind:'stop'}}
    }
  }
  const llm=new LlmRuntime(ctx);llm.registerAdapter(['fixture-0','fixture-1','fixture-2'],new Adapter())
  const ledger=new Ledger({dir:join(dir,'ledger')}),usage=await new UsageBudget({dir:join(dir,'usage')}).init(),evidenceBroker=await new EvidenceBroker({dir:join(dir,'evidence'),settings:()=>({enabled:true})}).init(),deliberation=await new DeliberationEngine({dir:join(dir,'traces'),ctx,bus,usage}).init()
  const settings=structuredClone(DEFAULT32);settings.deliberation.enabled=protocol!=='independent';settings.deliberation.defaultProtocol=protocol;settings.deliberation.maxTokens=2000000
  const deps={ctx,config,ledger,bus,usage,evidenceBroker,deliberation,preferences32:{snapshot:()=>({revision:0,settings:structuredClone(settings)})}}
  const runner=createVoteRunner(deps),input={voteId:'magi-fi-'+Math.random().toString(36).slice(2),question:'整理公开笔记是否可行？',protocol,criticality}
  return {dir,ctx,calls,bus,ledger,usage,evidenceBroker,deliberation,settings,deps,runner,input,control,run:()=>runner.runVote(input)}
}
const expectCore = r => {assert.equal(r.coreStatus,'complete');assert.deepEqual(r.tally,{approve:3,reject:0});assert.equal(r.opinions.length,3);assert.equal(r.executionAuthorized,false)}
for(const failure of ['broker','trace','usage-reserve','usage-settle','ledger','counter','checkpoint','synthesis-config','synthesis-run','policy'])test('FI actual LlmRuntime: '+failure+' cannot erase core',async t=>{
  const f=await fixture(t,{protocol:failure==='broker'?'full_critique':'independent'})
  const boom=()=>{throw new Error('injected '+failure)}
  if(failure==='broker'){f.evidenceBroker.createEvidencePacket=boom;f.deliberation.run=boom}
  if(failure==='trace')f.deliberation.recordIndependent=boom
  if(failure==='usage-reserve')f.usage.reserve=boom
  if(failure==='usage-settle')f.usage.settle=boom
  if(failure==='ledger')f.ledger.append=boom
  if(failure==='counter')f.ledger.nextSeq=boom
  if(failure==='checkpoint')f.ledger.checkpointVote=boom
  if(failure==='policy')f.deps.policy={snapshot:boom}
  if(failure.startsWith('synthesis'))f.deps.synthesizer={freezeSettings:failure==='synthesis-config'?boom:()=>({config:{enabled:true,mode:'automatic'}}),automatic:boom}
  const r=await createVoteRunner(f.deps).runVote(f.input);expectCore(r);assert.equal(f.calls.length,3)
  if(['usage-reserve','usage-settle','policy','broker','ledger'].includes(failure))assert.equal(r.authorizationEligible,false)
  if(failure==='ledger'){assert.equal(r.persistenceStatus,'unsaved');assert.equal(f.bus.recent().at(-1).result,r)}
  if(failure==='synthesis-run'){await new Promise(r=>setImmediate(r));assert.equal(r.enhancements.synthesis.status,'degraded')}
})
for(const fault of ['disconnect','truncate','timeout'])test('FI partial '+fault+': only failed unit retries; one history record',async t=>{
  const f=await fixture(t,{fault,criticality:'critical'}),r=await f.run()
  assert.equal(r.coreStatus,'partial');assert.deepEqual(r.tally,{approve:2,reject:0,failed:1});assert.equal(r.verdict,'INCOMPLETE');assert.equal(r.authorizationEligible,false)
  assert.equal(r.opinions[2].stance,null);const old=r.opinions.slice(0,2),before=f.calls.length
  f.control.fault=null
  const recovered=await f.runner.retryUnit(f.input.voteId,units[2]);expectCore(recovered)
  assert.deepEqual(recovered.opinions.slice(0,2),old);assert.equal(f.calls.length,before+1);assert.equal(recovered.opinions[2].attempts.length,r.opinions[2].attempts.length+1);assert.equal(recovered.opinions[2].recoveryHistory.length,1);if(fault==='truncate')assert.equal(recovered.opinions[2].tokens.totalTokens,48);assert.equal((await f.ledger.read()).length,1)
  assert.equal((await f.ledger.get(f.input.voteId)).revision,1)
  assert.ok(f.calls.every(c=>c.maxTokens===8000))
  await assert.rejects(f.runner.retryUnit(f.input.voteId,units[2]),/只能重试/)
})
test('FI retry exhaustion: failed recovery cannot loop or reset voteId',async t=>{
  const f=await fixture(t,{fault:'truncate'});await f.run();const r=await f.runner.retryUnit(f.input.voteId,units[2]);assert.equal(r.coreStatus,'partial');const n=f.calls.length
  await assert.rejects(f.runner.retryUnit(f.input.voteId,units[2]),e=>e.code==='RETRY_EXHAUSTED');assert.equal(f.calls.length,n)
})
test('FI actual filesystem: all optional off + ledger/counter/recovery storage unavailable',async t=>{
  const f=await fixture(t);await writeFile(join(f.dir,'not-a-directory'),'blocked');f.ledger=new Ledger({dir:join(f.dir,'not-a-directory','ledger')})
  const runner=createVoteRunner({ctx:f.ctx,config:f.deps.config,ledger:f.ledger,bus:f.bus}),r=await runner.runVote({question:f.input.question})
  expectCore(r);assert.equal(r.persistenceStatus,'unsaved');assert.equal(r.authorizationEligible,false);assert.deepEqual((await runner.lookupVote(r.key)).tally,r.tally)
  const again=await runner.runVote({question:f.input.question,voteId:r.key});expectCore(again);assert.equal(f.calls.length,3)
})
test('FI explicit unreadable evidence never silently switches to argument mode',async t=>{
  const f=await fixture(t);await assert.rejects(f.runner.runVote({...f.input,evidencePacketId:'ev-00000000-0000-0000-0000-000000000000'}));assert.equal(f.calls.length,0)
})
for(const strict of [false,true])test('FI pricing exception strict='+strict,async()=>{
  const b=new TaskBudget({maxCalls:3,maxCallsPerRound:3,maxTokens:20000,maxCost:strict?1:null,timeoutMs:10000},{pricing:{reserve(){throw new Error('cost-meter missing')},actual(){throw new Error('missing price')}}})
  if(strict)assert.throws(()=>b.reserve({},'initial',{},1000),/可信价格/)
  else {const reservation=b.reserve({},'initial',{},1000);assert.equal(b.observe({tokens:{totalTokens:7}},reservation,{}),null);assert.equal(b.snapshot().cost,null)}
})
test('FI user strict money/token budget blocks before model calls, no silent removal',async t=>{
  const f=await fixture(t);await assert.rejects(f.runner.runVote({...f.input,deliberationBudget:{maxCost:1}}));assert.equal(f.calls.length,0)
  await assert.rejects(f.runner.runVote({...f.input,voteId:'magi-token-low',deliberationBudget:{maxTokens:64}}));assert.equal(f.calls.length,0)
})
for(const protocol of ['selective_critique','full_critique'])test('FI '+protocol+' thrown enhancement preserves all initial votes and denies execution',async t=>{
  const f=await fixture(t,{protocol});f.deliberation.run=()=>{throw new Error('critique module failed')}
  const r=await f.run();expectCore(r);assert.equal(r.deliberationComplete,false);assert.equal(r.enhancements.critique.status,'degraded');assert.equal(r.authorizationEligible,false);assert.equal(f.calls.length,3)
})
test('FI real trace filesystem failure keeps trace and full first round',async t=>{
  const f=await fixture(t,{protocol:'full_critique'});f.deliberation.doc.path=join(f.dir,'missing','trace.json');const r=await f.run();expectCore(r);assert.equal(r.deliberationTrace.initialVotes.length,3);assert.equal(r.deliberationTrace.persistenceStatus,'unsaved')
})
test('FI concurrent task and cancellation isolation',async t=>{
  const f=await fixture(t),cancel=new AbortController();cancel.abort()
  const [a,b]=await Promise.allSettled([f.runner.runVote({...f.input,voteId:'magi-cancel'},{signal:cancel.signal}),f.run()])
  assert.equal(a.status,'rejected');assert.equal(a.reason.result.coreStatus,'failed');expectCore(b.value);assert.equal(f.calls.length,3)
})
test('FI HTTP response loss + SSE disconnect recover same ID with no extra model calls',async t=>{
  const f=await fixture(t),api=createApi(f),server=createServer((req,res)=>{const key=Object.keys(API_PATHS).find(k=>API_PATHS[k]===new URL(req.url,'http://local').pathname);api[key](req,res)})
  await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>{server.closeAllConnections();server.close()})
  const base='http://127.0.0.1:'+server.address().port,stream=await fetch(base+API_PATHS.events+'?id='+f.input.voteId),reader=stream.body.getReader();await reader.cancel()
  const response=await fetch(base+API_PATHS.vote,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(f.input)});await response.body.cancel()
  let r;for(let i=0;i<100;i++){const response=await fetch(base+API_PATHS.result+'?id='+f.input.voteId);if(response.ok){r=await response.json();break}await new Promise(r=>setTimeout(r,10))}
  expectCore(r);assert.equal(r.key,f.input.voteId);await f.runner.runVote(f.input);assert.equal(f.calls.length,3)
})
test('FI legacy JSONL and completed recovery file remain readable without new fields',async t=>{
  const f=await fixture(t);await f.ledger.init();const legacy={key:'magi-old-1',question:'legacy',opinions:units.map(unit=>({unit,...opinion()})),tally:{approve:3,reject:0},verdict:'APPROVE'}
  await writeFile(f.ledger.ledgerPath,JSON.stringify(legacy)+'\n');assert.equal((await f.runner.lookupVote(legacy.key)).coreStatus,'complete')
  const recovered={...legacy,key:'magi-old-recovery'};await f.ledger.checkpointVote(recovered,'completed');assert.equal((await f.runner.lookupVote(recovered.key)).persistenceStatus,'unsaved');assert.equal(f.calls.length,0)
})
test('FI normal/critical shared tally refuses incomplete, null, duplicate and two-vote unanimity',()=>{
  const full=units.map((unit,i)=>({unit,...opinion(i===2?'reject':'approve')}))
  assert.equal(tallyOpinions(full).verdict,'APPROVE');assert.equal(tallyOpinions(full,{criticality:'critical'}).verdict,'VETO')
  for(const votes of [full.slice(0,2),[full[0],full[0],full[1]],[...full.slice(0,2),{unit:units[2],stance:null,error:'offline'}]])assert.equal(tallyOpinions(votes,{criticality:'critical'}).verdict,'INCOMPLETE')
})
test('FI policy snapshot failure denies pre-execute and guard',async()=>{
  const gate=new Gateway({ctx:{tools:{get(){}}},policy:{snapshot(){throw new Error('policy unavailable')}},audit:{doc:{snapshot:()=>({items:[]})}}})
  assert.equal((await gate.pre({name:'write'},()=>{throw new Error('must not advance')})).kind,'deny');assert.match(gate.guard({name:'write'}),/策略不可用/)
})
test('FI persistence pending never reports saved or eligible before append completes',async t=>{
  const f=await fixture(t);let release,entered;const gate=new Promise(r=>release=r),started=new Promise(r=>entered=r),append=f.ledger.append.bind(f.ledger)
  f.ledger.append=async result=>{entered();await gate;return append(result)}
  const pending=f.run();await started;const running=await f.runner.lookupVote(f.input.voteId);assert.equal(running.persistenceStatus,'unsaved');assert.equal(running.authorizationEligible,false);release();expectCore(await pending)
})
test('FI failed retry append + host restart restores newer completed checkpoint without recalling models',async t=>{
  const f=await fixture(t,{fault:'disconnect'});await f.run();const append=f.ledger.append.bind(f.ledger);f.ledger.append=async()=>{throw new Error('disk offline')};f.control.fault=null
  const retry=await f.runner.retryUnit(f.input.voteId,units[2]);expectCore(retry);assert.equal(retry.persistenceStatus,'unsaved')
  f.ledger.append=append;const restarted=createVoteRunner(f.deps),restored=await restarted.lookupVote(f.input.voteId);expectCore(restored);assert.equal(restored.persistenceStatus,'unsaved')
  const saved=await restarted.runVote(f.input);expectCore(saved);assert.equal(saved.persistenceStatus,'saved');assert.equal(f.calls.length,4);assert.equal((await f.ledger.read()).length,1)
})
test('FI unresponsive critique module times out with intact first-round votes',async t=>{
  const f=await fixture(t,{protocol:'full_critique'});f.settings.deliberation.timeoutMs=40;f.deliberation.run=()=>new Promise(()=>{})
  const r=await f.run();expectCore(r);assert.equal(r.enhancements.critique.code,'CAPABILITY_TIMEOUT');assert.equal(r.authorizationEligible,false)
})
test('FI cancel during unresponsive critique returns intact opinions and no execution eligibility',async t=>{
  const f=await fixture(t,{protocol:'full_critique'}),controller=new AbortController();let entered
  const started=new Promise(r=>entered=r);f.deliberation.run=()=>{entered();return new Promise(()=>{})}
  const pending=f.runner.runVote(f.input,{signal:controller.signal});await started;controller.abort();const r=await pending
  expectCore(r);assert.equal(r.cancelled,true);assert.equal(r.enhancements.critique.code,'CANCELLED');assert.equal(r.authorizationEligible,false)
})
test('FI plugin initialization: unavailable optional services still register native core; broken policy denies execution',async t=>{
  const {ToolRuntime,defineTool}=await import('@deepseek-ai/dsh-tools'),{apply}=await import('../index.js')
  const {FindingStore}=await import('../lib/findings.js'),{EvalRunner}=await import('../lib/eval-runner.js'),{DeliberatorService}=await import('../lib/deliberator.js'),{PolicyStore}=await import('../lib/policy.js'),{AuditStore}=await import('../lib/audit.js'),{ReviewService}=await import('../lib/review.js')
  const dir=await mkdtemp(join(tmpdir(),'magi-init-fi-')),ctx=new Context(),routes=new Map()
  t.after(async()=>{await ctx.fiber.dispose();await rm(dir,{recursive:true,force:true})})
  const classes=[EvidenceBroker,DeliberationEngine,FindingStore,EvalRunner,DeliberatorService,PolicyStore,AuditStore,ReviewService]
  for(const C of classes){const original=C.prototype.init;C.prototype.init=async()=>{throw new Error('synthetic init outage')};t.after(()=>{C.prototype.init=original})}
  ctx.provide('settings',{documentPath:join(dir,'patch.yml'),writable:true});ctx.provide('llm',{stream(){throw new Error('stub has no network')}});ctx.provide('connection',{requestRejection(){return undefined}});ctx.provide('webServer',{register:r=>{routes.set(r.path,r.handler);return()=>routes.delete(r.path)}})
  ctx.provide('approval',{request(){throw new Error('approval unavailable')}})
  ctx.provide('systemPrompt',{tools(){},section(){},getSectionOrder:()=>1000})
  new ToolRuntime(ctx,{mode:'native'})
  await apply(ctx,{llmMode:'stub',stubDelayMs:0,dataDir:join(dir,'settings'),ledgerDir:join(dir,'ledger')})
  assert.ok(routes.has(API_PATHS.vote));assert.ok(ctx.tools.get('magi_vote'))
  const result=await ctx.tools.execute({name:'magi_vote',arguments:{question:'初始化故障仍可咨询',voteId:'magi-init-fi'},callId:'init-fi',signal:new AbortController().signal})
  assert.equal(result.isError,false,JSON.stringify(result));assert.equal(result.value.coreStatus,'complete');assert.equal(result.value.opinions.length,3);assert.equal(result.value.executionAuthorized,false);assert.equal(result.value.authorizationEligible,false)
  let executed=false
  ctx.tools.register(defineTool({name:'mutation_sentinel',description:'never execute',parameters:{},output:{schema:{type:'string'},render:(_a,v)=>[{type:'text',text:v}]},execute(){executed=true;return 'forbidden'}}))
  const blocked=await ctx.tools.execute({name:'mutation_sentinel',arguments:{},callId:'blocked-fi',signal:new AbortController().signal})
  assert.equal(executed,false);assert.equal(blocked.isError,true)
})
test('FI provider-disclosed output ceiling is honored by direct adapter and modelJson',async()=>{
  const {callUnit}=await import('../lib/llm-bridge.js'),{modelJson}=await import('../lib/model-json.js'),{PERSONAS}=await import('../lib/personas.js')
  const seen=[]
  const ctx={llm:{
    async listModels(){return [{id:'m',maxTokens:1024}]},
    async *stream(o){
      seen.push(o.maxTokens)
      yield {type:'text-delta',text:JSON.stringify(opinion())}
      yield {type:'finish',reason:{kind:'stop'}}
    },
  }}

  await callUnit({ctx,config:normalizeConfig({provider:'p',model:'m',maxTokens:8192}).config,persona:PERSONAS[0],request:{question:'synthetic',criticality:'normal'}})
  await modelJson({ctx,route:{provider:'p',model:'m'},prompt:'synthetic',data:{},maxTokens:8192})
  assert.deepEqual(seen,[1024,1024])
})
test('FI failed-unit recovery consumes retry budget without resetting initial phase admission',async t=>{
  const f=await fixture(t,{protocol:'full_critique',fault:'disconnect'});f.deliberation.run=async()=>{throw new Error('enhancement unavailable')};await f.run();f.control.fault=null
  const r=await f.runner.retryUnit(f.input.voteId,units[2]);expectCore(r);assert.equal(f.calls.length,4);assert.equal(r.authorizationEligible,false)
})
test('FI explicit critique retry reuses three initial opinions and original task budget',async t=>{
  const f=await fixture(t,{protocol:'full_critique'}),run=f.deliberation.run.bind(f.deliberation);f.deliberation.run=async()=>{throw new Error('first critique unavailable')}
  const initial=await f.run();expectCore(initial);f.deliberation.run=run
  const result=await f.runner.retryCritique(f.input.voteId);expectCore(result);assert.equal(result.critiqueRetries,1)
  assert.equal(f.calls.filter(c=>c.purpose==='magi-vote').length,3);assert.deepEqual(result.initialOpinions,initial.initialOpinions)
})

test('FI physical ledger initialization outage can recover persistence in the same Host without model recall',async t=>{
  const f=await fixture(t),blocker=join(f.dir,'offline-disk');await writeFile(blocker,'offline')
  const ledger=new Ledger({dir:join(blocker,'ledger')}),runner=createVoteRunner({ctx:f.ctx,config:f.deps.config,ledger,bus:f.bus})
  const initial=await runner.runVote({question:'physical storage recovery'});assert.equal(initial.persistenceStatus,'unsaved')
  await rm(blocker);await mkdir(blocker)
  const recovered=await runner.runVote({question:initial.question,voteId:initial.key});assert.equal(recovered.persistenceStatus,'saved');assert.equal(f.calls.length,3);assert.equal((await ledger.read()).length,1)
})
