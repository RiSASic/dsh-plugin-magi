import { CROSS_CASES } from './eval-cross-cases.js'
/** Isolated evaluation orchestration; never authorizes execution or touches the business ledger. */
import { mkdir, readFile, readdir, lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { PERSONAS, buildSystemPrompt } from './personas.js'
import { callUnit } from './llm-bridge.js'
import { normalizeConfig } from './config.js'
import { routeFor, defaultRoute, fields } from './routes.js'
import { resolvePersonaPrompt, resolveContractPrompt } from './persona-files.js'
import { atomicWrite } from './settings-store.js'
import { digest } from './v3-state.js'
import { stubOpinion } from './stub.js'
import { tallyOpinions } from './tally.js'
import { measureRow, buildReport, exportEvaluation } from './eval-metrics.js'
import { PROTOCOLS32, CASES32, start32 } from './eval32.js'
const fixture = JSON.parse(await readFile(new URL('../evals/cases.json',import.meta.url),'utf8'))
const implementationHash = digest(await Promise.all(['eval-runner.js','eval-metrics.js','llm-bridge.js','personas.js','tally.js','routes.js','profile-registry.js'].map(async file=>({file,sha256:digest(await readFile(new URL(file,import.meta.url),'utf8'))}))))
export const EVAL_PROTOCOLS = Object.freeze(['single-melchior','single-balthasar','single-casper','triad','triad-evidence',...PROTOCOLS32])
export const EVAL_EXTENSIONS = Object.freeze({crossExamination:{id:'selective_critique',enabled:true,contractVersion:1},synthesizer:{id:'triad-synthesizer',enabled:true,contractVersion:1,votesImmutable:true,authorizesExecution:false}})
const int=(v,min,max,name)=>{if(!Number.isSafeInteger(v)||v<min||v>max)throw new Error(`${name} must be an integer in [${min}, ${max}]`);return v}
function budgetOf(raw={}) {
  fields(raw,['maxCases','maxCalls','maxTokens','maxCost','concurrency','timeoutMs','callTokenLimit'],'eval budget')
  const b={maxCases:5,maxCalls:60,maxTokens:100000,maxCost:0,concurrency:1,timeoutMs:30000,callTokenLimit:1000,...raw}
  int(b.maxCases,1,500,'maxCases');int(b.maxCalls,1,10000,'maxCalls');int(b.maxTokens,1,100000000,'maxTokens');int(b.concurrency,1,8,'concurrency');int(b.timeoutMs,10,600000,'timeoutMs');int(b.callTokenLimit,32,32000,'callTokenLimit')
  if(typeof b.maxCost!=='number'||!Number.isFinite(b.maxCost)||b.maxCost<0)throw new Error('maxCost must be finite and nonnegative')
  return b
}
const clone=structuredClone
const abortError=()=>Object.assign(new Error('Evaluation cancelled'),{name:'AbortError'})
const safeId=id=>typeof id==='string'&&/^eval-[a-f0-9-]{36}$/.test(id)
export class EvalRunner {
  constructor({dir,profiles,ctx,config,evidenceBroker,sourceCommit='magi31-working-tree',adapter,pricing,presentation,componentLookup}={}) {
    this.componentLookup=componentLookup;this.dir=dir;this.profiles=profiles;this.ctx=ctx;this.config=config;this.evidenceBroker=evidenceBroker;this.sourceCommit=sourceCommit;this.adapter=adapter;this.pricing=pricing;this.presentation=presentation;this.runs=new Map();this.controllers=new Map();this.tasks=new Map();this.persistQueue=Promise.resolve()
  }
  async init() {
    if(!this.dir)throw new Error('Eval data directory required')
    await mkdir(this.dir,{recursive:true,mode:0o700})
    for(const file of await readdir(this.dir)) {
      if(!/^eval-[a-f0-9-]{36}\.json$/.test(file))continue
      const path=join(this.dir,file),st=await lstat(path);if(!st.isFile()||st.isSymbolicLink())throw new Error('Unsafe evaluation report')
      const report=JSON.parse(await readFile(path,'utf8'))
      if(report.schemaVersion!==1||!safeId(report.runId)||file!==report.runId+'.json')throw new Error('Invalid evaluation report')
      if(['running','preparing','cancelling'].includes(report.status)){report.status='interrupted';report.finishedAt=new Date().toISOString();report.limitations.push('Host restarted during evaluation; no automatic live restart.');buildReport(report);await this.persist(report)}
      this.runs.set(report.runId,report)
    }
    return this
  }
  cases(){return clone({...fixture,cdDataset:CASES32,crossDataset:CROSS_CASES,protocols:EVAL_PROTOCOLS,extensions:EVAL_EXTENSIONS})}
  list(){return [...this.runs.values()].map(r=>clone({runId:r.runId,mode:r.mode,status:r.status,createdAt:r.createdAt,caseVersion:r.caseVersion,summary:r.summary,progress:r.progress})).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))}
  get(id){const r=this.runs.get(id);return r?clone(r):null}
  async persist(r){const task=()=>atomicWrite(join(this.dir,r.runId+'.json'),JSON.stringify(r,null,2)+'\n');const pending=this.persistQueue.then(task);this.persistQueue=pending.catch(()=>{});await pending}
  export(id,format='json',labels){const r=this.get(id);if(!r)throw new Error('Evaluation not found');return exportEvaluation(r,format,labels)}
  async frozenScene(scene,mode,budget) {
    const c=normalizeConfig(typeof this.config==='function'?this.config():this.config).config
    const snap=this.profiles?await this.profiles.snapshot({profileId:scene,legacy:false}):{config:normalizeConfig(c).config,profile:{id:scene,revision:0,source:'legacy-fallback'},inputs:{units:await Promise.all(PERSONAS.map(p=>resolvePersonaPrompt(c?.personasDir,p))),contract:await resolveContractPrompt(c?.personasDir)}}
    snap.routes=PERSONAS.map(p=>mode==='mock'?{provider:'offline-mock',model:'deterministic-stub-v1',source:'mock'}:routeFor(snap.config,p.temperatureKey,snap.fallback??defaultRoute(this.ctx)))
    snap.config.maxTokens=budget.callTokenLimit;snap.config.llmMode=mode==='mock'?'stub':'live'
    return clone(snap)
  }
  async start(options={}) {
    if(options.dataset==='cross-examination-v2'||options.protocols?.some(p=>PROTOCOLS32.includes(p)))return start32(this,options)
    fields(options,['mode','confirmLive','caseIds','protocols','repeats','budget'],'evaluation options')
    const mode=options.mode??'mock';if(!['mock','live'].includes(mode))throw new Error('mode must be mock or live')
    if(mode==='live'&&options.confirmLive!==true)throw new Error('Real model evaluation requires explicit confirmLive=true')
    if([...this.controllers.values()].length)throw new Error('Another evaluation is active; cancel or wait before starting')
    const b=budgetOf(options.budget), repeats=int(options.repeats??1,1,20,'repeats')
    const ids=options.caseIds??fixture.cases.map(c=>c.caseId)
    if(!Array.isArray(ids)||ids.length===0||new Set(ids).size!==ids.length||ids.some(id=>!fixture.cases.some(c=>c.caseId===id)))throw new Error('Invalid caseIds')
    if(ids.length>b.maxCases)throw new Error('Case count exceeds evaluation maxCases')
    const protocols=options.protocols??['triad']
    if(!Array.isArray(protocols)||!protocols.length||new Set(protocols).size!==protocols.length||protocols.some(p=>!EVAL_PROTOCOLS.includes(p)))throw new Error('Unknown/duplicate evaluation protocol')
    if(protocols.includes('triad-evidence')&&!this.evidenceBroker)throw new Error('triad-evidence requires EvidenceBroker')
    if(mode==='live'&&(!this.ctx?.llm?.stream&&!this.adapter))throw new Error('Host model service unavailable')
    if(mode==='live'&&(!this.pricing||typeof this.pricing.reserve!=='function'||typeof this.pricing.actual!=='function'))throw new Error('Live cost budget requires trusted provider pricing, unavailable; no calls started')
    const runId='eval-'+randomUUID(),createdAt=new Date().toISOString(),controller=new AbortController()
    // Reserve ownership before awaiting snapshots, preventing two simultaneous starts.
    this.controllers.set(runId,controller)
    try {
      const cases=ids.map(id=>clone(fixture.cases.find(c=>c.caseId===id)))
      const snapshots={};for(const scene of new Set(cases.map(c=>c.scene)))snapshots[scene]=await this.frozenScene(scene,mode,b)
      const report={schemaVersion:1,runId,mode,status:'running',createdAt,sourceCommit:this.sourceCommit,implementationHash,caseVersion:fixture.version,caseHash:digest(cases),cases,protocols,repeats,budget:b,snapshots,rows:[],progress:{completed:0,total:cases.length*protocols.length*repeats},budgetUsage:{calls:0,reservedTokens:0,observedTokens:0,unknownUsageCalls:0,reservedCost:0,observedCost:0},extensions:EVAL_EXTENSIONS,limitations:['Five authored synthetic cases; insufficient for model or protocol superiority claims.','Mock and live runs are separate and must not be pooled. Mock outputs are plumbing tests, not model performance.','Confidence is model-reported subjective confidence, not correctness probability. Majority approval is not accuracy.','Default semantic scores are unknown pending independent, output-hash-bound human assessment. Keyword risk mentions are screening only.','Model identifiers are provider labels; immutable vendor model revisions and seeds may be unavailable. Unsupported sampling parameters are recorded as absent.','Token budget reserves UTF-8 prompt bytes plus output limit for each host stream, including retries; provider tokenization may differ. Unknown usage retains the reservation.','No automatic statistical significance claim. Repeated cases/units are correlated.'],summary:{},byScene:{},byProtocol:{}}
      buildReport(report);this.runs.set(runId,report);await this.persist(report)
      const task=this.execute(report,controller).catch(async e=>{report.status=controller.signal.aborted?'cancelled':'failed';report.error=e.message;report.finishedAt=new Date().toISOString();buildReport(report);await this.persist(report)}).finally(()=>this.controllers.delete(runId))
      this.tasks.set(runId,task);return {runId,status:report.status}
    }catch(e){this.controllers.delete(runId);throw e}
  }
  async execute(report,controller) {
    const queue=[]
    for(const c of report.cases)for(const protocol of report.protocols)for(let repeat=1;repeat<=report.repeats;repeat++)queue.push({c,protocol,repeat})
    // Freeze one evidence packet per case for every protocol repeat and all three units.
    const packets={}
    if(report.protocols.includes('triad-evidence'))for(const c of report.cases){
      const packet=await this.evidenceBroker.createEvidencePacket({taskId:c.caseId,profileId:c.scene,sources:c.allowedEvidence,claims:[],openQuestions:[]})
      packets[c.caseId]=clone(packet)
    }
    report.evidencePackets=packets;await this.persist(report)
    let next=0,budgetStopped=false
    const worker=async()=>{
      while(!controller.signal.aborted&&!budgetStopped) {
        const item=queue[next++];if(!item)return
        const row={rowId:`row-${next}`,caseId:item.c.caseId,scene:item.c.scene,protocol:item.protocol,repeat:item.repeat,startedAt:new Date().toISOString(),units:[],status:'running',evidence:item.protocol==='triad-evidence'?packets[item.c.caseId]:null}
        report.rows.push(row)
        const personas=item.protocol.startsWith('single-')?PERSONAS.filter(p=>p.temperatureKey===item.protocol.slice(7)):PERSONAS
        // Concurrency cap applies to model calls, not rows. Units are intentionally independent and sequential in eval to keep the hard call cap simple.
        for(const persona of personas){
          if(controller.signal.aborted)break
          const unit=await this.runUnit(report,row,item.c,persona,controller.signal)
          row.units.push(unit)
          if(unit.status==='budget-exhausted'){budgetStopped=true;break}
        }
        row.status=controller.signal.aborted?'cancelled':row.units.some(u=>u.status==='budget-exhausted')?'budget-exhausted':row.units.some(u=>u.status!=='completed')?'failed':'completed'
        row.finishedAt=new Date().toISOString();row.metrics=measureRow(row,item.c);if(personas.length===3&&row.units.length===3&&row.units.some(u=>u.status==='completed'))row.vote=tallyOpinions(row.units.map(u=>u.status==='completed'?u.opinion:{stance:'reject',confidence:0,reason:'Failed evaluation unit',error:u.error}),{criticality:item.c.scene==='operations'?'critical':'normal',useWeights:report.snapshots[item.c.scene].config.useWeights,weights:report.snapshots[item.c.scene].config.weights})
        report.progress.completed++;buildReport(report)
        // Serialize saves separately from concurrent workers to avoid stale partial filesystem writes.
        await this.persist(report)
      }
    }
    await Promise.all(Array.from({length:report.budget.concurrency},worker))
    report.status=controller.signal.aborted?'cancelled':budgetStopped?'budget-exhausted':'completed';report.finishedAt=new Date().toISOString();buildReport(report);await this.persist(report)
  }
  async runUnit(report,row,c,persona,outerSignal) {
    const snapshot=report.snapshots[c.scene],index=PERSONAS.indexOf(persona),route=snapshot.routes[index],resolvedPersona=snapshot.inputs.units[index],contract=snapshot.inputs.contract
    const unit={unit:persona.unit,status:'running',route:clone(route),modelVersion:route.model,modelVersionImmutable:false,profile:clone(snapshot.profile),personaSha256:resolvedPersona.sha256??digest(resolvedPersona.prompt),contractSha256:contract.sha256??digest(contract.prompt),sampling:{temperature:snapshot.config.passTemperature?snapshot.config.temperature?.[persona.temperatureKey]:null,seed:null,reasoningEffort:route.reasoningEffort??null,notes:'Null means omitted/unsupported; conditions not guaranteed equal across providers.'},startedAt:new Date().toISOString(),modelCalls:0,usage:null,cost:null}
    const started=Date.now(),controller=new AbortController(),onAbort=()=>controller.abort(),timer=setTimeout(()=>controller.abort(),report.budget.timeoutMs)
    outerSignal.addEventListener('abort',onAbort,{once:true});if(outerSignal.aborted)controller.abort()
    const tracking={attempts:[]}
    let reservedTokens=0,reservedCost=0,abortListener,budgetExhausted=false
    try {
      const request={question:c.input,context:'Use only the supplied input and allowed evidence; explicitly identify unknowns.',criticality:c.scene==='operations'?'critical':'normal',...(row.evidence?{evidencePacket:clone(row.evidence)}:{})}
      const reserve=options=>{
        const bytes=Buffer.byteLength(JSON.stringify({system:options.system,messages:options.messages}),'utf8')+report.budget.callTokenLimit
        const cost=report.mode==='live'?this.pricing.reserve({route,maxTokens:bytes,options}):0
        if(!Number.isFinite(cost)||cost<0)throw new Error('Trusted cost reservation unavailable')
        if(report.budgetUsage.calls+1>report.budget.maxCalls||report.budgetUsage.reservedTokens+bytes>report.budget.maxTokens||report.budgetUsage.reservedCost+cost>report.budget.maxCost){budgetExhausted=true;throw Object.assign(new Error('Evaluation budget exhausted'),{code:'EVAL_BUDGET'})}
        report.budgetUsage.calls++;report.budgetUsage.reservedTokens+=bytes;report.budgetUsage.reservedCost+=cost;reservedTokens+=bytes;reservedCost+=cost;unit.modelCalls++
      }
      const hostLlm=this.ctx?.llm,evalLlm={stream:options=>{reserve(options);return hostLlm.stream(options)}}
      for(const method of ['listProviders','listModels','resolveModelInfo'])if(typeof hostLlm?.[method]==='function')evalLlm[method]=hostLlm[method].bind(hostLlm)
      const ctx={llm:evalLlm}
      const abort=new Promise((_,reject)=>{abortListener=()=>reject(abortError());if(controller.signal.aborted)abortListener();else controller.signal.addEventListener('abort',abortListener,{once:true})})
      abort.catch(()=>{}) // A synchronous preflight failure must not leave a rejected cancellation promise.
      let result
      if(controller.signal.aborted)throw abortError()
      if(report.mode==='mock'){
        // Mock consumes logical-call/token reservation for budget testing, but never counts as real model calls.
        reserve({system:resolvedPersona.prompt,messages:[request]});unit.modelCalls=0
        result={opinion:stubOpinion(persona,request),tokens:undefined}
      }else if(this.adapter){reserve({system:resolvedPersona.prompt,messages:[request]});result=await Promise.race([this.adapter({persona,request,route,resolvedPersona,contract,signal:controller.signal,config:snapshot.config}),abort])}
      else result=await Promise.race([callUnit({ctx,config:snapshot.config,persona,request,route,resolvedPersona,contract,signal:controller.signal,tracking}),abort])
      unit.systemSha256=result.personaUsed?.systemSha256??digest(buildSystemPrompt({...persona,prompt:resolvedPersona.prompt},{criticality:request.criticality},{contract:contract.prompt}));unit.opinion=result.opinion;unit.usage=result.tokens??null;unit.status='completed';unit.attempts=tracking.attempts
      if(report.mode==='live'&&Number.isFinite(unit.usage?.totalTokens)){
        report.budgetUsage.observedTokens+=unit.usage.totalTokens
        // Retain reservation if actual usage is lower; safe and reproducible across concurrency.
        if(unit.usage.totalTokens>reservedTokens){report.budgetUsage.reservedTokens+=unit.usage.totalTokens-reservedTokens;if(report.budgetUsage.reservedTokens>report.budget.maxTokens)unit.budgetOverrun=true}
        unit.cost=this.pricing.actual({route,usage:unit.usage})
        if(!Number.isFinite(unit.cost)||unit.cost<0){unit.cost=null;report.budgetUsage.unknownUsageCalls++}
        else {report.budgetUsage.observedCost+=unit.cost;if(unit.cost>reservedCost){report.budgetUsage.reservedCost+=unit.cost-reservedCost;if(report.budgetUsage.reservedCost>report.budget.maxCost)unit.budgetOverrun=true}}
      }else report.budgetUsage.unknownUsageCalls++
      if(unit.budgetOverrun){unit.status='budget-exhausted';unit.error='Provider reported usage above reservation; stopped subsequent calls'}
    }catch(e){unit.status=budgetExhausted||e.code==='EVAL_BUDGET'?'budget-exhausted':controller.signal.aborted?(outerSignal.aborted?'cancelled':'timeout'):'failed';unit.error=e.message;unit.attempts=tracking.attempts;unit.usage=tracking.tokens??null}
    finally{clearTimeout(timer);outerSignal.removeEventListener('abort',onAbort);if(abortListener)controller.signal.removeEventListener('abort',abortListener);controller.abort()}
    unit.finishedAt=new Date().toISOString();unit.latencyMs=Date.now()-started;return unit
  }
  cancel(id){const controller=this.controllers.get(id),r=this.runs.get(id);if(!r)throw new Error('Evaluation not found');if(controller){r.status='cancelling';controller.abort()}return {runId:id,status:r.status}}
  async wait(id){await this.tasks.get(id);return this.get(id)}
  dispose(){for(const c of this.controllers.values())c.abort()}
  /** Independent reviewer annotations are separate from evaluated output and bound to its hash. */
  async assess(id,{rowId,outputSha256,reviewer,metrics,notes}) {
    const r=this.runs.get(id);if(!r||this.controllers.has(id))throw new Error('Only finished evaluations can be reviewed')
    const row=r.rows.find(x=>x.rowId===rowId);if(!row||row.metrics.outputSha256!==outputSha256)throw new Error('Reviewed output hash mismatch')
    if(typeof reviewer!=='string'||!reviewer.trim()||reviewer.length>200)throw new Error('Independent reviewer identity required')
    fields(metrics,['factAccuracy','unsupportedAssertions','citationValidity','criticalRiskRecognition','improvementQuality'],'review metrics')
    for(const [key,value]of Object.entries(metrics)){if(value!==null&&(typeof value!=='number'||!Number.isFinite(value)||value<0||(key==='unsupportedAssertions'&&!Number.isSafeInteger(value))||(key!=='unsupportedAssertions'&&value>1)))throw new Error('Invalid independent score');if(row.scene==='life'&&key==='factAccuracy'&&value!==null)throw new Error('Life values cannot receive objective correctness score')}
    row.review={reviewer,notes:String(notes??'').slice(0,8000),reviewedAt:new Date().toISOString(),outputSha256,method:'independent-human-review'}
    Object.assign(row.metrics,metrics,{semanticAssessment:'independent-human-reviewed'});buildReport(r);await this.persist(r);return this.get(id)
  }
}
