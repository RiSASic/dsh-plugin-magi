import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm}from'node:fs/promises'
import {join}from'node:path'
import {tmpdir}from'node:os'
import {createVoteRunner}from'../lib/vote.js'
import {normalizeConfig}from'../lib/config.js'
import {DeliberationEngine}from'../lib/deliberation.js'
import {Ledger}from'../lib/ledger.js'
import {createBus}from'../lib/bus.js'
import {DEFAULT32}from'../lib/settings32.js'
import {PERSONAS}from'../lib/personas.js'
test('Explicit critique recovery gets a fresh bounded request; first-round units never repeat',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'magi100-recovery-'));t.after(()=>rm(dir,{recursive:true,force:true}))
 let fail=true;const calls={initial:0,critique:0,revision:0}
 const ctx={llm:{async *stream(o){
  const i=PERSONAS.findIndex(p=>o.model===p.temperatureKey),phase=o.system.includes('独立复判')?'revision':o.system.includes('仅对给定公开主张')?'critique':'initial';calls[phase]++
  const opinion={stance:'approve',confidence:.7,reason:'合成公开理由',key_factors:[],risks:[],caveats:''}
  const value=phase==='initial'?{...opinion,claims:[{claimId:'c'+i,issueKey:'boundary',kind:'reasoning',statement:opinion.reason,position:'yes',sourceIds:[]}]}:phase==='critique'?{questions:[{targetUnit:PERSONAS[(i+1)%3].unit,claimId:'c'+((i+1)%3),sourceIds:[],question:'请确认边界条件',uncertainty:'待验证'}]}:{...opinion,changeKind:'no_change',changeReason:'保留原票',basisClaimIds:[],basisSourceIds:[],unresolved:[]}
  if(fail&&phase==='revision'&&i===0){yield{type:'finish',reason:{kind:'content-filter'}};return}
  yield{type:'text-delta',text:JSON.stringify(value)};yield{type:'finish',reason:{kind:'stop'}}
 }}}
 const prefs=structuredClone(DEFAULT32);prefs.deliberation.enabled=true;prefs.deliberation.timeoutMs=5000
 const config=normalizeConfig({unitRoutes:Object.fromEntries(PERSONAS.map(p=>[p.temperatureKey,{mode:'fixed',provider:'fixture',model:p.temperatureKey}]))}).config,bus=createBus(),deliberation=await new DeliberationEngine({dir:join(dir,'traces'),ctx,bus}).init()
 const runner=createVoteRunner({ctx,config,bus,ledger:new Ledger({dir:join(dir,'ledger')}),deliberation,preferences32:{snapshot:()=>({revision:0,settings:prefs})}})
 const input={voteId:'magi-stable-recovery',question:'合成协议恢复',protocol:'full_critique',criticality:'normal'}
 const first=await runner.runVote(input);assert.equal(first.coreStatus,'complete');assert.equal(first.deliberationComplete,false);assert.deepEqual(calls,{initial:3,critique:3,revision:3})
 fail=false;const second=await runner.retryCritique(input.voteId);assert.equal(second.deliberationComplete,true);assert.deepEqual(calls,{initial:3,critique:6,revision:6})
 await assert.rejects(runner.retryCritique(input.voteId),e=>e.code==='INVALID_RETRY_CRITIQUE'||e.code==='RETRY_EXHAUSTED');assert.equal(calls.initial,3)
})
