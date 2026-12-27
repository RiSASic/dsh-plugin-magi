import {randomUUID} from 'node:crypto'
/** TEST ONLY: native lifecycle control in an isolated Host, authenticated by that Host. */
import {defineTool} from '@deepseek-ai/dsh-tools'
import {mkdir} from 'node:fs/promises'
import {join} from 'node:path'
export const name='magi-component-fixture'
export const inject=['magiCore','webServer','connection','connection:authentication','tools','agents','loader']
export function apply(ctx){
 const core=ctx.magiCore,initialCore=core;let owned,bodies=0
 ctx.tools.register(defineTool({name:'component_unrelated',description:'Synthetic unrelated plugin tool',parameters:{},output:{schema:{type:'json'},render:(_a,v)=>[{type:'text',text:JSON.stringify(v)}]},execute:()=>({unrelated:true})}))
 ctx.tools.register(defineTool({name:'component_sentinel',description:'Synthetic guarded operation',parameters:{},output:{schema:{type:'json'},render:(_a,v)=>[{type:'text',text:JSON.stringify(v)}]},execute:()=>({bodies:++bodies})}))
 ctx.effect(()=>()=>owned?.dispose())
 const state=()=>({api:core.apiVersion,version:core.version,components:core.components(),codeTool:!!ctx.tools.get('magi_code_review'),sameCore:ctx.magiCore===initialCore,bodies,entries:[...ctx.loader.entries()].filter(e=>String(e.options.id).startsWith('magi')).map(e=>({id:e.options.id,name:e.options.name,disabled:e.disabled,status:e.fiber?.status}))})
 ctx.effect(()=>ctx.webServer.register({kind:'exact',path:'/magi-component-fixture',handler:async(req,res)=>{
  const rejected=ctx.connection.admit(req).rejection;if(rejected!==undefined){res.writeHead(rejected);return res.end()}
  try{
   if(req.method==='GET'){res.setHeader('content-type','application/json');return res.end(JSON.stringify(state()))}
   let raw='';for await(const chunk of req)raw+=chunk;const input=JSON.parse(raw)
   if(input.component){const entry=[...ctx.loader.entries()].find(e=>e.options.id==='magi-'+input.component);if(!entry)throw new Error('Entry not found');await entry.update({disabled:!input.enabled});if(input.enabled)await entry.fiber?.await();res.setHeader('content-type','application/json');return res.end(JSON.stringify(state()))}
   if(input.tool){
    const workspace=join(process.env.HOME,'component-workspace');await mkdir(workspace,{recursive:true});owned??=await ctx.agents.create({sessionId:'component-agent-'+randomUUID(),meta:{cwd:workspace}})
    const r=(await ctx.tools.execute({calls:[{type:'tool-call',id:'component-'+Date.now(),name:input.tool,arguments:JSON.stringify(input.args??{})}],agent:owned.agent,signal:new AbortController().signal})).results[0].result
    res.setHeader('content-type','application/json');return res.end(JSON.stringify({...r,bodies}))
   }
   res.setHeader('content-type','application/json');res.end(JSON.stringify(state()))
  }catch(error){res.writeHead(500,{'content-type':'application/json'});res.end(JSON.stringify({error:error.message}))}
 }}))
}
