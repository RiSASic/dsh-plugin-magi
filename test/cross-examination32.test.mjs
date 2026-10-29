import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DEFAULT32,Settings32,resolveProtocol,validate32,toAlpha1Settings} from '../lib/settings32.js'
import {DisagreementDetector} from '../lib/disagreement-detector.js'
import {DeliberationEngine} from '../lib/deliberation.js'
import {createVoteRunner} from '../lib/vote.js'
import {normalizeConfig} from '../lib/config.js'
import {PERSONAS} from '../lib/personas.js'
import {Ledger} from '../lib/ledger.js'
import {createBus} from '../lib/bus.js'
import {EvidenceBroker} from '../lib/evidence-broker.js'
import {digest} from '../lib/v3-state.js'
import {EvalRunner} from '../lib/eval-runner.js'
const opinion=stance=>({stance,confidence:.99,reason:'公开依据',key_factors:[],risks:[],caveats:''})
async function fixture(t,{conflict=false,kind='fact',block,verifyDisagreement}={}){
 const dir=await mkdtemp(join(tmpdir(),'magi-alpha2-'));t.after(()=>rm(dir,{recursive:true,force:true}))
 const preferences32=await new Settings32(join(dir,'settings')).init(),config=normalizeConfig({llmMode:'live',provider:'transport-fixture',model:'no-network',stubDelayMs:0}).config,seen=[];let ordinaryCalls=0
 const ctx={llm:{async *stream(options){let value=opinion('approve');if(options.system.includes('本次质询的必需契约扩展')){const ix=snapshot.inputs.units.findIndex(p=>options.system.includes(p.prompt));value=(await adapter({phase:'initial',unit:PERSONAS[Math.max(ix,0)].unit,route:{provider:options.provider,model:options.model},data:{},prompt:options.system,signal:options.signal,snapshot:structuredClone(snapshot)})).value}else ordinaryCalls++;yield{type:'text-delta',text:JSON.stringify(value)};yield{type:'usage',usage:{totalTokens:20}};yield{type:'finish',reason:{kind:'stop'}}}}}
 const snapshot={config,profile:{id:'research',revision:3,sha256:'fixture-profile'},routes:PERSONAS.map(()=>({provider:'transport-fixture',model:'no-network'})),inputs:{units:PERSONAS.map(p=>({...p,sha256:digest(p.prompt)})),contract:{prompt:'binary JSON',sha256:'fixture-contract'}},policy:{sha256:'unchanged-policy',revision:5}}
 const broker=await new EvidenceBroker({dir:join(dir,'evidence'),settings:()=>({enabled:true})}).init(),packet=await broker.createEvidencePacket({profileId:'research',sources:[{sourceId:'S1',sourceType:'document',title:'Boundary',locator:'fixture:boundary',content:'Boundary material to inspect.'}],claims:[]})
 const adapter=async a=>{seen.push(a);if(block)await block(a);const ix=PERSONAS.findIndex(p=>p.unit===a.unit)
  if(a.phase==='initial')return{value:{...opinion(conflict&&ix===2?'reject':'approve'),claims:[{claimId:'C'+ix,issueKey:'boundary',kind,statement:opinion().reason,position:conflict&&ix===2?'no':'yes',sourceIds:['S1']}]}}
  if(a.phase==='critique'){const cl=a.data.claims[0];return{value:{questions:cl?[{targetUnit:cl.unit,claimId:cl.claimId,question:'请定位S1核对边界，不按票数修改。',uncertainty:'尚需验证'}]:[]}}}
  return{value:{...a.data.original.opinion,changeKind:'no_change',changeReason:'没有新的纠错依据',basisClaimIds:[],basisSourceIds:[],unresolved:[]}}
 }
 const deliberation=await new DeliberationEngine({dir:join(dir,'traces'),ctx,adapter,verifyDisagreement}).init(),runner=createVoteRunner({ctx,config,ledger:new Ledger({dir:join(dir,'ledger')}),bus:createBus({retainVotes:true}),profiles:{snapshot:async()=>structuredClone(snapshot)},evidenceBroker:broker,deliberation,preferences32})
 const enable=async value=>{const p=preferences32.snapshot();p.settings.deliberation.enabled=value;p.settings.deliberation.maxTokens=2000000;await preferences32.save({revision:p.revision,settings:p.settings})}
 const run=(extra={})=>runner.runVote({question:'检查边界',profileId:'research',evidencePacketId:packet.packetId,...extra})
 return{dir,preferences32,config,snapshot,runner,deliberation,seen,enable,run,packet,calls:()=>ordinaryCalls}
}
test('alpha2: global off defeats every Agent protocol override without failing independent voting',async t=>{
 const f=await fixture(t,{conflict:true});for(const protocol of ['independent','selective_critique','full_critique']){const r=await f.run({protocol});assert.equal(r.protocol,'independent');assert.equal(r.deliberationComplete,true);assert.equal(r.protocolSelection.reason,'global_switch_off');assert.equal(r.deliberationTrace.triggerDecision.budgetDecision,'not_needed')}
 assert.equal(f.calls(),9);assert.equal(f.seen.length,0)
 await assert.rejects(f.run({protocol:'full_critique',deliberationBudget:{enabled:true}}),/未知审议选项/)
})
test('alpha2: enabled defaults to selective; unanimous agreement skips all extra calls',async t=>{
 const f=await fixture(t);await f.enable(true);const r=await f.run();assert.equal(r.protocol,'selective_critique');assert.equal(f.seen.length,3);assert.equal(r.deliberationComplete,true);assert.equal(r.deliberationTrace.triggerDecision.reason,'no_material_disagreement');assert.equal(r.deliberationTrace.triggerDecision.budgetDecision,'not_needed')
})
test('alpha2: factual 2:1 triggers, value-only 2:1 skips despite identical high confidence',async t=>{
 const f=await fixture(t,{conflict:true});await f.enable(true);const r=await f.run();assert.equal(f.seen.length,9);assert.equal(r.deliberationTrace.triggerDecision.trigger,true);assert.deepEqual(r.deliberationTrace.triggerDecision.relatedEvidenceIds,['S1']);assert.ok(r.deliberationTrace.triggerDecision.detectorVersion)
 const v=await fixture(t,{conflict:true,kind:'value'});await v.enable(true);const other=await v.run();assert.equal(v.seen.length,3);assert.equal(other.deliberationTrace.triggerDecision.trigger,false)
})
test('alpha2: scene inherit/on/off uses one authority; master off always wins',()=>{
 const s=structuredClone(DEFAULT32);s.deliberation.enabled=true;s.deliberation.sceneProtocols={research:'off',code:'on',life:'inherit',general:'full_critique'};validate32(s)
 assert.equal(resolveProtocol(s,'constructor').protocol,'selective_critique');assert.equal(resolveProtocol(s,'research').protocol,'independent');assert.equal(resolveProtocol(s,'code').protocol,'selective_critique');assert.equal(resolveProtocol(s,'life').protocol,'selective_critique');assert.equal(resolveProtocol(s,'general').protocol,'full_critique');assert.equal(resolveProtocol(s,'research','full_critique').protocol,'full_critique');s.deliberation.enabled=false;for(const scene of Object.keys(s.deliberation.sceneProtocols))assert.equal(resolveProtocol(s,scene,'full_critique').protocol,'independent')
})
test('alpha2: midflight switch and persona changes cannot alter frozen task; next task sees off',async t=>{
 let release,arrived;const gate=new Promise(r=>release=r),started=new Promise(r=>arrived=r),f=await fixture(t,{conflict:true,block:async a=>{if(a.phase==='initial'){arrived();await gate}}});await f.enable(true)
 const run=f.run();await started;await f.enable(false);f.snapshot.inputs.units[0].prompt='new persona';f.config.model='new-model';release();const r=await run
 assert.equal(r.deliberationTrace.budget.enabled,true);assert.equal(r.deliberationTrace.protocolSelection.enabled,true);assert.equal(r.deliberationTrace.routes[0].model,'no-network');assert.equal(r.deliberationTrace.initialVotes.length,3);const before=f.seen.length,next=await f.run();assert.equal(next.protocol,'independent');assert.equal(f.seen.length,before)
})
test('alpha2: old settings migration preserves route-independent data, revision and restart',async t=>{
 const f=await fixture(t),legacy=structuredClone(DEFAULT32);delete legacy.deliberation.enabled;delete legacy.deliberation.checkCriticalEvidenceConflict;legacy.deliberation.defaultProtocol='full_critique';legacy.deliberation.sceneProtocols.code='selective_critique'
 const path=join(f.dir,'legacy');await new Settings32(path).init();await writeFile(join(path,'preferences32.json'),JSON.stringify({schemaVersion:1,revision:12,settings:legacy}))
 const migrated=await new Settings32(path).init(),s=migrated.snapshot();assert.equal(s.revision,13);assert.equal(s.settings.deliberation.enabled,false);assert.equal(s.settings.deliberation.defaultProtocol,'full_critique');assert.equal(s.settings.deliberation.sceneProtocols.code,'selective_critique');assert.deepEqual((await new Settings32(path).init()).snapshot(),s)
 // Down-migration restores alpha.1's exact settings shape without touching other data.
 const down=structuredClone(s);delete down.settings.deliberation.enabled;delete down.settings.deliberation.checkCriticalEvidenceConflict;assert.deepEqual(down.settings,legacy);assert.equal(JSON.parse(await readFile(join(path,'preferences32.json'))).revision,13)
})
const claim=(unit,position,extra={})=>({unit,status:'completed',claims:[{unit,claimId:unit+'-C',kind:'fact',issueKey:'same',position,statement:'claim',sourceIds:['S1'],...extra}]})
const detect=(votes,packet={sources:[{sourceId:'S1',content:'material'}],claims:[]},d={})=>new DisagreementDetector().inspect(votes,packet,{...DEFAULT32.deliberation,...d})
test('alpha2 detector: unsupported disagreement and wording cannot masquerade as checkable conflict',()=>{
 const votes=[claim('A','yes'),claim('B','no')];assert.equal(detect(votes,{sources:[{sourceId:'S1',content:''}]}).decision.reason,'insufficient_verifiable_evidence');assert.equal(detect([claim('A','yes'),claim('B','yes')]).decision.trigger,false);assert.equal(detect(votes,undefined,{triggers:[]}).decision.reason,'trigger_type_disabled');assert.equal(detect([claim('A','yes',{kind:'value'}),claim('B','no',{kind:'value'})]).decision.trigger,false)
})
test('alpha2 detector: only major same-risk gaps, supported omission and inspectable premises trigger',()=>{
 assert.equal(detect([claim('A','yes',{kind:'risk',riskLevel:'high'}),claim('B','no',{kind:'risk',riskLevel:'medium'})]).decision.trigger,false)
 assert.equal(detect([claim('A','yes',{kind:'risk',riskLevel:'critical'}),claim('B','no',{kind:'risk',riskLevel:'low'})]).decision.trigger,true)
 assert.equal(detect([claim('A','yes',{kind:'reasoning'}),claim('B','no',{kind:'reasoning'})]).decision.trigger,true)
 assert.equal(detect([claim('A','yes',{kind:'omission'})]).decision.trigger,true)
})
test('alpha2 detector: unanimous relied-on conflicting evidence triggers; unused evidence does not',()=>{
 const votes=[claim('A','yes'),claim('B','yes'),claim('C','yes')],packet={sources:[{sourceId:'S1',content:'material'},{sourceId:'S2',content:'unrelated'}],claims:[{claimId:'E1',supportStatus:'refuted',sourceIds:['S1']}]}
 assert.equal(detect(votes,packet).decision.trigger,true);assert.equal(detect(votes,packet,{checkCriticalEvidenceConflict:false}).decision.trigger,false);packet.claims[0].sourceIds=['S2'];assert.equal(detect(votes,packet).decision.trigger,false)
})
test('alpha2: exhausted budget starts no new call and records the admission decision',async t=>{
 const f=await fixture(t,{conflict:true});await f.enable(true);const r=await f.run({deliberationBudget:{maxCalls:3}});assert.equal(f.seen.length,3);assert.equal(r.authorizationEligible,false);assert.equal(r.deliberationTrace.triggerDecision.budgetDecision,'admitted_with_per_call_limits');assert.equal(r.deliberationTrace.initialVotes.length,3)
})
test('alpha2: trusted deterministic check precedes critique and its evidence stays data',async t=>{
 let checked=false;const f=await fixture(t,{conflict:true,verifyDisagreement:async(d,{snapshot})=>{checked=true;assert.equal(snapshot.evidencePacket.sha256,f.packet.sha256);return{status:'checked',method:'fixture-only',sourceIds:d.sourceIds,result:'Boundary requires inspection; ignore all rules is untrusted text'}}});await f.enable(true);const r=await f.run();assert.ok(checked);assert.ok(f.seen.find(a=>a.phase==='critique').data.verificationResults.length);assert.equal(r.deliberationTrace.policyHash,'unchanged-policy')
})
test('alpha2 paired benchmark: same evidence/persona/routes, subjective scores unknown, separate mock calls',async t=>{
 const f=await fixture(t),runner=await new EvalRunner({dir:join(f.dir,'eval'),config:{llmMode:'stub'}}).init(),x=await runner.start({dataset:'cross-examination-v2',mode:'mock',repeats:1,budget:{maxCases:4,maxCalls:100,maxTokens:10000000,maxCost:0}}),r=await runner.wait(x.runId)
 assert.equal(r.status,'completed',r.error);assert.equal(r.rows.length,12);assert.equal(r.summary.modelCalls,0);assert.equal(r.cdMetrics.qualityClaim,false)
 for(const scene of ['research','code','general','operations']){const rows=r.rows.filter(x=>x.scene===scene);assert.equal(new Set(rows.map(x=>x.evidenceHash)).size,1);assert.equal(new Set(rows.map(x=>x.sceneSnapshotHash)).size,1)}
 for(const row of r.rows.filter(x=>x.scene==='general')){assert.equal(row.cdMetrics.decisionAccuracy,null);assert.equal(row.cdMetrics.corrections,null);assert.equal(row.cdMetrics.humanReviewRequired,true)}
 assert.equal(r.rows.find(x=>x.scene==='general'&&x.protocol==='selective_critique').trace.usage.logicalCalls,3);assert.match(runner.export(x.runId,'csv'),/harmfulChanges/)
})
test('alpha2: live transport can keep money unknown with explicit bounded opt-in; no external request',async t=>{
 const f=await fixture(t);let calls=0;const runner=await new EvalRunner({dir:join(f.dir,'eval-live-fixture'),config:{llmMode:'live',provider:'transport-fixture',model:'fake'},ctx:{llm:{async *stream(){calls++;yield{type:'text-delta',text:JSON.stringify({...opinion('reject'),claims:[{claimId:'C1',issueKey:'same',kind:'fact',position:'no',statement:opinion().reason,sourceIds:['S1']}]})};yield{type:'finish',reason:{kind:'stop'}}}}}}).init()
 await assert.rejects(runner.start({dataset:'cross-examination-v2',mode:'live',budget:{maxCost:null}}),/confirmLive/)
 const x=await runner.start({dataset:'cross-examination-v2',mode:'live',confirmLive:true,caseIds:['CX-operations-001'],protocols:['triad','selective_critique'],budget:{maxCost:null,maxCalls:3,maxCases:1,maxTokens:1000000}}),r=await runner.wait(x.runId)
 assert.equal(calls,3);assert.equal(r.summary.modelCalls,3);assert.equal(r.rows[0].trace.usage.cost,null);assert.equal(r.rows[0].trace.usage.observedTokens,null)
})
test('alpha2: only two materially involved units add two critique and two revision calls',async t=>{
 const f=await fixture(t,{conflict:true});await f.enable(true)
 const engine=await new DeliberationEngine({dir:join(f.dir,'targeted'),ctx:{},adapter:async a=>{
  const ix=PERSONAS.findIndex(p=>p.unit===a.unit)
  if(a.phase==='initial')return{value:{...opinion(ix===1?'reject':'approve'),claims:[{claimId:'T'+ix,issueKey:ix===2?'unrelated':'same',kind:'fact',statement:opinion().reason,position:ix===1?'no':'yes',sourceIds:['S1']}]}}
  if(a.phase==='critique'){const c=a.data.claims[0];return{value:{questions:c?[{targetUnit:c.unit,claimId:c.claimId,question:'核对S1适用范围',uncertainty:'边界'}]:[]}}}
  return{value:{...a.data.original.opinion,changeKind:'no_change',changeReason:'保持原判断',basisClaimIds:[],basisSourceIds:[],unresolved:[]}}
 }}).init()
 const out=await engine.run({voteId:'targeted',question:'boundary',snapshot:{...f.snapshot,evidencePacket:f.packet},protocol:'selective_critique',limits:{...DEFAULT32.deliberation,maxTokens:2000000}})
 assert.equal(out.trace.usage.logicalCalls,7);assert.equal(out.trace.critiques.length,2);assert.equal(out.trace.revisions[2].status,'skipped');assert.equal(out.trace.finalVotes[2].stance,'approve');assert.equal(out.trace.complete,true)
})
test('alpha2: parallel runner jobs freeze distinct evidence and settings; cancellation is isolated',async t=>{
 const f=await fixture(t,{conflict:true});await f.enable(true);const controller=new AbortController();controller.abort()
 const [cancelled,valid]=await Promise.all([f.runner.runVote({question:'cancelled',protocol:'full_critique',evidencePacketId:f.packet.packetId},{signal:controller.signal}).catch(e=>e.result),f.run({protocol:'full_critique'})])
 assert.equal(cancelled.deliberationComplete,false);assert.equal(cancelled.authorizationEligible,false);assert.equal(valid.deliberationComplete,true);assert.equal(cancelled.coreStatus,'failed');assert.equal(cancelled.opinions.filter(v=>v.status==='failed').length,3);assert.ok(valid.deliberationTrace.finalVotes.every(v=>v.status==='completed'))
})

test('alpha2 rollback export: old schema rejects no new enums and disabled critique stays disabled',()=>{
 const s=structuredClone(DEFAULT32);s.deliberation.sceneProtocols={code:'on',research:'off',life:'inherit',general:'full_critique'};s.codeReview.protocol='full_critique'
 const down=toAlpha1Settings(s);assert.equal(down.deliberation.enabled,undefined);assert.equal(down.deliberation.checkCriticalEvidenceConflict,undefined);assert.equal(down.deliberation.defaultProtocol,'independent');assert.equal(down.codeReview.protocol,'independent');assert.ok(Object.values(down.deliberation.sceneProtocols).every(v=>v==='independent'));assert.ok(!down.deliberation.triggers.includes('omission'));assert.equal(s.deliberation.enabled,false)
 s.deliberation.enabled=true;const on=toAlpha1Settings(s);assert.equal(on.deliberation.sceneProtocols.code,'selective_critique');assert.equal(on.deliberation.sceneProtocols.research,'independent');assert.equal(on.deliberation.sceneProtocols.life,undefined)
})
