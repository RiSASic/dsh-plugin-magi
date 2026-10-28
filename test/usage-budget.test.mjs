import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {UsageStatistics} from '../lib/usage-budget.js'
import {normalizeConfig} from '../lib/config.js'
import {Settings31} from '../lib/settings31.js'
import {createVoteRunner} from '../lib/vote.js'
import {createBus} from '../lib/bus.js'
import {Ledger} from '../lib/ledger.js'
async function fixture(t){const dir=await mkdtemp(join(tmpdir(),'magi100-usage-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir}
test('Diagnostics never apply legacy daily/monthly calls, Token or money budgets',async t=>{
 const dir=await fixture(t),usage=await new UsageStatistics({dir,limits:()=>({dailyMaxCalls:0,monthlyMaxCalls:0,dailyMaxTokens:1,monthlyMaxTokens:1,dailyMaxCost:0,monthlyMaxCost:0})}).init()
 let calls=0;const ctx={llm:{async *stream(o){calls++;assert.equal(Object.hasOwn(o,'maxTokens'),false);yield{type:'text-delta',text:JSON.stringify({stance:'approve',confidence:.7,reason:'长中文科研输入仍然正常完成。',key_factors:[],risks:[],caveats:''})};yield{type:'usage',usage:{totalTokens:60000}};yield{type:'finish',reason:{kind:'stop'}}}}}
 const runner=createVoteRunner({ctx,config:normalizeConfig({provider:'synthetic',model:'v1'}).config,usage,bus:createBus(),ledger:new Ledger({dir:join(dir,'ledger')})})
 const input={voteId:'magi-long-input',question:'比较合成科研代码方案',context:'科研材料与代码：边界条件、数值误差、回归测试。'.repeat(5000),criticality:'normal',deliberationBudget:{maxTokens:1,maxCost:0}}
 const r=await runner.runVote(input);assert.equal(r.coreStatus,'complete');assert.equal(calls,3);assert.equal(r.tally.approve,3)
 await runner.runVote(input);assert.equal(calls,3)
 assert.equal(Object.values(usage.snapshot().units).reduce((n,u)=>n+u.observedTokens,0),180000)
 assert.deepEqual((await new UsageStatistics({dir}).init()).snapshot(),usage.snapshot())
})
test('Diagnostic storage faults do not gate Provider streams or hide errors',async t=>{
 const dir=await fixture(t),usage=await new UsageStatistics({dir}).init();usage.doc.path=join(dir,'absent','usage.json');let calls=0,degraded=0
 const ctx={llm:{async *stream(){calls++;yield{type:'usage',usage:{totalTokens:9}}}}}
 for await(const _ of usage.context(ctx,'melchior',()=>degraded++).llm.stream({})){}
 assert.equal(calls,1);assert.equal(degraded,1);assert.equal(usage.snapshot().accountingStatus,'degraded')
 const broken={llm:{async *stream(){throw Object.assign(new Error('provider offline'),{code:'PROVIDER_OFFLINE'})}}}
 await assert.rejects(async()=>{for await(const _ of usage.context(broken,'casper').llm.stream({})){}},e=>e.code==='PROVIDER_OFFLINE')
})
test('Preferences accept old budgets but omit them from effective settings and new saves',async t=>{
 const dir=await fixture(t),prefs=await new Settings31({dir,config:normalizeConfig({}).config}).init();const s=prefs.snapshot();assert.equal(s.settings.budgets,undefined)
 s.settings.budgets={dailyMaxTokens:1,monthlyMaxTokens:1,dailyMaxCost:0};s.settings.deliberator.maxTokens=64
 await prefs.save({revision:s.revision,settings:s.settings});assert.equal(prefs.snapshot().settings.budgets,undefined);assert.equal(prefs.snapshot().settings.deliberator.maxTokens,undefined)
})
