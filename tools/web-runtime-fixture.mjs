/** TEST ONLY. Installed only by test-web-runtime in a fresh, disposable DSH_HOME. */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as fileTools from '@deepseek-ai/dsh-tool-fs'
import { execFileSync } from 'node:child_process'
import * as bashTool from '@deepseek-ai/dsh-tool-bash'
export const name = 'magi-web-compat-fixture'
export const inject = ['agents', 'tools', 'connection','connection:authentication', 'webServer', 'fs', 'workingDirectory', 'systemPrompt','magi32']
export async function apply(ctx, { workspace }) {
  await mkdir(workspace, { recursive: true })
  const buggy='export function sum(xs){return xs.reduce((a,b)=>a+b)}',fixed='export function sum(xs){return xs.reduce((a,b)=>a+b,0)}'
  await writeFile(join(workspace,'sum.mjs'),buggy)
  await writeFile(join(workspace,'sum.test.mjs'),"import {sum} from './sum.mjs';import assert from 'node:assert/strict';assert.equal(sum([]),0);assert.equal(sum([1,-1]),0)")
  execFileSync('git',['init'],{cwd:workspace,stdio:'ignore'})
  execFileSync('git',['add','sum.mjs','sum.test.mjs'],{cwd:workspace})
  execFileSync('git',['-c','user.name=MAGI fixture','-c','user.email=fixture@example.invalid','commit','-m','synthetic baseline'],{cwd:workspace,stdio:'ignore'})
  let state = { status: 'idle' }, owned
  ctx.effect(()=>ctx.webServer.register({kind:'exact',path:'/magi-compat/code-review',handler:async(req,res)=>{
    const denied=ctx.connection.admit(req).rejection;if(denied!==undefined){res.writeHead(denied);return res.end()}
    try{
      if(req.method!=='POST'||!owned)throw new Error('Synthetic Agent unavailable')
      const engine=ctx.magi32.codeReview,previous=engine.adapter
      if(engine.profiles.legacy.config().llmMode!=='stub')throw new Error('Fixture prohibits real model calls')
      engine.adapter=async()=>({value:{findings:[{file:'sum.mjs',startLine:1,endLine:1,ruleId:'reduce-empty',category:'correctness',severity:'high',title:'Synthetic empty-array defect',description:'Reduce without initializer throws on empty input.',anchor:'xs.reduce((a,b)=>a+b)',symbol:'sum',suggestedFix:'Add initializer zero.'}]}})
      let report;try{report=await engine.run({kind:'files',files:['sum.mjs']},{agent:owned.agent,signal:new AbortController().signal})}finally{engine.adapter=previous}
      const id=report.findingIds[0];await writeFile(join(workspace,'sum.mjs'),fixed)
      const verification=await engine.verify(id,{kind:'files',files:['sum.mjs'],checks:['fixture-targeted','fixture-regression']},{agent:owned.agent,signal:new AbortController().signal})
      res.setHeader('content-type','application/json');res.end(JSON.stringify({reviewId:report.reviewId,findingId:id,verification}))
    }catch(e){res.writeHead(400,{'content-type':'application/json'});res.end(JSON.stringify({error:e.message}))}
  }}))
  ctx.effect(() => () => owned?.dispose())
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/magi-compat/evidence', handler: async (req, res) => {
    const rejection = ctx.connection.admit(req).rejection
    if (rejection !== undefined) { res.writeHead(rejection); return res.end() }
    if (req.method !== 'POST' || !owned) { res.writeHead(405); return res.end() }
    const result = (await ctx.tools.execute({calls:[{type:'tool-call',id:'magi-compat-host-evidence',name:'magi_evidence_create',arguments:JSON.stringify({ packet: { profileId: 'code', sourceRequests: [{ sourceType: 'workspace', filePath: join(workspace, 'approved.txt'), offset: 1, limit: 10 }] } })}],agent: owned.agent, signal: new AbortController().signal})).results[0].result
    res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(result))
  } }))
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/magi-compat/action', handler: async (req, res) => {
    const rejection = ctx.connection.admit(req).rejection
    if (rejection !== undefined) { res.writeHead(rejection); return res.end() }
    res.setHeader('content-type', 'application/json')
    if (req.method === 'POST' && state.status === 'idle') {
      state = { status: 'running' }
      void (async () => {
        try {
          owned = await ctx.agents.create({ sessionId: 'magi-compat-test', meta: { cwd: workspace }, setup: async scope => {
            await scope.plugin(fileTools, { read: true, write: true, edit: true, readImage: false, readLimit: 100, readMaxLineLength: 1000, readMaxBytes: 10000, readStreamMinSize: 10000 })
            await scope.plugin(bashTool,{enableRunInBackground:false,promoteOnTimeout:false})
          } })
          const { agent } = owned
          agent.session.append('turn/start', {})
          const result = (await agent.ctx.tools.execute({calls:[{type:'tool-call',id:'magi-compat-write',name:'write',arguments:JSON.stringify({ file_path: join(workspace, 'approved.txt'), content: 'MAGI native approval compatibility' })}],agent, signal: new AbortController().signal})).results[0].result
          state = { status: result.isError ? 'blocked' : 'executed', result, file: await readFile(join(workspace, 'approved.txt'), 'utf8').catch(() => null), approvalEvents: Array.from({ length: agent.session.seq }, (_, i) => agent.session.eventAt(i)).filter(e => e?.type.startsWith('approval/')) }
        } catch (e) { state = { status: 'failed', error: e.stack } }
      })()
    }
    res.end(JSON.stringify(state))
  } }))
}
