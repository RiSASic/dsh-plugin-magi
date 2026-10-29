import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Context} from '@deepseek-ai/cordis'
import {DeliberationEngine} from '../lib/deliberation.js'
import {PERSONAS} from '../lib/personas.js'
import {normalizeConfig} from '../lib/config.js'
import {DEFAULT32} from '../lib/settings32.js'
import {digest} from '../lib/v3-state.js'
import {structuredClaims} from '../lib/structured-claims.js'
import {UsageStatistics} from '../lib/usage-statistics.js'
import {acquireCore,assertNoLegacyConflict} from '../lib/core-conflict.js'
const opinion=i=>({stance:i===2?'reject':'approve',confidence:.8,reason:i===2?'边界不满足 保留原文件':'边界满足 保留原文件',key_factors:[],risks:[],caveats:''})
const claims=i=>[{claimId:'c'+i,issueKey:'boundary',kind:'reasoning',statement:opinion(i).reason,position:i===2?'no':'yes',sourceIds:[],evidenceClaimIds:[]}]
const cases=[['all-claims',0],['one-missing',1],['two-missing',2],['all-missing',3],['malformed',1],['contradictory',1],['unrecoverable',1],['recovered-conflict',1],['recovered-no-conflict',1],['critique-failure',0],['revision-failure',0],['evidence-off',0],['call-limit',3],['omission-target',0]]
for(const [mode,missing]of cases)test('1.0.1 claims matrix '+mode,async t=>{
 const dir=await mkdtemp(join(tmpdir(),'magi101-claims-'));t.after(()=>rm(dir,{recursive:true,force:true}));const calls=[]
 const adapter=async a=>{
  const i=PERSONAS.findIndex(p=>p.unit===a.unit);calls.push({phase:a.phase,unit:a.unit})
  if(a.phase==='initial'&&mode==='omission-target')return{value:{...opinion(i),claims:[{...claims(i)[0],kind:i===2?'omission':'reasoning',position:'yes'}]}}
  if(a.phase==='initial')return{value:{...opinion(i),...(i>=missing?{claims:claims(i)}:mode==='malformed'?{claims:[{statement:4}]}:mode==='contradictory'?{claims:[{...claims(i)[0],statement:'边界不满足 删除原文件'}]}:{})}}
  if(a.phase==='claims-extraction')return{value:{stance:opinion(i).stance,claims:mode==='unrecoverable'?[{...claims(i)[0],statement:'编造外部证明'}]:claims(i)}}
  if(a.phase==='critique'){
   if(mode==='critique-failure'&&i===0)throw new Error('synthetic provider failure')
   const c=a.data.claims[0];return{value:{questions:c?[{claimId:c.claimId,targetUnit:c.unit,question:'复核原条件',uncertainty:'待核验'}]:[]}}
  }
  if(mode==='revision-failure'&&i===1)throw new Error('synthetic revision failure')
  return{value:{...opinion(i),changeKind:'no_change',changeReason:'保持原意见',basisClaimIds:[],basisSourceIds:[],unresolved:[]}}
 }
 const snap={config:normalizeConfig({llmMode:'live'}).config,routes:PERSONAS.map(p=>({provider:'synthetic',model:p.unit})),inputs:{units:PERSONAS.map(p=>({...p,sha256:digest(p.prompt)})),contract:{prompt:'binary JSON',sha256:'test'}}}
 if(mode==='recovered-no-conflict'){const wrapped=adapter;const same=async a=>{const r=await wrapped(a);if(a.phase==='initial'||a.phase==='claims-extraction')for(const c of r.value.claims??[])c.position='yes';return r};snap.adapter=same}
 const engine=await new DeliberationEngine({dir,adapter:snap.adapter??adapter}).init();delete snap.adapter
 const out=await engine.run({voteId:mode,question:'边界满足时是否保留原文件',snapshot:snap,protocol:'selective_critique',limits:{...DEFAULT32.deliberation,maxCalls:mode==='call-limit'?3:12}})
 assert.equal(out.trace.initialVotes.filter(v=>v.status==='completed').length,3)
 assert.equal(out.trace.coreStatus,'complete');assert.equal(out.tally.verdict,'APPROVE');assert.equal(calls.filter(c=>c.phase==='initial').length,3)
 assert.ok(calls.filter(c=>c.phase==='claims-extraction').length<=missing)
 assert.equal(out.trace.usage.modelCalls,calls.length)
 const incomplete=['unrecoverable','critique-failure','revision-failure','call-limit'].includes(mode)
 assert.equal(out.trace.complete,!incomplete,JSON.stringify(out.trace));assert.equal(out.authorizationEligible,!incomplete)
 if(mode==='omission-target'){assert.equal(calls.filter(c=>c.phase==='critique').length,2);assert.ok(!calls.some(c=>c.phase==='critique'&&c.unit==='CASPER-3'))}
 if(mode==='contradictory')assert.equal(out.trace.claimExtractions.length,1)
 if(mode==='unrecoverable')assert.equal(out.trace.stopReason,'insufficient-structured-claims')
 if(mode==='recovered-no-conflict')assert.equal(out.trace.enhancementStatus,'skipped')
 t.diagnostic(JSON.stringify({mode,coreStatus:out.trace.coreStatus,enhancementStatus:out.trace.enhancementStatus,stopReason:out.trace.stopReason,modelCalls:calls.length}))
})
test('1.0.1 extraction cannot omit negation or inject evidence or change quoted text',()=>{
 const v={...opinion(2),claims:[{...claims(2)[0],statement:'满足'}]};assert.equal(structuredClaims(v,'CASPER-3',null,{requireCoverage:true}).structuredClaimsAvailable,false)
 assert.equal(structuredClaims({...opinion(0),claims:[{...claims(0)[0],sourceIds:['invented']}]},'MELCHIOR-1').structuredClaimsAvailable,false)
})
test('1.0.1 diagnostics keep historical reservations inactive and new counters observed only',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'magi101-usage-'));t.after(()=>rm(dir,{recursive:true,force:true}));const file=join(dir,'business-usage.json')
 await writeFile(file,JSON.stringify({schemaVersion:1,revision:0,buckets:{'day:2000-01-01':{reservedCalls:2,reservedTokens:99,observedTokens:7,unknownUsage:0}},units:{}}))
 const stats=await new UsageStatistics({dir}).init();await stats.observe('test',{totalTokens:999999});const s=stats.snapshot()
 assert.equal(s.buckets['day:2000-01-01'].reservedTokens,undefined);assert.equal(s.legacy.status,'inactive');assert.equal(s.legacy.buckets['day:2000-01-01'].reservedTokens,99)
 assert.equal(s.units.test.observedTokens,999999);assert.equal(s.units.test.reservedTokens,undefined)
 assert.equal(JSON.parse(await readFile(file,'utf8')).buckets['day:2000-01-01'].reservedTokens,99)
})
test('1.0.1 exclusive Core rejects monolith and duplicate ledger before any registration',async t=>{
 assert.throws(()=>assertNoLegacyConflict({dependencies:{'dsh-plugin-magi':'1'}}),e=>e.code==='MAGI_CORE_CONFLICT')
 const dir=await mkdtemp(join(tmpdir(),'magi101-lock-'));t.after(()=>rm(dir,{recursive:true,force:true}));const ctx=new Context();ctx.provide('tools',{get:()=>null});t.after(()=>ctx.fiber.dispose())
 await acquireCore(ctx,{ledgerDir:dir});await assert.rejects(acquireCore(ctx,{ledgerDir:dir}),e=>e.code==='MAGI_CORE_CONFLICT');await ctx.fiber.dispose()
 const next=new Context();next.provide('tools',{get:()=>null});await acquireCore(next,{ledgerDir:dir});await next.fiber.dispose()
})
test('1.0.1 field references materialize full public text without model rewriting',async()=>{
 const {materializeExtractedClaims}=await import('../lib/structured-claims.js')
 const original={...opinion(2),risks:['不得删除原文件']},c=materializeExtractedClaims(original,[{field:'reason',issueKey:'boundary',kind:'reasoning',position:'no'},{field:'risks',index:0,issueKey:'preservation',kind:'risk',position:'yes'}],'CASPER-3')
 assert.equal(c[0].statement,original.reason);assert.equal(c[1].statement,original.risks[0]);assert.equal(structuredClaims({...original,claims:c},'CASPER-3',null,{requireCoverage:true}).structuredClaimsAvailable,true)
 assert.throws(()=>materializeExtractedClaims(original,[{field:'risks',index:9}],'CASPER-3'),/index/)
 assert.throws(()=>materializeExtractedClaims(original,[{field:'reason',statement:'可以删除原文件'}],'CASPER-3'),/mismatch/)
})
test('1.0.1 every fixed terminal string is concise Japanese without courtesy or punctuation',async()=>{
 const vm=await import('node:vm');let plugin;const React={};const source=await readFile(new URL('../lib/client.js',import.meta.url),'utf8')
 vm.runInNewContext(source,{window:{__ModuleLoader__:{load:e=>{plugin=e.factory(()=>React)}}},console})
 assert.ok(Object.keys(plugin.terminalStrings).length>50)
 for(const [key,value]of Object.entries(plugin.terminalStrings)){assert.ok(!/[。、！？!?:：()（）]|です|ます|ました|ください|ございます/.test(value),key+' '+value);assert.ok(!/[\t\n\u3000]/.test(value),key)}
 assert.equal(plugin.terminalText('main.proposal'),'提訴');assert.equal(plugin.terminalText('main.submit'),'審議開始')
})

test('1.0.1 configuration cleanup preserves safety, technical limits and user text',async()=>{
 const {cleanLegacyLimits}=await import('../tools/clean-legacy-config.mjs')
 const original={maxTokens:2000,budgets:{dailyMaxTokens:10},unitRoutes:{melchior:{provider:'example',model:'v1',maxTokens:6144}},policy:{toolGate:true,gateMode:'enforce',maxTokensPerTask:120000},maxOutputTokens:9999,timeoutMs:90000,text:'用户原文 maxTokens:2000 ! ? /tmp/a.json'}
 const cleaned=cleanLegacyLimits(original);assert.equal(cleaned.maxTokens,undefined);assert.equal(cleaned.budgets,undefined);assert.equal(cleaned.unitRoutes.melchior.maxTokens,undefined);assert.deepEqual(cleaned.policy,{toolGate:true,gateMode:'enforce'});assert.equal(cleaned.maxOutputTokens,9999);assert.equal(cleaned.text,original.text);assert.equal(original.maxTokens,2000)
})
