import { nativeTools } from './native-tools.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {Context} from '@deepseek-ai/cordis'
import {defineTool} from '@deepseek-ai/dsh-tools'
import {nativeCommand,createCodeCollector,createCheckRunner} from '../lib/code-snapshot.js'
import {DEFAULT32} from '../lib/settings32.js'
import {modelJson} from '../lib/model-json.js'
import {builtinCondition} from '../lib/code-review.js'
import {digest} from '../lib/v3-state.js'
test('32 native adapters use real ToolRuntime parameter schemas and never bypass native denial',async t=>{
 const ctx=new Context();t.after(()=>ctx.fiber.dispose());ctx.provide('systemPrompt',{tools(){},section(){},getSectionOrder:()=>1000});nativeTools(ctx)
 let calls=0;ctx.tools.register(defineTool({name:'bash',parameters:{command:{type:'string',required:true}},output:{schema:{type:'json'},render:(_a,v)=>[{type:'text',text:v.stdout}],presentationMeta:(_a,v)=>v},execute:args=>{calls++;const command=args.command;return{exitCode:0,stdout:command.includes('--show-toplevel')?'/fixture\n':command.includes('rev-parse')?'a'.repeat(40)+'\n':command.includes('node --test')?'# tests 1\n# pass 1\n':''}}}))
 ctx.tools.register(defineTool({name:'read',parameters:{file_path:{type:'string',required:true},offset:{type:'number'},limit:{type:'number'}},output:{schema:{type:'json'},render:()=>[{type:'text',text:'sample'}],presentationMeta:()=>({path:'/fixture/a.js',totalLines:1,lines:[{number:1,text:'const n=1'}]})},execute:()=>({})}))
 const exec={agent:{session:{id:'fixture',header:{cwd:'/fixture'}}},signal:new AbortController().signal}
 const collector=createCodeCollector(ctx),snapshot=await collector({kind:'files',files:['a.js']},{exec,signal:exec.signal,settings:DEFAULT32.codeReview})
 assert.equal(snapshot.commit,'a'.repeat(40));assert.equal(snapshot.files[0].file,'a.js');assert.equal(snapshot.files[0].sha256,digest('const n=1'))
 const prefs=structuredClone(DEFAULT32);prefs.codeReview.checks=[{id:'known',role:'targeted',command:'node --test a.test.mjs'}]
 const checks=createCheckRunner(ctx,()=>prefs);await assert.rejects(checks(['untrusted'],{exec,snapshot}),/未获用户配置授权/)
 const out=await checks(['known'],{exec,snapshot});assert.equal(out[0].provenance,'host-executed-check');assert.equal(out[0].snapshotHash,digest(snapshot))
 const before=calls;ctx.on('tools/pre-execute',async()=>({kind:'deny',reason:'native denial'}));await assert.rejects(nativeCommand(ctx,exec,'node --test a.test.mjs',exec.signal),/宿主命令被拒绝/);assert.equal(calls,before)
 await assert.rejects(collector({files:['../private']},{exec,signal:exec.signal,settings:DEFAULT32.codeReview}));await assert.rejects(collector({kind:'commit_range',base:'bad;cmd',head:'fake',files:['a.js']},{exec,signal:exec.signal,settings:DEFAULT32.codeReview}))
})
test('32 model JSON transport excludes hidden reasoning and marks malformed output as failure',async()=>{
 const options={route:{provider:'synthetic',model:'synthetic'},prompt:'fixed rules',data:{claim:'public'},signal:new AbortController().signal}
 const result=await modelJson({...options,ctx:{llm:{async *stream(){yield{type:'reasoning-delta',text:'PRIVATE-HIDDEN-REASONING'};yield{type:'text-delta',text:'{"answer":"public"}'};yield{type:'usage',usage:{totalTokens:12}};yield{type:'finish',reason:{kind:'stop'}}}}}})
 assert.equal(result.value.answer,'public');assert.ok(!JSON.stringify(result).includes('PRIVATE-HIDDEN'))
 await assert.rejects(modelJson({...options,ctx:{llm:{async *stream(){yield{type:'text-delta',text:'not JSON'};yield{type:'finish',reason:{kind:'stop'}}}}}}),/JSON.*契约/)
})
test('32 repair verifier cannot use an unrelated fixed function as proof of original repair',()=>{
 const code='function sum(xs){return xs.reduce((a,b)=>a+b)}\nfunction other(xs){return xs.reduce((a,b)=>a+b,0)}'
 assert.equal(builtinCondition('reduce-empty',{content:code},{symbol:'sum'}).status,'present')
 assert.equal(builtinCondition('unknown-rule',{content:code},{symbol:'sum'}).status,'unknown')
 assert.equal(builtinCondition('reduce-empty',{content:code},{symbol:'movedAway'}).status,'unknown')
})
test('32 native bash contract accepts canonical stdout objects, requires description, and rejects truncation',async t=>{
 const ctx=new Context();t.after(()=>ctx.fiber.dispose());ctx.provide('systemPrompt',{tools(){},section(){},getSectionOrder:()=>1000});nativeTools(ctx);let truncated=false
 ctx.tools.register(defineTool({name:'bash',parameters:{description:{type:'string',required:true},command:{type:'string',required:true},workdir:{type:'string'}},output:{schema:{type:'json'},render:(_a,v)=>[{type:'text',text:v.stdout.text}],presentationMeta:()=>({cwd:'/fixture'})},execute:args=>{assert.ok(args.description);return{exitCode:0,signal:null,timedOut:false,aborted:false,stdout:{text:'canonical output',truncated},stderr:{text:'',truncated:false}}}}))
 const exec={agent:{session:{id:'test',header:{cwd:'/fixture'}}},signal:new AbortController().signal};assert.equal((await nativeCommand(ctx,exec,'safe command',exec.signal)).stdout,'canonical output');truncated=true;await assert.rejects(nativeCommand(ctx,exec,'safe command',exec.signal),/完整、可核验/)
})
test('32 native background promotion is never a passed check and cancellation uses the native guarded tool',async t=>{
 const ctx=new Context();t.after(()=>ctx.fiber.dispose());ctx.provide('systemPrompt',{tools(){},section(){},getSectionOrder:()=>1000});nativeTools(ctx);let cancelled=0
 ctx.tools.register(defineTool({name:'bash',parameters:{command:{type:'string',required:true}},output:{schema:{type:'json'},render:()=>[{type:'text',text:'promoted'}]},execute:()=>({kind:'promoted',jobId:'owned-fixture-job'})}))
 ctx.tools.register(defineTool({name:'job_kill',parameters:{job_id:{type:'string',required:true}},output:{schema:{type:'json'},render:()=>[{type:'text',text:'cancel requested'}]},execute:args=>{assert.equal(args.job_id,'owned-fixture-job');cancelled++;return{outcome:'cancellation-requested'}}}))
 const exec={agent:{session:{id:'fixture'}},signal:new AbortController().signal};await assert.rejects(nativeCommand(ctx,exec,'fixture command',exec.signal),/已请求原生取消/);assert.equal(cancelled,1)
})
