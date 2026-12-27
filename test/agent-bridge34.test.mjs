import { executeSingleTool } from '../lib/runtime-compat.js'
import { nativeTools } from './native-tools.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {Context} from '@deepseek-ai/cordis'
import {defineTool} from '@deepseek-ai/dsh-tools'
import {AgentBridge,MAGI_AGENT_REMINDER} from '../lib/agent-bridge.js'
async function fixture(t){
 const ctx=new Context(),sections=new Map(),policy={integrationEnabled:true};let votes=0,bodies=0
 ctx.provide('systemPrompt',{tools(){},section(s){sections.set(s.name,s)},getSectionOrder:()=>9000});nativeTools(ctx)
 t.after(()=>ctx.fiber.dispose())
 const bridge=await new AgentBridge({ctx,policy:{snapshot:()=>policy},runner:{runVote(){votes++;throw new Error('Must never schedule')}}}).init();bridge.install()
 ctx.tools.register(defineTool({name:'write_sentinel',parameters:{},output:{schema:{type:'json'},render:(_a,v)=>[{type:'text',text:JSON.stringify(v)}]},execute:()=>({bodies:++bodies})}))
 return{ctx,bridge,policy,sections,counts:()=>({votes,bodies})}
}
test('Bridge installs exactly one native reminder, reflects integration switch and disposes',async t=>{
 const f=await fixture(t);assert.equal(f.sections.size,1);const section=[...f.sections.values()][0];assert.equal(section.text(),MAGI_AGENT_REMINDER)
 assert.match(section.text(),/普通任务无需调用/);assert.match(section.text(),/用户明确要求/);assert.match(section.text(),/真实工具结果/)
 f.policy.integrationEnabled=false;assert.equal(section.text(),'');f.policy.integrationEnabled=true;f.bridge.dispose();assert.equal(section.text(),'');assert.equal(f.bridge.disposers.length,0)
})
test('Bridge does not schedule votes for important text, turn endings or tool calls',async t=>{
 const f=await fixture(t),agent={session:{snapshotEvents:()=>[{type:'assistant/message',data:{text:'重要科研候选计划：请用 MAGI'}}]}}
 for(let i=0;i<5;i++)await f.ctx.serial('agent/turn-stopping',{agent})
 const r=await executeSingleTool(f.ctx.tools, {name:'write_sentinel',arguments:{},agent,callId:'sentinel',signal:new AbortController().signal})
 assert.equal(r.isError,false);assert.deepEqual(f.counts(),{votes:0,bodies:1});assert.equal(f.bridge.status().coverage.automaticReview,false)
})
test('Bridge never overrides native tool denial',async t=>{
 const f=await fixture(t);f.ctx.tools.guard(()=> 'native denial')
 const r=await executeSingleTool(f.ctx.tools, {name:'write_sentinel',arguments:{},callId:'denied',signal:new AbortController().signal})
 assert.equal(r.isError,true);assert.deepEqual(f.counts(),{votes:0,bodies:0})
})
