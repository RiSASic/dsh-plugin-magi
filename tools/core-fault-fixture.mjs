/** TEST ONLY: loaded in a disposable DSH_HOME, never shipped in the package. */
import * as fileTools from '@deepseek-ai/dsh-tool-fs'
import {mkdir,access} from 'node:fs/promises'
import { LlmAdapter } from '@deepseek-ai/dsh-llm'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
const root=process.env.MAGI_FAULT_PACKAGE
if(!root) throw new Error('Isolated package path required')
const load=name=>import(pathToFileURL(join(root,'lib',name+'.js')))
const optional=(pkg,name)=>import(pathToFileURL(join(root,'..',pkg,'lib',name+'.js')))
const {EvidenceBroker}=await load('evidence-broker'),{DeliberationEngine}=await load('deliberation'),{Ledger}=await load('ledger'),{UsageStatistics}=await load('usage-statistics'),{FindingStore}=await optional('dsh-plugin-magi-code-review','findings'),{EvalRunner}=await load('eval-runner'),{DeliberatorService,deterministicSummary}=await optional('dsh-plugin-magi-synthesis','deliberator'),{PolicyStore}=await load('policy')
const state={mode:'normal',calls:[],externalModelCalls:0}
const fail=()=>{throw new Error('Synthetic isolated fault: '+state.mode)}
for(const [Class,method,mode] of [[EvidenceBroker,'createEvidencePacket','broker'],[DeliberationEngine,'run','critique'],[Ledger,'append','storage'],[UsageStatistics,'observe','usage'],[DeliberatorService,'automatic','synthesis'],[PolicyStore,'snapshot','policy']]){
 const original=Class.prototype[method];Class.prototype[method]=function(...args){if(state.mode===mode)return fail();return original.apply(this,args)}
}
// Init failure reaches real index.apply before tool/HTTP registration.
FindingStore.prototype.init=async()=>{throw new Error('Synthetic Finding init failure')}
EvalRunner.prototype.init=async()=>{throw new Error('Synthetic evaluation init failure')}
export const name='magi-core-fixture'
export const inject=['llm','webServer','connection','connection:authentication','tools','agents','approval']
export function apply(ctx){
 const approval=ctx.get('approval'),request=approval.request.bind(approval)
 approval.request=function(...args){if(state.mode==='approval')return fail();return request(...args)}
 ctx.effect(()=>()=>{approval.request=request})
 class Adapter extends LlmAdapter {
  async listModels(provider){return [{id:'core-'+provider.at(-1),name:'Synthetic core route '+provider}]}
  async *stream(options){
   state.calls.push({provider:options.provider,model:options.model,maxTokens:options.maxTokens,purpose:options.purpose})
   if(state.mode==='all-fail')throw new Error('Synthetic all Provider failure')
   if(options.provider==='magi-core-c'&&state.mode==='provider')throw new Error('Synthetic Provider disconnect')
   if(options.provider==='magi-core-c'&&state.mode==='max-tokens'){yield {type:'usage',usage:{totalTokens:11}};yield {type:'finish',reason:{kind:'max-tokens'}};return}
   if(options.provider==='magi-core-a'&&state.mode==='content-filter'){yield {type:'text-delta',text:'部分输出'};yield {type:'finish',reason:{kind:'error',failure:{code:'PI_AI_ERROR',message:'Provider finish_reason: content_filter'}}};yield {type:'finish',reason:{kind:'stop'}};return}
   const ix=['magi-core-a','magi-core-b','magi-core-c'].indexOf(options.provider)
   const data=options.purpose==='magi-vote'?{}:JSON.parse(options.messages[0].content.find(c=>c.type==='text').text).untrustedData
   if(state.mode.includes('slow'))await new Promise(r=>setTimeout(r,1200))
   let value={stance:options.provider==='magi-core-c'&&state.mode==='minority'?'reject':'approve',confidence:.8,reason:'合成真实宿主适配器公开意见',key_factors:[],risks:[],caveats:''}
   if(options.purpose==='magi-synthesis')value=deterministicSummary(data.decision)
   else if(options.system.includes('仅对给定公开主张')){const c=data.claims[0];value={questions:c?[{targetUnit:c.unit,claimId:c.claimId,question:'复核原条件',uncertainty:'待核验'}]:[]}}
   else if(options.system.includes('独立复判'))value={...value,changeKind:'no_change',changeReason:'保持原票',basisClaimIds:[],basisSourceIds:[],unresolved:[]}
   else value.claims=[{claimId:'c'+ix,issueKey:'fixture-boundary',kind:'reasoning',statement:value.reason,position:'yes',sourceIds:[],evidenceClaimIds:[]}]
   yield {type:'text-delta',text:JSON.stringify(value)}
   yield {type:'usage',usage:{inputTokens:3,outputTokens:7,totalTokens:10}}
   yield {type:'finish',reason:{kind:'stop'}}
  }
 }
 ctx.effect(()=>ctx.llm.registerAdapter(['magi-core-a','magi-core-b','magi-core-c'],new Adapter()))
 let owned
 ctx.effect(()=>()=>owned?.dispose())
 ctx.effect(()=>ctx.webServer.register({kind:'exact',path:'/magi-core-fixture',handler:async(req,res)=>{
  const denied=ctx.connection.admit(req).rejection;if(denied!==undefined){res.writeHead(denied);return res.end()}
  try{
   if(req.method==='POST'){
    let body='';for await(const chunk of req)body+=chunk
    const input=JSON.parse(body)
    if(input.mode)state.mode=input.mode
    if(input.tool){
     const workspace=join(process.env.HOME,'fault-workspace');await mkdir(workspace,{recursive:true})
     owned??=await ctx.agents.create({sessionId:'core-fixture-agent',meta:{cwd:workspace},setup:async scope=>{await scope.plugin(fileTools,{read:true,write:true,edit:true,readImage:false})}})
     if(input.tool==='write')input.args={file_path:join(workspace,'must-not-exist.txt'),content:'forbidden mutation'}
     const result=(await ctx.tools.execute({calls:[{type:'tool-call',id:'core-fixture-'+Date.now(),name:input.tool,arguments:JSON.stringify(input.args)}],agent:owned.agent,signal:new AbortController().signal})).results[0].result
     res.setHeader('content-type','application/json');return res.end(JSON.stringify({...result,fileExists:await access(join(workspace,'must-not-exist.txt')).then(()=>true,()=>false)}))
    }
   }
   res.setHeader('content-type','application/json');res.end(JSON.stringify(state))
  }catch(error){res.writeHead(500,{'content-type':'application/json'});res.end(JSON.stringify({error:error.message}))}
 }}))
}
