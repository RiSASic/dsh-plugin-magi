import { DocumentStore, digest, privacyCheck, automationPolicy, bridgeTask, formedCandidate } from '../../lib/component-sdk.js'
/** Programmatic review scheduling at rc.3 turn-stop and tool pre-execute boundaries. */
import { randomUUID } from 'node:crypto'
import { createUserMessage } from '@deepseek-ai/dsh-llm'



export { automationPolicy, DEFAULT_AUTOMATION } from '../../lib/component-sdk.js'

export { bridgeTask, classifyTask } from '../../lib/component-sdk.js'
export class AgentBridge {
 constructor({ctx,dir,runner,policy,store,configurationVersion=()=>0,budgetLimits=()=>({maxTokens:200000})}){Object.assign(this,{ctx,runner,policy,store,configurationVersion,budgetLimits});this.doc=new DocumentStore(dir,'agent-bridge.json',{schemaVersion:1,revision:0,tasks:{},recent:[]});this.manualPending=new Map();this.manualReviews=new Map();this.internal=new Set();this.pending=new Map();this.admissions=new WeakMap();this.delivered=new Map();this.disposers=[];this.controllers=new Set();this.stopped=false;this.last={reason:'not_observed'};this.generation=randomUUID()}
 async init(){await this.doc.init();return this}
 status(){return{installed:!this.stopped,last:this.last,recent:this.doc.snapshot().recent.slice(-12),coverage:{turnStopping:true,toolPreExecute:true,finalGuard:true,preRender:false,planFormedEvent:false,subagents:'in-process hooks; external providers not guaranteed'},executionAuthorized:false}}
 observe(task,reason,extra={}){this.last={time:new Date().toISOString(),taskId:task?.id,reason,...extra}}
 current(){return this.policy.snapshot()}
 key(task,policy){return digest({task:task.id,candidate:task.candidate.trim().replace(/\s+/g,' '),scope:task.classification.scope,policy:policy.sha256,config:[this.store?.state?.revision??0,this.configurationVersion()],generation:this.generation})}
 cached(task,policy){const value=this.manualReviews.get(this.key(task,policy))??this.doc.state.tasks[task.id]?.reviews[this.key(task,policy)];return value&&Date.now()<value.expiresAt?value:null}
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
  await this.manualPending.get(task.id)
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
 async observeManual(task,exec,result){
  try{
   if(result.isError||exec.name!=='magi_review_proposal'||!this.internal.has(this.ctx.tools.get(exec.name,exec.agent))||!task)return
   const id=result.value?.vote_id;if(typeof id!=='string')return
   const record=await this.runner.lookupVote(id)
   if(this.stopped||!record||record.sessionId!==task.sessionId||record.taskId!==task.reviewTaskId)return
   let submitted;try{submitted=JSON.parse(record.context)}catch{return}
   const candidate=typeof exec.arguments?.candidate==='string'?exec.arguments.candidate.trim():null
   if(!candidate||submitted.candidate!==candidate)return // Never accept a stale ReviewService result for another proposal.
   const policy=this.current();if(record.policyHash!==policy.sha256||record.settingsRevision!==this.store.state?.revision)return
   const reviewTask={...task,candidate},key=this.key(reviewTask,policy)
   const eligible=record.authorizationEligible===true&&record.verdict==='APPROVE'&&record.opinions?.length===3&&record.opinions.every(o=>o.validVote&&o.stance==='approve')&&record.policyHash===policy.sha256&&record.settingsRevision===this.store.state?.revision
   const receipt={key,taskId:task.id,candidateHash:digest(candidate),reason:'agent_requested',voteId:id,eligible,verdict:record.verdict,coreStatus:record.coreStatus,expiresAt:Date.now()+automationPolicy(policy).ttlMs,executionAuthorized:false}
   // Suppress a redundant advisory review of the Agent's summary. Protected tools only reuse the exact candidate key below.
   this.delivered.set(task.id,key)
   const votes=record.initialOpinions??record.opinions
   const charge=record.protocol==='independent'&&votes?.length===3&&votes.every(o=>Number.isFinite(o.tokens?.totalTokens))?votes.reduce((n,o)=>n+o.tokens.totalTokens,0):Number.isFinite(record.deliberationTrace?.usage?.reservedTokens)?record.deliberationTrace.usage.reservedTokens:policy.maxTokensPerTask
   await this.doc.update(undefined,s=>{const t=s.tasks[task.id]??={reviews:{},count:0,reservedTokens:0};if(!t.reviews[key]){t.count++;t.reservedTokens+=charge}t.reviews[key]=receipt})
   this.manualReviews.set(key,receipt);this.observe(task,'agent_requested',{voteId:id,state:'reviewed'})
  }catch{this.observe(task,'manual_review_receipt_unavailable')}
 }
 async turnStopping({agent,signal}){
  const task=bridgeTask(agent);let policy
  try{if(task)await this.manualPending.get(task.id);policy=this.current();const d=this.decision(task,policy)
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
  this.disposers.push(this.ctx.on('tools/result',(exec,result)=>{
    if(exec.name!=='magi_review_proposal')return
    const task=bridgeTask(exec.agent);if(!task)return
    const pending=this.observeManual(task,exec,result);this.manualPending.set(task.id,pending);void pending.finally(()=>{if(this.manualPending.get(task.id)===pending)this.manualPending.delete(task.id)})
  }))
  this.disposers.push(this.ctx.on('agent/turn-stopping',p=>this.turnStopping(p)))
  this.disposers.push(this.ctx.on('tools/pre-execute',(exec,next)=>this.pre(exec,next)))
  this.disposers.push(this.ctx.tools.guard(exec=>this.guard(exec)))
  return this
 }
 dispose(){this.stopped=true;for(const c of this.controllers)c.abort();for(const d of this.disposers.splice(0).reverse())d();this.delivered.clear();this.manualReviews.clear();return Promise.allSettled([...this.pending.values(),...this.manualPending.values()])}
}
