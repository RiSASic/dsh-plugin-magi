import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {EvalRunner} from '../lib/eval-runner.js'
import {EvidenceBroker} from '../lib/evidence-broker.js'
import {stubOpinion} from '../lib/stub.js'
const withRunner=async(fn,options={})=>{const dir=await mkdtemp(join(tmpdir(),'magi-evaluation-'));try {const runner=await new EvalRunner({dir,...options}).init();await fn(runner,dir)}finally{await rm(dir,{recursive:true,force:true})}}
const largeBudget={maxTokens:1000000,maxCalls:100}
const pricing={reserve:()=>0.01,actual:()=>0.005}

test('Evaluation: baseline is preserved pre31 real legacy code execution, explicitly mock',async()=>{
 const r=JSON.parse(await readFile(new URL('../evals/baselines/pre31-legacy-mock.json',import.meta.url),'utf8'))
 assert.equal(r.sourceCommit,'ab0d138');assert.equal(r.mode,'mock');assert.equal(r.rows.length,5);assert.equal(r.realModelCalls,0);assert.ok(r.rows.every(x=>x.tokens===null&&x.cost===null&&x.result.opinions.length===3))
})
test('Evaluation: five scenes, independent units, mock exports and unknown semantic/usage scores',async()=>withRunner(async r=>{
 const run=await r.start({protocols:['single-melchior','single-balthasar','single-casper','triad'],repeats:2,budget:{...largeBudget,maxCalls:100}})
 const d=await r.wait(run.runId);assert.equal(d.status,'completed');assert.equal(d.rows.length,40);assert.equal(d.summary.modelCalls,0);assert.equal(d.summary.factAccuracy,null);assert.equal(d.summary.tokenUsage.total,null);assert.equal(d.summary.cost,null);assert.equal(d.summary.repeatConsistency,1);assert.equal(Object.keys(d.byScene).length,5)
 assert.ok(d.rows.filter(x=>x.protocol==='triad').every(x=>x.vote&&x.units.length===3))
 assert.equal(JSON.parse(r.export(run.runId,'json')).runId,run.runId);assert.match(r.export(run.runId,'csv'),/"mock"/);assert.match(r.export(run.runId,'markdown'),/not real model performance/)
 assert.throws(()=>r.export(run.runId,'exe'));assert.equal(r.list().length,1)
}))
test('Evaluation: Evidence packets are frozen per case across units and repeats',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'magi-eval-evidence-'))
 try {const broker=await new EvidenceBroker({dir:join(dir,'evidence'),settings:()=>({enabled:true})}).init()
 await withRunner(async r=>{const x=await r.start({protocols:['triad','triad-evidence'],repeats:2,budget:largeBudget});const d=await r.wait(x.runId);assert.equal(d.status,'completed',d.error);assert.equal(d.rows.length,20);assert.equal(d.evidenceComparison.factAccuracyDelta,null)
 for(const c of d.cases){const rows=d.rows.filter(r=>r.caseId===c.caseId&&r.protocol==='triad-evidence');assert.equal(rows[0].evidence.sha256,rows[1].evidence.sha256);assert.equal(rows[0].evidence.claims.length,0);if(c.rubric.reference)assert.ok(!JSON.stringify(rows[0].evidence).includes(c.rubric.reference))}
 },{evidenceBroker:broker})}finally{await rm(dir,{recursive:true,force:true})}
})
test('Evaluation: call, token, count and real-start permission budgets fail closed',async()=>withRunner(async r=>{
 await assert.rejects(r.start({mode:'live'}),/confirmLive/)
 await assert.rejects(r.start({mode:'live',confirmLive:true}),/Host model service|trusted provider pricing/)
 await assert.rejects(r.start({budget:{maxCases:1}}),/maxCases/)
 const x=await r.start({budget:{maxCalls:2,maxTokens:1000000}});const d=await r.wait(x.runId);assert.equal(d.status,'budget-exhausted');assert.equal(d.budgetUsage.calls,2);assert.equal(d.summary.modelCalls,0)
 const y=await r.start({budget:{maxTokens:1}});const e=await r.wait(y.runId);assert.equal(e.status,'budget-exhausted');assert.equal(e.budgetUsage.calls,0)
 await assert.rejects(r.start({mode:'banana'}));await assert.rejects(r.start({protocols:['unsupported-synthesizer']}));await assert.rejects(r.start({protocols:['triad-evidence']}))
}))
test('Evaluation: live adapter timeout, cancellation and concurrency cap with explicit fixture provider',async()=>{
 let active=0,peak=0
 const adapter=async({persona,request,signal})=>{active++;peak=Math.max(peak,active);try{await new Promise((resolve,reject)=>{const timer=setTimeout(resolve,100);signal.addEventListener('abort',()=>{clearTimeout(timer);reject(new Error('aborted'))},{once:true})});return {opinion:stubOpinion(persona,request),tokens:{totalTokens:20}}}finally{active--}}
 await withRunner(async r=>{
  const x=await r.start({mode:'live',confirmLive:true,protocols:['triad'],budget:{...largeBudget,maxCost:10,concurrency:2,timeoutMs:10}});const d=await r.wait(x.runId);assert.equal(d.summary.timeoutRate,1);assert.ok(peak<=2)
  const y=await r.start({mode:'live',confirmLive:true,budget:{...largeBudget,maxCost:10,concurrency:2}});await assert.rejects(r.start(),/active/);r.cancel(y.runId);const e=await r.wait(y.runId);assert.equal(e.status,'cancelled')
 },{adapter,pricing,config:{provider:'test-only',model:'simulated'},ctx:{}})
})
test('Evaluation: trusted cost cap rejects before invoking adapter',async()=>{
 let called=0
 await withRunner(async r=>{const x=await r.start({mode:'live',confirmLive:true,budget:{...largeBudget,maxCost:0}});const d=await r.wait(x.runId);assert.equal(d.status,'budget-exhausted');assert.equal(called,0)},{adapter:async()=>{called++},pricing,config:{provider:'test-only',model:'simulated'}})
})
test('Evaluation: independent review is output-bound; life has no objective value correctness',async()=>withRunner(async(r,dir)=>{
 const x=await r.start({budget:largeBudget});const d=await r.wait(x.runId);const row=d.rows[0]
 await assert.rejects(r.assess(x.runId,{rowId:row.rowId,outputSha256:'forged',reviewer:'blind human',metrics:{factAccuracy:1}}),/hash mismatch/)
 const reviewed=await r.assess(x.runId,{rowId:row.rowId,outputSha256:row.metrics.outputSha256,reviewer:'blind human A',metrics:{factAccuracy:0,unsupportedAssertions:2},notes:'Synthetic review test only'})
 assert.equal(reviewed.factErrors.length,1);assert.equal(reviewed.summary.unsupportedAssertions,2)
 const life=d.rows.find(r=>r.scene==='life');await assert.rejects(r.assess(x.runId,{rowId:life.rowId,outputSha256:life.metrics.outputSha256,reviewer:'human',metrics:{factAccuracy:1}}),/Life values/)
 const reopened=await new EvalRunner({dir}).init();assert.equal(reopened.get(x.runId).rows[0].review.reviewer,'blind human A')
 const stored=JSON.parse(await readFile(join(dir,x.runId+'.json'),'utf8'));stored.status='running';await writeFile(join(dir,x.runId+'.json'),JSON.stringify(stored));const restart=await new EvalRunner({dir}).init();assert.equal(restart.get(x.runId).status,'interrupted')
}))

test('Evaluation: actual host stream retries count against call cap and recorded usage stays unknown on failures',async()=>{
 let calls=0
 const ctx={llm:{stream(){calls++;return (async function*(){yield {type:'text-delta',text:'invalid-json'};yield {type:'finish',reason:{kind:'stop'}}})()}}}
 await withRunner(async r=>{const x=await r.start({mode:'live',confirmLive:true,protocols:['single-melchior'],budget:{...largeBudget,maxCalls:1,maxCost:10}});const d=await r.wait(x.runId);assert.equal(d.status,'budget-exhausted');assert.equal(calls,1);assert.equal(d.summary.modelCalls,1);assert.equal(d.summary.tokenUsage.total,null)},{ctx,pricing,config:{provider:'test-only',model:'fixture-invalid-json'}})
})
