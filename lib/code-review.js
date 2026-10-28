import { resolveOutputLanguage, outputLanguageInstruction } from './language.js'
import { resolveProtocol } from './settings32.js'
import { randomUUID } from 'node:crypto'
import { PERSONAS } from './personas.js'
import { routeFor } from './routes.js'
import { DocumentStore, digest, text } from './v3-state.js'
import { modelJson, TaskBudget } from './model-json.js'
import { locateFinding, exportFindings } from './findings.js'
import { privacyCheck } from './policy.js'
import { friendlyError } from './errors.js'
import { actor } from './review.js'
const roles=['正确性、边界、测试和可验证性能','安全、稳定性、数据损害和回滚','隐藏假设、复杂度与更简单实现']
const clone=structuredClone
const fileIdentity=s=>digest(s.files.map(f=>({file:f.file,sha256:f.sha256,startLine:f.startLine,endLine:f.endLine})))
export function builtinCondition(ruleId,file,finding){
 if(ruleId!=='reduce-empty')return{status:'unknown',reason:'没有该规则的可信原始错误检查器'}
 // Deliberately narrow recognizer; ambiguous code stays unverified.
 const symbol=finding?.symbol;if(!symbol||! /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(symbol))return{status:'unknown',reason:'缺少可稳定定位的函数符号'}
 const blocks=[...file.content.matchAll(new RegExp('function\\s+'+symbol.replace(/[$]/g,'\\$')+'\\s*\\([^)]*\\)\\s*\\{([^{}]*)\\}','g'))];if(blocks.length!==1)return{status:'unknown',reason:'函数移动/重构后无法唯一定位'}
 const block=blocks[0],startLine=file.startLine+file.content.slice(0,block.index).split('\n').length-1,location={startLine,endLine:startLine+block[0].split('\n').length-1};const body=block[1];if((body.match(/\.reduce\s*\(/g)??[]).length!==1)return{status:'unknown',reason:'多处reduce需要人工确认原始缺陷条件'}
 if(/\.reduce\(\s*\([^)]*\)\s*=>[^\n;]*,\s*0\s*\)/.test(body))return{status:'absent',location,method:'reduce-zero-initializer-v1',limitations:['仅支持简单单行箭头函数；仍需针对性与回归测试']}
 if(/\.reduce\(\s*\([^)]*\)\s*=>[^,\n;]*\)/.test(body))return{status:'present',location,method:'reduce-missing-initializer-v1'}
 return{status:'unknown',reason:'不能确定重构后的原始错误条件'}
}
export class CodeReviewEngine{
 constructor({dir,ctx,profiles,preferences,broker,findings,deliberation,collect,checks,conditionCheck=builtinCondition,adapter,usage,bus,pricing,languagePreferences}){Object.assign(this,{ctx,profiles,preferences,broker,findings,deliberation,collect,checks,conditionCheck,adapter,usage,bus,pricing,languagePreferences});this.doc=new DocumentStore(dir,'code-reviews.json',{schemaVersion:1,revision:0,reviews:{}},s=>{if(s.schemaVersion!==1)throw new Error('审查版本不支持')});this.controllers=new Map()}
 async init(){await this.doc.init();for(const r of Object.values(this.doc.state.reviews))if(r.status==='running'){r.status='interrupted';await this.persist(r)}return this}
 settings(){return clone(typeof this.preferences==='function'?this.preferences():this.preferences)}
 async persist(r){const copy=clone(r);await this.doc.update(undefined,s=>{s.reviews[copy.reviewId]=copy})}
 list(){return Object.values(this.doc.snapshot().reviews).map(r=>({reviewId:r.reviewId,status:r.status,commit:r.snapshot?.commit,repositoryId:r.snapshot?.repositoryId,createdAt:r.createdAt,findingIds:r.findingIds,mode:r.mode}))}
 get(id){return this.doc.snapshot().reviews[id]??null}
 cancel(id){const c=this.controllers.get(id);if(!c)throw new Error('审查不存在或已结束');c.abort();return{reviewId:id,status:'cancelling'}}
 dispose(){for(const c of this.controllers.values())c.abort()}
 async cleanup(ids){if(!Array.isArray(ids)||ids.length>100)throw new Error('清理范围无效');return this.doc.update(undefined,s=>{for(const id of ids){if(this.controllers.has(id))throw new Error('不能清理运行中审查');delete s.reviews[id]}return{removed:ids}})}
 async start(input,exec){const reviewId='review-'+randomUUID(),controller=new AbortController();this.controllers.set(reviewId,controller);const cancelled=()=>controller.abort();exec?.signal?.addEventListener('abort',cancelled,{once:true});const task=this.run(input,{...exec,signal:controller.signal},reviewId).finally(()=>{this.controllers.delete(reviewId);exec?.signal?.removeEventListener('abort',cancelled)});task.catch(()=>{});return{reviewId,done:task}}
 async run(input,exec,reviewId='review-'+randomUUID()){
  const outputLanguage=this.languagePreferences?resolveOutputLanguage(this.languagePreferences(),input.question??'',input.uiLanguage):undefined
  const prefs=this.settings(),cfg=prefs.codeReview;if(!cfg.enabled)throw new Error('Finding系统尚未启用')
  input={...input,kind:input.kind??cfg.scope};if(!['files','diff','commit_range','patch'].includes(input.kind)||input.protocol&&!['independent','selective_critique','full_critique'].includes(input.protocol))throw new Error('审查范围/协议无效')
  if(this.list().length>=cfg.maxStoredReviews)throw new Error('已达审查保留上限，请先导出并显式清理旧审查')
  if(!this.collect)throw new Error('没有宿主授权代码采集器')
  const r={schemaVersion:1,reviewId,createdAt:new Date().toISOString(),status:'running',findingIds:[],leads:[],unitReviews:[],mode:'unknown'};await this.persist(r)
  const controller=new AbortController(),relay=()=>controller.abort();exec?.signal?.addEventListener('abort',relay,{once:true});if(exec?.signal?.aborted)controller.abort();const timer=setTimeout(()=>controller.abort('timeout'),prefs.deliberation.timeoutMs);this.controllers.set(reviewId,controller)
  try{
   if(controller.signal.aborted)throw new Error('审查已取消')
   const snapshot=await this.timed(this.collect(input,{exec,signal:controller.signal,settings:cfg}),controller.signal);privacyCheck(snapshot)
   if(!snapshot.repositoryId||!snapshot.commit||!Array.isArray(snapshot.files)||!snapshot.files.length||snapshot.files.length>cfg.maxFiles)throw new Error('代码快照契约无效')
   for(const f of snapshot.files){if(f.sha256!==digest(f.content)||!Number.isInteger(f.startLine)||f.endLine!==f.startLine+f.content.split('\n').length-1)throw new Error('代码快照哈希/行窗口不匹配')}
   if(Buffer.byteLength(JSON.stringify(snapshot))>cfg.maxBytes*2)throw new Error('代码快照过大')
   r.snapshot=clone(snapshot);r.snapshotHash=digest(snapshot)
   const scene=await this.profiles.snapshot({profileId:'code',legacy:false},exec?.agent?.session?.id),routes=PERSONAS.map(p=>scene.config.llmMode==='stub'?{provider:'stub',model:'stub',source:'stub'}:routeFor(scene.config,p.temperatureKey,scene.fallback))
   const packet=await this.broker.createEvidencePacket({profileId:'code',taskId:reviewId,sources:snapshot.files.map((f,i)=>({sourceId:'S-CODE-'+i,sourceType:'document',title:f.file,locator:f.file+'#L'+f.startLine+'-L'+f.endLine,content:f.content,filePath:f.file,lineStart:f.startLine,lineEnd:f.endLine,commit:snapshot.commit,retrievedAt:f.retrievedAt??snapshot.collectedAt,scope:'冻结的已授权代码行窗口'})),claims:snapshot.files.map((f,i)=>({claimId:'C-CODE-'+i,statement:'本次审查仅涉及 '+f.file+' 的冻结行窗口；不能视作整个仓库当前状态证明',sourceIds:['S-CODE-'+i],limitations:['代码位置已验证不代表缺陷真实性已验证']})),openQuestions:['模型Finding需要针对性核验']})
   r.evidencePacketId=packet.packetId;r.evidenceHash=packet.sha256;r.profile=scene.profile;r.routes=routes;r.mode=scene.config.llmMode==='stub'?'mock':'live'
   const budget=new TaskBudget(prefs.deliberation,{mock:r.mode==='mock',pricing:this.pricing})
   const indices=input.singleUnit!==undefined?[PERSONAS.findIndex(p=>p.temperatureKey===input.singleUnit)]:[0,1,2];if(indices.some(i=>i<0))throw new Error('未知审查单元')
   r.unitReviews=await Promise.all(indices.map(async i=>{
    const unit=PERSONAS[i].unit,prompt=scene.inputs.units[i].prompt+'\n'+outputLanguageInstruction(outputLanguage)+'\n专业代码审查：'+roles[i]+'。只输出 {findings:[{ruleId,category,severity,title,description,file,startLine,endLine,anchor,symbol,suggestedFix,position:yes|no}]}。位置必须在给定代码窗口且anchor逐字存在。缺证据时不编造缺陷，不执行代码。',data={snapshot,evidencePacket:packet,knownFindings:this.findings.list({repositoryId:snapshot.repositoryId}).map(f=>({findingId:f.findingId,file:f.file,anchor:f.anchor,ruleId:f.ruleId}))}
    const started=Date.now();let admitted=false;try{if(controller.signal.aborted)throw new Error('审查已取消');const reservation=budget.reserve({prompt,data},'review',routes[i],routes[i].maxTokens??scene.config.maxTokens);admitted=true;const result=await this.timed(this.adapter?this.adapter({unit,prompt,data,route:routes[i],signal:controller.signal}):modelJson({ctx:this.usage?this.usage.context(this.ctx,PERSONAS[i].temperatureKey):this.ctx,route:routes[i],prompt,data,signal:controller.signal,maxTokens:routes[i].maxTokens??scene.config.maxTokens,stub:{findings:[]},purpose:'magi-code-review',onRetry:({nextMaxTokens})=>budget.retry({prompt,data},'review-retry',routes[i],nextMaxTokens)}),controller.signal);const cost=budget.observe(result,reservation,routes[i])
     if(!Array.isArray(result.value?.findings)||result.value.findings.length>cfg.maxFindings)throw new Error('Finding输出JSON契约无效');privacyCheck(result.value)
     return{unit,status:'completed',cost,modelCalls:result.modelCalls??(r.mode==='mock'?0:1),findings:result.value.findings,latencyMs:Date.now()-started,tokens:result.tokens??null,systemSha256:result.systemSha256??digest(prompt),route:routes[i]}
    }catch(e){const friendly=friendlyError(e);return{unit,modelCalls:e.modelCalls??(r.mode==='mock'?0:admitted?1:0),status:controller.signal.aborted?'cancelled':e.code==='BUDGET'?'budget_exhausted':'failed',error:friendly.message,errorKey:friendly.errorKey,errorDetail:{code:e.code??null,stage:'review',provider:routes[i].provider,model:routes[i].model,maxOutputTokens:routes[i].maxTokens??scene.config.maxTokens,finishReason:e.diagnostics?.finishReason??e.truncation?.finishReason??null,raw:String(e.message??'').slice(0,300)},findings:[],latencyMs:Date.now()-started,route:routes[i]}}
   }))
   r.usage=budget.snapshot();const raws=r.unitReviews.flatMap(u=>u.findings.filter(f=>cfg.severity.includes(f.severity)).map(f=>({...f,reportedBy:u.unit})))
   const accepted=[]
   for(const raw of raws){try{const located=locateFinding(raw,snapshot);if(!located.located){r.leads.push(located);continue}accepted.push({...raw,evidence:[{packetId:packet.packetId,packetHash:packet.sha256,claimId:'C-CODE-'+snapshot.files.findIndex(f=>f.file===raw.file),sourceId:'S-CODE-'+snapshot.files.findIndex(f=>f.file===raw.file),contentHash:located.sourceHash}]})}catch(e){r.leads.push({title:String(raw.title??'invalid candidate').slice(0,300),reason:e.message})}}
   if(controller.signal.aborted)throw new Error('审查已取消')
   const ingestion=await this.findings.ingest(accepted.filter(f=>f.position===undefined||f.position==='yes'),snapshot,{reviewId,packetId:packet.packetId,packetHash:packet.sha256});r.findingIds=ingestion.findingIds
   const high=accepted.filter(f=>['high','critical'].includes(f.severity)&&[undefined,'yes','no'].includes(f.position));const conflicts=high.filter(a=>high.some(b=>a.reportedBy!==b.reportedBy&&a.file===b.file&&a.anchor===b.anchor&&(a.position??'yes')!==(b.position??'yes')))
   const sceneRule=prefs.deliberation.sceneProtocols.code??'inherit'
   const requested=input.protocol??(sceneRule==='inherit'&&cfg.protocol!=='independent'?cfg.protocol:undefined)
   r.protocolSelection=resolveProtocol(prefs,'code',requested)
   const protocol=r.protocolSelection.protocol
   if(indices.length===3&&protocol!=='independent'&&(conflicts.length||protocol==='full_critique')){
    const initialVotes=PERSONAS.map((p,i)=>({unit:p.unit,status:r.unitReviews.find(u=>u.unit===p.unit)?.status??'failed',error:r.unitReviews.find(u=>u.unit===p.unit)?.error,modelCalls:0,route:routes[i],value:{stance:'reject',confidence:0,reason:'代码审查疑点需要核验，不以票数认定缺陷',key_factors:[],risks:[],caveats:'模型报告不是缺陷证明',claims:high.filter(f=>f.reportedBy===p.unit).map(f=>({claimId:digest([p.unit,f.file,f.anchor]).slice(0,20),issueKey:digest([f.file,f.anchor]),kind:'fact',statement:f.title,position:f.position??'yes',sourceIds:['S-CODE-'+snapshot.files.findIndex(x=>x.file===f.file)]}))}}))
    const out=await this.deliberation.run({voteId:reviewId,question:'复核高严重度代码主张的实际调用路径和证据；不能通过投票证明漏洞存在',snapshot:{...scene,routes,outputLanguage,evidencePacket:packet},protocol,assessmentOnly:true,limits:{...prefs.deliberation,maxCalls:Math.max(0,prefs.deliberation.maxCalls-budget.calls),maxTokens:Math.max(0,prefs.deliberation.maxTokens-budget.reservedTokens),maxCost:prefs.deliberation.maxCost===null?null:Math.max(0,prefs.deliberation.maxCost-(budget.cost??0))},initialVotes,signal:controller.signal});r.deliberationTrace=out.trace
    for(const id of r.findingIds){const f=this.findings.get(id);if(conflicts.some(c=>c.file===f.file&&c.anchor===f.anchor))await this.findings.transition(id,{status:'needs_information',reason:'单元对高危主张存在实质冲突，质询不等于缺陷核验',evidence:[{deliberationId:out.trace.deliberationId}]},'code-review-engine')}
   }
   // Recollect through the same authorized host path. Never label a stale snapshot as current.
   const fresh=await this.timed(this.collect(input,{exec,signal:controller.signal,settings:cfg}),controller.signal);r.currentAtCompletion=fileIdentity(fresh)===fileIdentity(snapshot)&&fresh.commit===snapshot.commit&&fresh.diffSha256===snapshot.diffSha256
   r.status=r.unitReviews.every(u=>u.status==='completed')&&r.currentAtCompletion&&(!r.deliberationTrace||r.deliberationTrace.complete)?'completed':'incomplete'
   if(!r.currentAtCompletion)r.limitations=['工作区在审查期间变化；结果只对应已记录快照']
   r.finishedAt=new Date().toISOString();await this.persist(r);this.bus?.publish({type:'code-review',id:reviewId,reviewId,status:r.status,findingIds:r.findingIds});return clone(r)
  }catch(e){r.status=controller.signal.aborted?'cancelled':'failed';r.error=e.message;r.finishedAt=new Date().toISOString();await this.persist(r);throw Object.assign(e,{reviewId})}
  finally{clearTimeout(timer);exec?.signal?.removeEventListener('abort',relay);this.controllers.delete(reviewId)}
 }
 async timed(promise,signal){let fn;const abort=new Promise((_,reject)=>{fn=()=>reject(new Error('任务取消或超时'));signal.addEventListener('abort',fn,{once:true});if(signal.aborted)fn()});return Promise.race([promise,abort]).finally(()=>signal.removeEventListener('abort',fn))}
 async verify(id,input,exec){
  const f=this.findings.get(id);if(!f)throw new Error('Finding不存在');const who=actor(exec),prefs=this.settings();exec={...exec,signal:AbortSignal.any([exec?.signal??new AbortController().signal,AbortSignal.timeout(prefs.deliberation.timeoutMs)])};if(!this.collect||!this.checks)throw new Error('没有已授权修复检查器；保持待验证')
  const admission=await this.findings.transition(id,{status:'fix_pending_verification',reason:'开始检查已提交修复',evidence:[]},who.sessionId)
  const snapshot=await this.collect(input,{exec,signal:exec.signal,settings:prefs.codeReview});if(snapshot.repositoryId!==f.repositoryId)throw new Error('修复目标仓库不同')
  const file=snapshot.files.find(x=>x.file===f.file)||snapshot.files.find(x=>snapshot.renames?.some(r=>r.from===f.file&&r.to===x.file));if(!file)throw new Error('无法重新定位原Finding，保持待验证')
  const originalReview=f.occurrences.map(o=>this.get(o.reviewId)).filter(Boolean).reverse().find(r=>r.snapshot?.files.some(x=>x.sha256===f.sourceHash))
  let oldFile=originalReview?.snapshot.files.find(x=>x.sha256===f.sourceHash)
  if(!oldFile&&f.occurrences.at(-1)?.packetId){const packet=await this.broker.getEvidencePacket(f.occurrences.at(-1).packetId);const source=packet.sources.find(s=>s.contentHash===f.sourceHash);if(source)oldFile={content:source.content,file:f.file}}
  if(!oldFile)throw new Error('缺少原始代码快照，不能验证原始错误条件')
  const before=oldFile.content.split('\n'),after=file.content.split('\n');let prefix=0;while(prefix<before.length&&prefix<after.length&&before[prefix]===after[prefix])prefix++;let tail=0;while(tail<before.length-prefix&&tail<after.length-prefix&&before[before.length-1-tail]===after[after.length-1-tail])tail++
  const codeDiff={beforeHash:digest(oldFile.content),afterHash:file.sha256,changedFromLine:prefix+1,removed:before.slice(prefix,before.length-tail),added:after.slice(prefix,after.length-tail)}
  const condition=await this.conditionCheck(f.ruleId,file,f)
  const results=await this.checks(input.checks,{exec,signal:exec.signal,finding:f,snapshot})
  if(!Array.isArray(results)||results.some(c=>c.provenance!=='host-executed-check'||c.snapshotHash!==digest(snapshot)||c.exitCode!==0)||!['targeted','regression'].every(role=>results.some(c=>c.role===role)))return this.findings.transition(id,{status:condition.status==='present'?'still_present':'fix_pending_verification',revision:admission.revision,reason:'针对性或回归检查未完整通过',evidence:[{condition,checks:results}]},who.sessionId)
  const fresh=await this.collect(input,{exec,signal:exec.signal,settings:prefs.codeReview});if(fileIdentity(fresh)!==fileIdentity(snapshot)||fresh.commit!==snapshot.commit)throw new Error('测试期间代码变化，验证结果失效')
  const evidence=[{codeDiff,snapshotHash:digest(snapshot),commit:snapshot.commit,diffHash:snapshot.diffSha256,sourceHash:file.sha256,condition,checks:results}]
  if(condition.status!=='absent'||file.sha256===f.sourceHash||!condition.location||condition.location.startLine<file.startLine||condition.location.endLine>file.endLine)return this.findings.transition(id,{status:condition.status==='present'?'still_present':'fix_pending_verification',revision:admission.revision,reason:'尚未证明原始错误条件已消除',evidence},who.sessionId)
  return this.findings.doc.update(admission.revision,s=>{const current=s.items[id],from=current.status;current.file=file.file;current.startLine=condition.location.startLine;current.endLine=condition.location.endLine;current.commit=snapshot.commit;current.sourceHash=file.sha256;current.status='verified_fixed';current.verification={status:'verified',method:'host-checks-and-condition-verifier',evidence};current.history.push({from,to:'verified_fixed',actor:who.sessionId,at:new Date().toISOString(),reason:'原始错误检查器、代码Diff、针对性测试及相关回归检查通过；位置和版本已更新',evidence});return{findingId:id,status:'verified_fixed'}})
 }
 export(format,filter,labels){return exportFindings(this.findings.list(filter),format,labels)}
}
