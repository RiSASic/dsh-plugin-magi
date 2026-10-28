/** Non-voting, append-only decision attachments. Never modifies business votes or permissions. */
import {randomUUID} from 'node:crypto'
import {DocumentStore,digest,text} from './v3-state.js'
import {DEFAULT_DELIBERATOR,validateDeliberator} from './deliberator-settings.js'
import {defaultRoute,routeFor,checkRoute,fields} from './routes.js'
import {modelJson,TaskBudget,DATA_BOUNDARY} from './model-json.js'
import {privacyCheck} from './policy.js'
import {friendlyError} from './errors.js'
import {resolveOutputLanguage,outputLanguageInstruction} from './language.js'
const freeze=v=>{if(v&&typeof v==='object'){Object.values(v).forEach(freeze);Object.freeze(v)}return v}
const arrays=['agreements','disagreements','factualDisputes','methodDisputes','valueDisputes','evidenceGaps','recommendedNextSteps','questionsForUser','limitations']
const now=()=>new Date().toISOString()
const contract='Return one JSON object with summary:string, unitSummaries:[{unit,stance,summary}], dissentSummary:[{unit,summary}], agreements:[], disagreements:[], factualDisputes:[], methodDisputes:[], valueDisputes:[], evidenceGaps:[], recommendedNextSteps:[], questionsForUser:[], limitations:[], evidenceReferences:[{sourceId,claimId?}]. All unnamed arrays contain short strings. unitSummaries must include exactly every real supplied unit with its unchanged stance (null for a failed unit); dissentSummary must include every actual dissenting unit. No votes/tally/approval fields. Do not introduce factual certainty: all narrative is an interpretation requiring independent verification. Reference only supplied source/claim IDs.'
export function synthesisInput(record,outputLanguage){
 const packet=record.evidencePacket?structuredClone(record.evidencePacket):null
 if(packet){const {sha256,...body}=packet;if(sha256!==digest(body))throw new Error('Evidence snapshot hash mismatch')}
 const opinion=o=>({unit:o.unit,stance:o.error||o.status==='failed'?null:o.stance??null,status:o.error?'failed':o.status??'completed',reason:o.reason??'',key_factors:o.key_factors??[],risks:o.risks??[],caveats:o.caveats??'',...(o.error?{error:o.error}:{}),confidence:o.confidence??null,confidenceMeaning:'self-reported, not correctness probability'})
 const finalVotes=(record.opinions??[]).map(opinion),trace=record.deliberationTrace
 const initialVotes=trace?.initialVotes?.map(v=>opinion({...v.opinion,unit:v.unit,status:v.status,error:v.error,stance:v.stance}))??structuredClone(finalVotes)
 const input={schemaVersion:1,voteId:record.key,question:record.question,context:record.context??'',profile:record.profile??null,criticality:record.criticality,verdict:record.verdict,tally:structuredClone(record.realTally??record.tally),recordedTally:structuredClone(record.tally),initialVotes,finalVotes,dissent:finalVotes.filter(v=>v.stance==='reject'),evidencePacket:packet,evidenceHash:packet?.sha256??record.evidenceSnapshot?.sha256??null,critiques:(trace?.critiques??[]).map(c=>({unit:c.unit,status:c.status,questions:c.questions??[]})),revisions:(trace?.revisions??[]).map(r=>({unit:r.unit,status:r.status,changeReason:r.changeReason??null,changeKind:r.changeKind??null,basisClaimIds:r.basisClaimIds??[],basisSourceIds:r.basisSourceIds??[],unresolved:r.unresolved??[]})),unresolvedDisagreements:trace?.unresolvedDisagreements??[],complete:record.deliberationComplete!==false&&finalVotes.every(v=>v.status==='completed'),limitations:record.notes??[],outputLanguage,authorizesExecution:false}
 if(typeof input.voteId!=='string'||!input.voteId||!finalVotes.length||new Set(finalVotes.map(v=>v.unit)).size!==finalVotes.length)throw new Error('Invalid recorded decision')
 return freeze(input)
}
export function deterministicSummary(input){
 const labels={en:{summary:'Deterministic view of the recorded decision; no successful model synthesis.',incomplete:'The deliberation is incomplete. This report cannot authorize execution.'},'zh-CN':{summary:'已记录审议的确定性摘要；综合模型尚未成功生成报告。',incomplete:'审议不完整；综合报告不能授权执行。'},ja:{summary:'記録済み審議の決定的な要約です。モデルによる統合は成功していません。',incomplete:'審議は未完了です。この報告は実行を承認しません。'}}[input.outputLanguage]??{summary:'Recorded decision',incomplete:'Incomplete deliberation'}
 return{summary:labels.summary,unitSummaries:input.finalVotes.map(v=>({unit:v.unit,stance:v.stance,summary:v.reason})),dissentSummary:input.dissent.map(v=>({unit:v.unit,summary:v.reason})),...Object.fromEntries(arrays.map(k=>[k,[]])),evidenceGaps:input.evidencePacket?.openQuestions??[],disagreements:input.unresolvedDisagreements.map(d=>d.basis??d.kind??'unresolved'),limitations:[...input.limitations,...(!input.complete?[labels.incomplete]:[])],evidenceReferences:[]}
}
export function validateSynthesis(value,input){
 fields(value,['summary','unitSummaries','dissentSummary',...arrays,'evidenceReferences'],'Synthesis output')
 const result={summary:text(value.summary,'summary',5000)}
 for(const k of arrays){if(!Array.isArray(value[k])||value[k].length>30)throw new Error('Invalid '+k);result[k]=value[k].map(s=>text(s,k,2000))}
 const expected=input.finalVotes
 if(!Array.isArray(value.unitSummaries)||value.unitSummaries.length!==expected.length)throw new Error('Missing real unit positions')
 const units=new Set();result.unitSummaries=value.unitSummaries.map(v=>{fields(v,['unit','stance','summary'],'Unit summary');const real=expected.find(x=>x.unit===v.unit);if(!real||units.has(v.unit)||v.stance!==real.stance)throw new Error('Synthesizer attempted to rewrite a vote');units.add(v.unit);return{unit:v.unit,stance:real.stance,summary:text(v.summary,'unit summary',2000)}})
 const dissent=new Set();if(!Array.isArray(value.dissentSummary)||value.dissentSummary.length!==input.dissent.length)throw new Error('Dissent must be preserved')
 result.dissentSummary=value.dissentSummary.map(v=>{fields(v,['unit','summary'],'Dissent');if(!input.dissent.some(x=>x.unit===v.unit)||dissent.has(v.unit))throw new Error('Invalid dissent');dissent.add(v.unit);return{unit:v.unit,summary:text(v.summary,'dissent summary',2000)}})
 if(!Array.isArray(value.evidenceReferences)||value.evidenceReferences.length>100)throw new Error('Invalid references')
 result.evidenceReferences=value.evidenceReferences.map(r=>{fields(r,['sourceId','claimId'],'Reference');const source=input.evidencePacket?.sources.find(s=>s.sourceId===r.sourceId),claim=r.claimId===undefined?null:input.evidencePacket?.claims.find(c=>c.claimId===r.claimId);if(!source||r.claimId!==undefined&&(!claim||!claim.sourceIds.includes(r.sourceId)))throw new Error('Invented or mismatched evidence reference');return{sourceId:source.sourceId,...(claim?{claimId:claim.claimId}:{})}})
 // Reject novel asserted numeric values. Proposed experiments may contain new numbers,
 // but factual summaries must be tied to the supplied record (not model invention).
 const numbers=value=>[...JSON.stringify(value).matchAll(/(?<![A-Za-z0-9])[-+]?\d+(?:\.\d+)?%?/g)].map(m=>m[0]);
 const known=new Set([...numbers(input),String(input.finalVotes.length),...Object.values(input.tally??{}).map(String)]);
 if(numbers([result.summary,result.agreements,result.unitSummaries,result.dissentSummary,result.factualDisputes]).some(n=>!known.has(n)))throw new Error('Unsupported numeric assertion');
 privacyCheck(result);return result
}
export class DeliberatorService{
 constructor({dir,ctx,settings,usage,bus,adapter,pricing,mock}){Object.assign(this,{ctx,settings,usage,bus,adapter,pricing,mock});this.doc=new DocumentStore(dir,'syntheses.json',{schemaVersion:1,revision:0,reports:{}},s=>{if(s.schemaVersion!==1)throw new Error('Invalid synthesis store')});this.controllers=new Map();this.tasks=new Map()}
 async init(){await this.doc.init();for(const r of Object.values(this.doc.state.reports))if(['queued','running'].includes(r.status))await this.doc.update(undefined,s=>{s.reports[r.reportId]={...r,status:'interrupted',error:'Host restarted',finishedAt:now()}});return this}
 freezeSettings(record={},uiLanguage,settingsOverride){const all=settingsOverride??this.settings(),config=structuredClone(all.deliberator??DEFAULT_DELIBERATOR);validateDeliberator(config);const configuredRoute=routeFor({unitRoutes:{deliberator:config.route}},'deliberator',defaultRoute(this.ctx)),route=this.mock?.()?{provider:'stub',model:'stub',source:'stub'}:configuredRoute;return freeze({config,route,configuredRoute,languagePolicy:structuredClone(all.language),outputLanguage:resolveOutputLanguage(all.language,record.question,uiLanguage)})}
 list(voteId){return Object.values(this.doc.snapshot().reports).filter(r=>!voteId||r.voteId===voteId).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))}
 get(id){return this.doc.snapshot().reports[id]??null}
 async persist(report){await this.doc.update(undefined,s=>{s.reports[report.reportId]=structuredClone(report)})}
 async start(record,{frozenSettings,uiLanguage,connectionTest=false}={}){
  const settings=frozenSettings??this.freezeSettings(record,uiLanguage)
  if(!connectionTest&&(!settings.config.enabled||settings.config.mode==='off'))throw new Error('Deliberator is disabled')
  const running=this.list(record.key).find(r=>this.controllers.has(r.reportId));if(running)return{reportId:running.reportId,voteId:running.voteId,status:running.status}
  const input=synthesisInput(structuredClone(record),settings.outputLanguage),reportId='synthesis-'+randomUUID(),controller=new AbortController()
  const report={schemaVersion:1,reportId,voteId:input.voteId,createdAt:now(),status:'queued',mode:settings.route.provider==='stub'||settings.route.provider==='offline-mock'||this.adapter?'mock':'live',connectionTest,sourceRecordHash:digest(JSON.parse(JSON.stringify(record))),inputHash:digest(input),inputSnapshot:structuredClone(input),evidenceHash:input.evidenceHash,profile:input.profile,route:structuredClone(settings.route),promptHash:digest(settings.config.prompt+'\n'+contract+'\n'+outputLanguageInstruction(settings.outputLanguage)+'\n'+DATA_BOUNDARY),settingsHash:digest(settings),outputLanguage:settings.outputLanguage,canonical:{tally:input.tally,recordedTally:input.recordedTally,verdict:input.verdict,positions:input.finalVotes,complete:input.complete},authorizesExecution:false,fallback:deterministicSummary(input),result:null,usage:null}
  this.controllers.set(reportId,controller);await this.persist(report)
  const task=this.run(report,input,settings,controller).finally(()=>this.controllers.delete(reportId));this.tasks.set(reportId,task);task.catch(()=>{})
  return{reportId,voteId:input.voteId,status:report.status}
 }
 async run(report,input,settings,controller){
  const config=settings.config,budget=new TaskBudget({maxCalls:1,maxCallsPerRound:1,maxTokens:config.maxInputTokens+config.maxTokens,maxCost:config.maxCost,timeoutMs:config.timeoutMs},{mock:report.mode==='mock',pricing:this.pricing}),timer=setTimeout(()=>controller.abort('timeout'),config.timeoutMs)
  let abortListener
  try{
   report.status='running';await this.persist(report);privacyCheck(input)
   const abort=new Promise((_,reject)=>{abortListener=()=>reject(new Error(controller.signal.reason==='timeout'?'Deliberator timeout':'Deliberator cancelled'));controller.signal.addEventListener('abort',abortListener,{once:true});if(controller.signal.aborted)abortListener()});abort.catch(()=>{})
   if(!this.adapter&&report.mode==='live')await Promise.race([checkRoute(this.ctx,settings.route),abort])
   const prompt=config.prompt+'\n'+contract+'\n'+outputLanguageInstruction(settings.outputLanguage),data={decision:input}
   const reservation=budget.reserve({prompt,data},'synthesis',settings.route,config.maxTokens)
   if(controller.signal.aborted)throw new Error('Cancelled')
   const fallback=deterministicSummary(input)
   const result=await Promise.race([this.adapter?this.adapter({prompt,data:structuredClone(data),route:settings.route,signal:controller.signal,outputLanguage:settings.outputLanguage}):modelJson({ctx:this.usage?this.usage.context(this.ctx,'deliberator'):this.ctx,route:settings.route,prompt,data,signal:controller.signal,maxTokens:settings.route.maxTokens??config.maxTokens,temperature:config.passTemperature?config.temperature:undefined,stub:fallback,purpose:'magi-synthesis',onRetry:({nextMaxTokens})=>budget.retry({prompt,data},'synthesis-retry',settings.route,nextMaxTokens)}),abort])
   budget.observe(result,reservation,settings.route);report.result=validateSynthesis(result.value,input)
   if(budget.reservedTokens>budget.limits.maxTokens||config.maxCost!==null&&budget.cost>config.maxCost)throw new Error('Deliberator budget exceeded')
   report.status='completed'
  }catch(e){report.result=null;report.status=controller.signal.aborted?(controller.signal.reason==='timeout'?'timeout':'cancelled'):e.code==='BUDGET'?'budget_exhausted':'failed';const friendly=friendlyError(e);report.error=friendly.message;report.errorKey=report.status==='failed'?(e.code==='MAX_TOKENS'?'error.outputLimit':'synthesis.failed'):'synthesis.'+report.status;report.errorDetail={code:e.code??null,stage:'synthesis',callNo:1,provider:settings.route.provider,model:settings.route.model,maxOutputTokens:settings.route.maxTokens??config.maxTokens,finishReason:e.diagnostics?.finishReason??e.truncation?.finishReason??null,attempts:e.diagnostics?.attempt??e.modelCalls??1,reasoningChars:e.diagnostics?.reasoningChars??e.truncation?.reasoningChars??null,raw:String(e.message??'').slice(0,300)}}
  finally{clearTimeout(timer);if(abortListener)controller.signal.removeEventListener('abort',abortListener);report.usage=budget.snapshot();report.finishedAt=now();await this.persist(report);this.bus?.publish({type:'synthesis',id:report.voteId,reportId:report.reportId,status:report.status})}
  return structuredClone(report)
 }
 async wait(id){await this.tasks.get(id);return this.get(id)}
 cancel(id){const c=this.controllers.get(id);if(!c)throw new Error('Synthesis is not running');c.abort('user');return{reportId:id,status:'cancelling'}}
 dispose(){for(const c of this.controllers.values())c.abort('disposed')}
 async automatic(record,frozenSettings){if(frozenSettings?.config.enabled&&frozenSettings.config.mode==='automatic')return this.start(record,{frozenSettings})}
 export(id,format='json',labels={}){const report=this.get(id);if(!report)throw new Error('Synthesis not found');if(format==='json')return JSON.stringify(report,null,2)+'\n';if(format!=='markdown')throw new Error('Invalid export format');const result=report.result??report.fallback;return '# '+(labels.title??'MAGI Deliberator')+'\n\n'+report.reportId+' · '+report.status+'\n\n'+result.summary+'\n\n## '+(labels.originalDissent??'Original dissent')+'\n\n'+report.canonical.positions.filter(v=>v.stance==='reject').map(v=>'- '+v.unit+': '+v.reason).join('\n')+'\n\n'+['unitSummaries','dissentSummary',...arrays,'evidenceReferences'].map(k=>'## '+(labels[k]??k)+'\n\n'+result[k].map(v=>'- '+(typeof v==='string'?v:JSON.stringify(v))).join('\n')).join('\n\n')+'\n'}
}
