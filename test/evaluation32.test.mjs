import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {EvalRunner} from '../lib/eval-runner.js'
test('32 EvalRunner: C/D protocol comparison is explicitly mock and separately traceable',async t=>{const dir=await mkdtemp(join(tmpdir(),'eval32-'));t.after(()=>rm(dir,{recursive:true,force:true}));const r=await new EvalRunner({dir,config:{llmMode:'stub'}}).init();const x=await r.start({mode:'mock',protocols:['single-melchior','triad','selective_critique','full_critique','code-single','code-triad','code-critique','finding-verification'],repeats:2,budget:{maxCases:3,maxTokens:10000000,maxCalls:200}});const report=await r.wait(x.runId);assert.equal(report.status,'completed',report.error);assert.equal(report.rows.length,24);assert.equal(report.mode,'mock');assert.equal(report.summary.modelCalls,0);assert.equal(report.cdMetrics.qualityClaim,false);assert.ok(report.rows.filter(x=>x.protocol==='single-melchior').every(x=>!x.trace));assert.ok(report.rows.filter(x=>x.protocol==='finding-verification'&&x.caseId==='D-reduce-001').every(x=>x.findings[0].status==='verified_fixed'));assert.equal(report.caseVersion,'magi32-cd-fixtures-1.0.0');assert.match(r.export(x.runId,'csv'),/finding-verification/);assert.match(r.export(x.runId,'markdown'),/not real model performance/);await assert.rejects(r.start({mode:'live',protocols:['full_critique']}),/confirmLive/)
 const old=JSON.parse(await readFile(new URL('../evals/baselines/magi31-mock-comparison.json',import.meta.url)));assert.equal(old.rows.length,50);assert.equal(old.summary.modelCalls,0)
})
test('32 EvalRunner: restrictive run budget and explicit live pricing requirements are respected',async t=>{const dir=await mkdtemp(join(tmpdir(),'eval32-budget-'));t.after(()=>rm(dir,{recursive:true,force:true}));const r=await new EvalRunner({dir,config:{llmMode:'stub'}}).init();await assert.rejects(r.start({mode:'live',confirmLive:true,protocols:['full_critique']}),/可信价格/);const x=await r.start({protocols:['full_critique'],budget:{maxCalls:1,maxTokens:1000000}});const report=await r.wait(x.runId);assert.ok(report.budgetUsage.calls<=1);assert.equal(report.rows[0].trace.complete,false)})
test('32 live transport fixture counts an invalid JSON call as a real attempted call, not zero',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'eval32-failure-'));t.after(()=>rm(dir,{recursive:true,force:true}));let calls=0
 const runner=await new EvalRunner({dir,config:{provider:'fixture-only',model:'invalid-json',llmMode:'live'},ctx:{llm:{async *stream(){calls++;yield{type:'text-delta',text:'malformed response'}}}},pricing:{reserve:()=>.01,actual:()=>.01}}).init()
 const x=await runner.start({mode:'live',confirmLive:true,caseIds:['C-boundary-001'],protocols:['single-melchior','selective_critique'],budget:{maxCost:1,maxCalls:1,maxTokens:1000000,maxCases:1}}),r=await runner.wait(x.runId)
 assert.equal(calls,1);assert.equal(r.summary.modelCalls,1);assert.equal(r.rows[0].units[0].status,'failed');assert.equal(r.rows[0].units[0].usage,null)
})
