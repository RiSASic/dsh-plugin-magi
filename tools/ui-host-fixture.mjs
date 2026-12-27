/** Isolated UI acceptance fixture. No production loading. */
import {randomUUID} from 'node:crypto'
export const name='magi-ui-fixture'
export const inject=['webServer','connection','connection:authentication','pluginManager','loader','tools','agents']
export function apply(ctx){
 let owned
 ctx.effect(()=>()=>owned?.dispose())
 ctx.effect(()=>ctx.webServer.register({kind:'exact',path:'/magi-ui-fixture',handler:async(req,res)=>{
  const denial=ctx.connection.admit(req).rejection;if(denial!==undefined){res.writeHead(denial);return res.end()}
  try{
   let input={};if(req.method==='POST'){let data='';for await(const c of req)data+=c;input=JSON.parse(data)}
   if(input.bundle)await ctx.pluginManager.setBundleEnabled(input.bundle,input.enabled)
   if(input.row){const plugins=await ctx.pluginManager.listPlugins();const actual=plugins.find(p=>p.patchId===input.row);if(!actual)throw Error('Addressable row missing');await ctx.pluginManager.setPluginEnabled(actual.entryId,input.enabled)}
   if(input.vote){owned??=await ctx.agents.create({sessionId:'ui-acceptance-'+randomUUID(),meta:{cwd:process.env.HOME}});const result=(await ctx.tools.execute({calls:[{type:'tool-call',id:randomUUID(),name:'magi_vote',arguments:JSON.stringify({question:'将公开测试笔记按日期整理是否可行？',protocol:'independent'})}],agent:owned.agent,signal:new AbortController().signal})).results[0].result;res.setHeader('content-type','application/json');return res.end(JSON.stringify(result))}
   const core=ctx.get('magiCore');res.setHeader('content-type','application/json');res.end(JSON.stringify({bundles:await ctx.pluginManager.listBundles(),plugins:await ctx.pluginManager.listPlugins(),coreAvailable:!!core,components:core?.components()??[],tools:['magi_vote','magi_code_review'].map(name=>({name,available:!!ctx.tools.get(name)}))}))
  }catch(error){res.writeHead(500,{'content-type':'application/json'});res.end(JSON.stringify({error:error.message}))}
 }}))
}
