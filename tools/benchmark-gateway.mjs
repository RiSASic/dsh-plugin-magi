/** Native read fast-path benchmark. Zero LLM calls; isolated filesystem. */
import { Context } from '@deepseek-ai/cordis'
import { mountAgentLoopTestDependencies, createLiveSession } from '@deepseek-ai/dsh-agent-loop-testkit'
import { LocalFileSystem } from '@deepseek-ai/dsh-fs-local'
import { apply as fsTools } from '@deepseek-ai/dsh-tool-fs'
import { ApprovalService } from '@deepseek-ai/dsh-user-approval'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Gateway } from '../lib/gateway.js'
const dir=await mkdtemp(join(tmpdir(),'magi3-benchmark-')),ctx=new Context()
ctx.provide('workingDirectory',{ensure:async()=>dir});await mountAgentLoopTestDependencies(ctx);const tools=ctx.tools;new LocalFileSystem(ctx,{cwd:dir,diffBasisMaxBytes:1000000});fsTools(ctx,{read:true,write:true,edit:true,readImage:false,readLimit:100,readMaxLineLength:1000,readMaxBytes:10000,readStreamMinSize:10000});await writeFile(join(dir,'input.txt'),'benchmark readonly text')
const session=await createLiveSession(ctx,{id:'benchmark',meta:{cwd:dir}}),agent={id:session.id,session,ctx};let calls=0
await ctx.plugin(ApprovalService,{policy:'ask'})
const policy={snapshot:()=>({integrationEnabled:true,toolGate:true,gateMode:'enforce',sha256:'benchmark'})}
const audit={doc:{snapshot:()=>({items:[]})},record:async()=>{}}
const gate=new Gateway({ctx,policy,profiles:{},runner:{runVote:()=>{calls++;throw new Error('must not call LLM')}},audit,dir})
const run=async()=>{const start=performance.now();for(let i=0;i<100;i++){const r=(await tools.execute({calls:[{type:'tool-call',id:String(i),name:'read',arguments:JSON.stringify({file_path:join(dir,'input.txt')})}],agent,signal:new AbortController().signal})).results[0].result;if(r.isError)throw new Error(JSON.stringify(r))}return performance.now()-start}
try{const baselineMs=await run();gate.install();const gatedMs=await run();console.log(JSON.stringify({samplesPerMode:100,baselineMs,gatedMs,baselineMsPerRead:baselineMs/100,gatedMsPerRead:gatedMs/100,llmCalls:calls,extraTokens:0,scope:'原生 P0 只读快路径；含 OS 缓存/调度噪声，非统计性能保证'},null,2))}finally{gate.dispose();await rm(dir,{recursive:true,force:true})}
