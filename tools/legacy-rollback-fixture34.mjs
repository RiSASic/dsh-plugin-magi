/** TEST ONLY: native vote after the complete isolated Suite rolls back to stable 3.3. */
import {mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
export const name='magi-legacy-rollback-fixture'
export const inject=['webServer','connection','tools','agents']
export function apply(ctx){
 let owned
 ctx.effect(()=>()=>owned?.dispose())
 ctx.effect(()=>ctx.webServer.register({kind:'exact',path:'/magi-legacy-rollback',handler:async(req,res)=>{
  const denied=ctx.connection.requestRejection(req);if(denied!==undefined){res.writeHead(denied);return res.end()}
  try{const workspace=join(process.env.HOME,'legacy-workspace');await mkdir(workspace,{recursive:true});owned??=await ctx.agents.create({sessionId:'legacy-'+randomUUID(),meta:{cwd:workspace}})
   const result=await ctx.tools.execute({name:'magi_vote',arguments:{voteId:'magi-stable33-rollback',question:'回滚后整理公开笔记是否可行？',protocol:'independent'},agent:owned.agent,signal:new AbortController().signal,callId:'legacy-native'})
   res.setHeader('content-type','application/json');res.end(JSON.stringify(result))
  }catch(error){res.writeHead(500,{'content-type':'application/json'});res.end(JSON.stringify({error:error.message}))}
 }}))
}
