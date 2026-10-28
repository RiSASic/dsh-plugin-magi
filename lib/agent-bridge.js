/** Programmatic review scheduling at rc.3 turn-stop and tool pre-execute boundaries. */
import { randomUUID } from 'node:crypto'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { DocumentStore, digest } from './v3-state.js'
import { privacyCheck } from './policy.js'
import { automationPolicy } from './agent-bridge-policy.js'
export { automationPolicy, DEFAULT_AUTOMATION } from './agent-bridge-policy.js'
export function classifyTask(text){
 if(/(?:请|使用|用|让|交给|召集|请求|please|use|ask)[\s\S]{0,40}MAGI[\s\S]{0,30}(?:审议|表决|review|vote)|MAGI\s*(?:审议|表决|review|vote)/i.test(text))return{level:1,reason:'user_explicit',scope:'explicit'}
 if(/(?:科研|研究|实验|research|experiment)[\s\S]{0,80}(?:重要|关键|方案|假说|路线|hypothesis|proposal|plan)|(?:重要|关键)[\s\S]{0,30}(?:科研|实验|research)/i.test(text))return{level:1,reason:'critical_plan',scope:'research'}
 if(/(?:重大|重要|核心|critical|major)[\s\S]{0,40}(?:架构|重构|迁移|architecture|refactor|migration)/i.test(text))return{level:1,reason:'critical_plan',scope:'architecture'}
 return{level:0,reason:'ordinary_task',scope:'normal'}
}
const textOf=message=>(message?.content??[]).filter(b=>b.type==='text').map(b=>b.text).join('\n')
export function bridgeTask(agent){
 const session=agent?.session;if(!session?.snapshotEvents)return null
 const events=session.snapshotEvents();let start=-1
 for(let i=events.length-1;i>=0;i--)if(events[i].type==='turn/start'){start=i;break}
 if(start<0)return null
 const own=events.slice(start),users=own.filter(e=>e.type==='user/message'&&!['dsh-plugin-magi-bridge','runtime-context'].includes(e.data?.source?.kind))
 const user=users.map(e=>textOf(e.data)).join('\n')
 const messages=own.filter(e=>e.type==='assistant/message'),latest=messages.at(-1)
 const candidate=textOf(latest?.data?.message)
 return {id:digest([session.id,events[start].seq??start]),sessionId:String(session.id),user,candidate,classification:classifyTask(user)}
}
export function formedCandidate(task){return !!task?.candidate&&task.candidate.length>=80&&(task.classification.reason==='user_explicit'||/(?:候选|方案|计划|proposal|candidate|plan|步骤|迁移|实验)/i.test(task.candidate))}
export class AgentBridge {
 constructor({ctx,dir,runner,policy,store,configurationVersion=()=>0,budgetLimits=()=>({maxTokens:200000})}){Object.assign(this,{ctx,runner,policy,store,configurationVersion,budgetLimits});this.doc=new DocumentStore(dir,'agent-bridge.json',{schemaVersion:1,revision:0,tasks:{},recent:[]});this.internal=new Set();this.pending=new Map();this.admissions=new WeakMap();this.delivered=new Map();this.disposers=[];this.controllers=new Set();this.stopped=false;this.last={reason:'not_observed'};this.generation=randomUUID()}
 async init(){await this.doc.init();return this}
 status(){return{installed:!this.stopped,last:this.last,recent:this.doc.snapshot().recent.slice(-12),coverage:{turnStopping:true,toolPreExecute:true,finalGuard:true,preRender:false,planFormedEvent:false,subagents:'in-process hooks; external providers not guaranteed'},executionAuthorized:false}}
 observe(task,reason,extra={}){this.last={time:new Date().toISOString(),taskId:task?.id,reason,...extra}}
 current(){return this.policy.snapshot()}
 key(task,policy){return digest({task:task.id,candidate:task.candidate.trim().replace(/\s+/g,' '),scope:task.classification.scope,policy:policy.sha256,config:[this.store?.state?.revision??0,this.configurationVersion()],generation:this.generation})}
 cached(task,policy){const value=this.doc.state.tasks[task.id]?.reviews[this.key(task,policy)];return value&&Date.now()<value.expiresAt?value:null}
 required(exec,task,policy){const p=automationPolicy(policy);return p.mode!=='off'&&(p.protectedTools.includes(exec.name)||p.mode==='required'&&task?.classification.level===1&&(task.classification.reason==='user_explicit'||p.scopes.includes(task.classification.scope))&&!p.excludedTools.includes(exec.name))}
 decision(task,policy,protectedAction=false){
  const p=automationPolicy(policy)
  if(p.mode==='off')return{run:false,reason:'disabled'}
  if(!task)return{run:false,reason:'host_task_identity_unavailable'}
  if(!formedCandidate(task))return{run:false,reason:'candidate_not_formed'}
  if(!protectedAction&&task.classification.level===0)return{run:false,reason:'ordinary_task'}
  if(!protectedAction&&task.classification.reason!=='user_explicit'&&!p.scopes.includes(task.classification.scope))return{run:false,reason:'scope_excluded'}
  if(p.mode==='suggest'&&task.classification.reason!=='user_explicit'&&!protectedAction)return{run:false,reason:'suggested_review'}
  return{run:true,reason:protectedAction?'protected_action':task.classification.reason}
 }
 async review(task,policy,reason,signal){
  const key=this.key(task,policy),existing=this.cached(task,policy)
  if(existing)return{...existing,cached:true}
  if(this.pending.has(key))return this.pending.get(key)
  const run=(async()=>{
   privacyCheck({question:task.user,candidate:task.candidate})
   const controller=new AbortController();this.controllers.add(controller)
   const onAbort=()=>controller.abort(signal?.reason);if(signal?.aborted)onAbort();else signal?.addEventListener('abort',onAbort,{once:true})
   const timer=setTimeout(()=>controller.abort(),policy.timeoutMs)
   try{
    const reserve=Math.min(this.budgetLimits().maxTokens,Math.floor(policy.maxTokensPerTask/Math.max(1,policy.maxAutoReviewsPerTask)))
    await this.doc.update(undefined,s=>{const t=s.tasks[task.id]??={reviews:{},count:0,reservedTokens:0};if(t.count>=policy.maxAutoReviewsPerTask||t.reservedTokens+reserve>policy.maxTokensPerTask)throw Object.assign(new Error('自动审议调用/Token预算已耗尽'),{code:'BRIDGE_BUDGET'});t.count++;t.reservedTokens+=reserve})
    this.observe(task,reason,{state:'running',candidateHash:digest(task.candidate)})
    let result,error
    try{result=await this.runner.runVote({voteId:'magi-bridge-'+key.slice(0,40),question:'审议已形成、尚未执行的候选方案。目标：'+task.user.slice(0,3000),context:task.candidate,criticality:'critical',label:'Agent automatic proposal review',deliberationBudget:{maxTokens:reserve}},{sessionId:task.sessionId,taskId:task.id,signal:controller.signal})}catch(e){error=e;result=e.result}
    const eligible=!error&&result?.coreStatus==='complete'&&result?.authorizationEligible===true&&result?.verdict==='APPROVE'
    const review={key,taskId:task.id,candidateHash:digest(task.candidate),reason,voteId:result?.key,eligible,verdict:result?.verdict??'INCOMPLETE',coreStatus:result?.coreStatus??'failed',code:error?.code??null,expiresAt:Date.now()+automationPolicy(policy).ttlMs,executionAuthorized:false}
    await this.doc.update(undefined,s=>{s.tasks[task.id].reviews[key]=review;s.recent.push({...review,time:new Date().toISOString()});s.recent=s.recent.slice(-50)})
    this.observe(task,reason,{state:'reviewed',voteId:review.voteId,verdict:review.verdict});return{...review,result}
   }finally{clearTimeout(timer);signal?.removeEventListener('abort',onAbort);this.controllers.delete(controller)}
  })()
  this.pending.set(key,run);try{return await run}finally{this.pending.delete(key)}
 }
 feedback(agent,review){
  const opinions=review.result?.opinions?.map(o=>({unit:o.unit,stance:o.stance,reason:o.reason,errorKey:o.errorKey}))
  agent.steer(createUserMessage({content:[{type:'text',text:'MAGI 自动审议结果（模型意见，不授予执行权限；无需重复审议同一候选）：'+JSON.stringify({...review,result:undefined,opinions})}],source:{kind:'dsh-plugin-magi-bridge'}}))
 }
 async turnStopping({agent,signal}){
  const task=bridgeTask(agent);let policy
  try{policy=this.current();const d=this.decision(task,policy)
   if(!d.run){this.observe(task,d.reason);if((task?.classification.reason==='user_explicit'||d.reason==='suggested_review')&&!this.delivered.has(task.id)){this.delivered.set(task.id,'blocked');this.feedback(agent,{reason:d.reason,verdict:d.reason==='suggested_review'?'SUGGESTED':'INCOMPLETE',note:d.reason==='suggested_review'?'建议审议具体候选；尚未调用模型。':'未满足自动召集条件；请检查设置或提交具体候选。',executionAuthorized:false})}return}
   const delivered=this.delivered.get(task.id)
   if(delivered&& !/(?:修订方案|替代方案|修改后的方案|revised plan|alternative proposal)/i.test(task.candidate)){this.observe(task,'result_already_delivered');return}
   if(this.cached(task,policy)){this.observe(task,'candidate_cached');return}
   const review=await this.review(task,policy,d.reason,signal)
   if(this.stopped)return
   if(this.delivered.get(task.id)!==review.key){this.delivered.set(task.id,review.key);this.feedback(agent,review)}
  }catch(error){this.observe(task,error?.code??'review_unavailable');if(task&&!this.delivered.has(task.id)&&!this.stopped){this.delivered.set(task.id,'failed');this.feedback(agent,{reason:error?.code??'review_unavailable',verdict:'INCOMPLETE',executionAuthorized:false})}}
 }
 async pre(exec,next){
  if(this.internal.has(this.ctx.tools.get(exec.name,exec.agent))&&!(exec.name==='magi_personas'&&exec.arguments?.action==='export'))return next()
  const task=bridgeTask(exec.agent);let policy,required=false
  try{policy=this.current();required=this.required(exec,task,policy);const p=automationPolicy(policy)
   if(p.mode==='off')return next()
   if(!required&&p.excludedTools.includes(exec.name)){this.observe(task,'read_only_excluded');return next()}
   const decision=this.decision(task,policy,required)
   if(!decision.run){this.observe(task,decision.reason);return required?{kind:'deny',reason:'MAGI 强制审议前置未满足：'+decision.reason}:next()}
   const review=await this.review(task,policy,decision.reason,exec.signal)
   if(this.stopped)return{kind:'deny',reason:'MAGI Bridge 已停用，当前审议未完成'}
   if(required&&!review.eligible)return{kind:'deny',reason:'MAGI 强制审议未通过或未完整完成：'+review.verdict}
   if(required)this.admissions.set(exec,{key:review.key,expiresAt:review.expiresAt})
   if(!review.cached&&!this.delivered.has(task.id)){this.delivered.set(task.id,review.key);this.feedback(exec.agent,review)}
   return next() // Always delegate native permissions, Auto review and remaining policies.
  }catch(error){this.observe(task,error?.code??'review_unavailable');return required||!policy?{kind:'deny',reason:'MAGI 强制审议不可用，执行已阻断'}:next()}
 }
 guard(exec){
  if(this.internal.has(this.ctx.tools.get(exec.name,exec.agent))&&!(exec.name==='magi_personas'&&exec.arguments?.action==='export'))return
  try{const task=bridgeTask(exec.agent),p=this.current();if(!this.required(exec,task,p))return;const a=this.admissions.get(exec);if(this.stopped||!a||a.key!==this.key(task,p)||a.expiresAt<=Date.now())return'MAGI 强制审议证明缺失或已失效；不授予执行权限'}catch{return'MAGI 审议策略不可用'}
 }
 install(){
  for(const name of ['magi_vote','magi_history','magi_personas','magi_review_proposal','magi_review_action','magi_profiles_list','magi_profiles_get','magi_policy_status']){const tool=this.ctx.tools.get(name);if(tool)this.internal.add(tool)}
  this.disposers.push(this.ctx.on('agent/turn-stopping',p=>this.turnStopping(p)))
  this.disposers.push(this.ctx.on('tools/pre-execute',(exec,next)=>this.pre(exec,next)))
  this.disposers.push(this.ctx.tools.guard(exec=>this.guard(exec)))
  return this
 }
 dispose(){this.stopped=true;for(const c of this.controllers)c.abort();for(const d of this.disposers.splice(0).reverse())d();this.delivered.clear()}
}
