import { executeSingleTool } from '../lib/runtime-compat.js'
import { nativeTools } from './native-tools.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {Context} from '@deepseek-ai/cordis'
import {defineTool} from '@deepseek-ai/dsh-tools'
import {applyCore} from '../index.js'
import * as synthesis from '../components/synthesis/index.js'
import * as bridge from '../components/bridge/index.js'
import * as codeReview from '../components/code-review/index.js'
import {ComponentRegistry} from '../lib/component-registry.js'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
async function fixture(t){const dir=await mkdtemp(join(tmpdir(),'magi34-component-')),ctx=new Context();t.after(async()=>{await ctx.fiber.dispose();await rm(dir,{recursive:true,force:true})});ctx.provide('systemPrompt',{tools(){},section(){},getSectionOrder:()=>9000});nativeTools(ctx);ctx.provide('llm',{stream(){throw new Error('stub only')}});ctx.provide('settings',{documentPath:join(dir,'patch.yml'),writable:true});ctx.provide('agentDefaultModel',{currentSelection:()=>({provider:'stub',model:'stub'})});const core=await applyCore(ctx,{llmMode:'stub',stubDelayMs:0,dataDir:join(dir,'settings'),ledgerDir:join(dir,'ledger')});return{ctx,core,dir}}
test('C1: Core native vote without webServer, UI or Bridge',async t=>{const f=await fixture(t);const result=await executeSingleTool(f.ctx.tools, {name:'magi_vote',arguments:{question:'整理公开笔记是否可行？'},callId:'native-core',signal:new AbortController().signal});assert.equal(result.isError,false);assert.equal(result.value.coreStatus,'complete');assert.deepEqual(f.core.components(),[]);assert.equal(f.ctx.tools.get('magi_code_review'),undefined)})
test('C1: independent optional components register and dispose their own resources',async t=>{const f=await fixture(t);for(let i=0;i<2;i++){const fibers=[];for(const component of [synthesis,bridge,codeReview])fibers.push(await f.ctx.plugin(component));assert.equal(f.core.components().length,4);assert.ok(f.ctx.tools.get('magi_code_review'));for(const fiber of fibers.reverse())await fiber.dispose();assert.deepEqual(f.core.components(),[]);assert.equal(f.ctx.tools.get('magi_code_review'),undefined)}const result=await f.core.runVote({question:'停用增强后继续整理公开笔记？'});assert.equal(result.coreStatus,'complete')})
test('C1: incompatible version and duplicate service reject without replacing Core',()=>{const r=new ComponentRegistry(),core={apiVersion:1,version:'3.4.0-alpha.1'};assert.throws(()=>r.register(core,{name:'bad',coreApi:2,coreLine:'3.4'},{synthesizer:{}}),e=>e.code==='COMPONENT_INCOMPATIBLE');const m={name:'good',version:'1',coreApi:1,coreLine:'3.4'},dispose=r.register(core,m,{synthesizer:{test:()=>42}});assert.equal(r.slot('synthesizer').test(),42);assert.throws(()=>r.register(core,m,{synthesizer:{}}),e=>e.code==='COMPONENT_DUPLICATE');dispose();assert.equal(r.slot('synthesizer').unavailable,true)})
test('C1: Bridge absent leaves Core tools usable and independent Gateway enforces',async t=>{
 const f=await fixture(t),env=f.core.bridgeEnvironment(),p=env.policy.snapshot();delete p.sha256;delete p.revision
 Object.assign(p,{integrationEnabled:true,toolGate:true,gateMode:'enforce'});await env.policy.save({revision:0,policy:p})
 let bodies=0;f.ctx.tools.register(defineTool({name:'protected_sentinel',parameters:{},output:{schema:{type:'json'}},execute:()=>({bodies:++bodies})}))
 const r=await executeSingleTool(f.ctx.tools, {name:'protected_sentinel',arguments:{},callId:'guard',signal:new AbortController().signal})
 assert.equal(r.isError,true);assert.equal(bodies,0);assert.equal((await f.core.runVote({question:'仍然可以咨询吗？'})).coreStatus,'complete')
})
