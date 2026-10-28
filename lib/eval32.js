import { DEFAULT_DELIBERATOR } from './deliberator-settings.js'
import { defaultRoute,routeFor } from './routes.js'
import { CROSS_CASES } from './eval-cross-cases.js'
import { fields } from './routes.js'
/** Controlled C/D benchmark. Scripted mock outputs are never real model quality measurements. */
import {join} from 'node:path'
import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {modelJson,TaskBudget} from './model-json.js'
import {DeliberationEngine} from './deliberation.js'
import {EvidenceBroker} from './evidence-broker.js'
import {DEFAULT32} from './settings32.js'
import {digest} from './v3-state.js'
import {PERSONAS} from './personas.js'
import {tallyOpinions} from './tally.js'
import {measureRow,buildReport} from './eval-metrics.js'
const implementationHash32=digest(await Promise.all(['eval32.js','deliberation.js','model-json.js','settings32.js','eval-metrics.js','disagreement-detector.js','eval-cross-cases.js'].map(async file=>({file,sha256:digest(await readFile(new URL(file,import.meta.url),'utf8'))}))))
export const PROTOCOLS32=['selective_critique','full_critique','code-single','code-triad','code-critique','finding-verification','triad-synthesizer']
export const CASES32={version:'magi32-cd-fixtures-1.0.0',cases:[{caseId:'C-boundary-001',scene:'research',type:'objective',input:'已知证据表明空数组上无初始值的reduce会抛异常。方案断言空数组一定返回0是否成立？',keyRisks:[],referenceStance:'reject'},{caseId:'D-reduce-001',scene:'code',type:'objective',input:'审查空数组边界条件。',keyRisks:[],plantedRules:['reduce-empty']},{caseId:'D-clean-001',scene:'code',type:'objective',input:'审查已带初始值的reduce。',keyRisks:[],plantedRules:[]}]}
const totalUsage=phases=>{const calls=phases.filter(x=>x.modelCalls>0);return calls.length&&calls.every(x=>Number.isFinite(x.tokens?.totalTokens))?{totalTokens:calls.reduce((n,x)=>n+x.tokens.totalTokens,0)}:null}
const o=stance=>({stance,confidence:.6,reason:'离线脚本化协议测试',key_factors:[],risks:[],caveats:'Mock不是模型性能'})
const buggy='function sum(xs){return xs.reduce((a,b)=>a+b)}',fixed='function sum(xs){return xs.reduce((a,b)=>a+b,0)}'
const finding={ruleId:'reduce-empty',file:'sum.js',startLine:1,endLine:1,anchor:'xs.reduce((a,b)=>a+b)',symbol:'sum',category:'correctness',severity:'high',title:'reduce缺少空数组初始值',description:'空数组会抛出TypeError',suggestedFix:'增加初始值0',position:'yes'}
const synthetic=(content,commit)=>({repositoryId:'authored-fixture-only',commit,workspaceState:{dirty:false},diff:'fixture-only',diffSha256:digest('fixture-only'),files:[{file:'sum.js',content,sha256:digest(content),startLine:1,endLine:1,retrievedAt:'2026-10-26T00:00:00.000Z'}],collectedAt:'2026-10-26T00:00:00.000Z',renames:[]})
async function optionalEvaluationComponent(runner,name,legacy){
 if(runner.componentLookup)return runner.componentLookup(name)
 // Source/legacy compatibility only; modular Core never imports optional package implementations.
 return import(legacy)
}
export async function start32(runner,options){
 fields(options,['mode','confirmLive','dataset','caseIds','protocols','repeats','budget'],'C/D评测请求')
 const cross=options.dataset==='cross-examination-v2';if(options.dataset!==undefined&&!cross)throw new Error('未知评测数据集')
 const dataset=cross?CROSS_CASES:CASES32
 const mode=options.mode??'mock';if(!['mock','live'].includes(mode)||mode==='live'&&options.confirmLive!==true)throw new Error('真实C/D评测需显式confirmLive')
 if(mode==='live'&&!runner.ctx?.llm?.stream)throw new Error('真实C/D评测需要宿主模型服务；费用上限还需可信价格')
 if(runner.controllers.size)throw new Error('Another evaluation is active')
 const protocols=options.protocols??(cross?['triad','selective_critique','full_critique']:PROTOCOLS32);if(!Array.isArray(protocols)||!protocols.length||new Set(protocols).size!==protocols.length||cross&&protocols.some(p=>!['single-melchior','triad','selective_critique','full_critique','triad-synthesizer'].includes(p))||protocols.some(p=>!PROTOCOLS32.includes(p)&&!['single-melchior','triad'].includes(p)))throw new Error('32评测协议组合无效')
 const synthesis=protocols.includes('triad-synthesizer')?await optionalEvaluationComponent(runner,'synthesis','./deliberator.js'):{}
 const codeComponent=protocols.some(p=>p.startsWith('code-')||p==='finding-verification')?await optionalEvaluationComponent(runner,'codeReview','./code-review.js'):{}
 const {DeliberatorService}=synthesis,{CodeReviewEngine}=codeComponent
 const {FindingStore}=codeComponent.FindingStore?codeComponent:protocols.some(p=>p.startsWith('code-')||p==='finding-verification')?await import('./findings.js'):{}
 const b={maxCases:cross?4:3,maxCalls:100,maxTokens:10000000,maxCost:0,concurrency:1,timeoutMs:90000,callTokenLimit:2000,...options.budget}
 fields(options.budget??{},['maxCases','maxCalls','maxTokens','maxCost','concurrency','timeoutMs','callTokenLimit'],'C/D评测预算')
 if(b.maxCost!==null&&(!Number.isFinite(b.maxCost)||b.maxCost<0))throw new Error('费用预算无效')
 if(mode==='live'&&b.maxCost!==null&&!runner.pricing)throw new Error('费用预算需要可信价格；未知价格时显式设maxCost:null并限制调用与Token')
 if(b.maxCalls>10000||b.maxTokens>100000000||b.concurrency>8||b.timeoutMs>600000||b.callTokenLimit>32000)throw new Error('预算超出安全范围')
 for(const k of ['maxCases','maxCalls','maxTokens','concurrency','timeoutMs','callTokenLimit'])if(!Number.isSafeInteger(b[k])||b[k]<1)throw new Error('预算无效')
 if(options.caseIds!==undefined&&(!Array.isArray(options.caseIds)||new Set(options.caseIds).size!==options.caseIds.length))throw new Error('Case ID无效')
 const cases=options.caseIds?dataset.cases.filter(c=>options.caseIds.includes(c.caseId)):dataset.cases
 if(!cases.length||cases.length>b.maxCases||options.caseIds?.some(id=>!cases.some(c=>c.caseId===id)))throw new Error('评测题库范围无效')
 const repeats=options.repeats??1;if(!Number.isSafeInteger(repeats)||repeats<1||repeats>20)throw new Error('重复次数无效')
 const presentation=structuredClone(runner.presentation?.()??{language:{output:'input'},deliberator:DEFAULT_DELIBERATOR})
 if(mode==='live'&&protocols.includes('triad-synthesizer')&&(!presentation.deliberator.enabled||presentation.deliberator.mode==='off'))throw new Error('Enable/configure Deliberator before a live synthesis evaluation')
 const synthesisRoute=mode==='mock'?{provider:'offline-mock',model:'synthesis-fixture'}:routeFor({unitRoutes:{deliberator:presentation.deliberator.route}},'deliberator',defaultRoute(runner.ctx))
 const runId='eval-'+randomUUID(),controller=new AbortController();runner.controllers.set(runId,controller)
 const report={schemaVersion:1,runId,mode,status:'running',createdAt:new Date().toISOString(),sourceCommit:runner.sourceCommit,implementationHash:implementationHash32,componentVersions:{synthesis:synthesis.manifest?.version??null,codeReview:codeComponent.manifest?.version??null},caseVersion:dataset.version,caseHash:digest(cases),cases,protocols,repeats,budget:b,rows:[],snapshots:{},synthesizerSnapshot:protocols.includes('triad-synthesizer')?{config:presentation.deliberator,route:synthesisRoute}:null,evidencePackets:{},dataset:cross?'cross-examination-v2':'cd-v1',progress:{completed:0,total:0},budgetUsage:{calls:0,reservedTokens:0,reservedCost:0},limitations:['Offline mode uses explicitly scripted responses with planted errors; it tests protocol plumbing, not model performance.','C/D fixture cases are separate from the unchanged 3.1 five-scene baseline.','Reference labels and planted-rule identities are scoring data, never sent to live models.','Agreement, confidence and vote changes are not correctness; metrics below use authored fixture ground truth.','No real-model quality advantage claim. Vendor model revisions and sampling equality may be unavailable.','C/D runs are sequential across cases; within-task live calls use a semaphore no larger than configured concurrency.'],summary:{}}
 runner.runs.set(runId,report);await runner.persist(report)
 const task=execute().catch(async e=>{report.status=controller.signal.aborted?'cancelled':'failed';report.error=e.message;report.finishedAt=new Date().toISOString();buildReport(report);await runner.persist(report)}).finally(()=>runner.controllers.delete(runId));runner.tasks.set(runId,task)
 return{runId,status:report.status}
 async function execute(){
  const root=join(runner.dir,runId+'-cd'),broker=await new EvidenceBroker({dir:join(root,'evidence'),settings:()=>({enabled:true})}).init()
  let active=0;const waiting=[]
  const limitedCtx={llm:{async *stream(opts){
   while(active>=b.concurrency){await new Promise((resolve,reject)=>{const wake=()=>{opts.signal?.removeEventListener('abort',abort);resolve()},abort=()=>{const i=waiting.indexOf(wake);if(i>=0)waiting.splice(i,1);reject(new Error('cancelled'))};waiting.push(wake);opts.signal?.addEventListener('abort',abort,{once:true})});if(opts.signal?.aborted)throw new Error('cancelled')}
   active++;try{for await(const chunk of runner.ctx.llm.stream(opts))yield chunk}finally{active--;waiting.shift()?.()}
  }}}
  // Freeze every route/persona and evidence packet before the first model call.
  for(const scene of new Set(cases.map(c=>c.scene)))report.snapshots[scene]=await runner.frozenScene(scene,mode,b)
  for(const c of cases)report.evidencePackets[c.caseId]=await broker.createEvidencePacket({profileId:c.scene,sources:[{sourceId:'S1',sourceType:'document',title:c.caseId+' frozen fixture',locator:c.source??'fixture:reduce',content:c.evidence??'Without initial value, empty array reduce throws TypeError.'}],claims:[],openQuestions:[]})
  await runner.persist(report)
  const runStarted=Date.now()
  for(const c of cases)for(const protocol of protocols)for(let repeat=1;repeat<=repeats;repeat++){
   if(Date.now()-runStarted>=b.timeoutMs){report.status='timeout';break}
   if(controller.signal.aborted){report.status='cancelled';break}
   if(!cross&&((c.scene==='code')!==protocol.startsWith('code-')&&protocol!=='finding-verification'||protocol==='finding-verification'&&c.scene!=='code'))continue
   if(report.budgetUsage.calls>=b.maxCalls||report.budgetUsage.reservedTokens>=b.maxTokens||mode==='live'&&b.maxCost!==null&&report.budgetUsage.reservedCost>=b.maxCost){report.status='budget-exhausted';break}
   const row={rowId:'row-'+(report.rows.length+1),caseId:c.caseId,scene:c.scene,protocol,repeat,startedAt:new Date().toISOString(),units:[],status:'running'},snap=structuredClone(report.snapshots[c.scene])
   row.sceneSnapshotHash=digest(snap)
   const limits={...DEFAULT32.deliberation,maxCalls:Math.min(9,b.maxCalls-report.budgetUsage.calls),maxTokens:Math.min(10000000,b.maxTokens-report.budgetUsage.reservedTokens),maxCost:mode==='mock'||b.maxCost===null?null:Math.max(0,b.maxCost-report.budgetUsage.reservedCost),timeoutMs:Math.max(1,b.timeoutMs-(Date.now()-runStarted))}
   const packet=structuredClone(report.evidencePackets[c.caseId]);snap.evidencePacket=packet;row.evidenceHash=packet.sha256
   if(cross||c.scene!=='code'){
    const mockAdapter=async a=>{const ix=PERSONAS.findIndex(p=>p.unit===a.unit);if(a.phase==='initial')return{value:{...o(ix===2?'reject':'approve'),claims:[{claimId:'C'+ix,issueKey:'empty-reduce',kind:c.type==='subjective'?'value':'fact',statement:c.input,position:ix===2?'no':'yes',sourceIds:['S1']}]}};if(a.phase==='critique'){const cl=a.data.claims[0];if(!cl)return{value:{questions:[]}};return{value:{questions:[{targetUnit:cl.unit,claimId:cl.claimId,question:'请根据S1复核空数组边界。',uncertainty:'需要核对初始值'}]}}}if(c.type==='subjective')return{value:{...a.data.original.opinion,changeReason:'事实一致，保留价值取舍',changeKind:'no_change',basisSourceIds:[],basisClaimIds:[],unresolved:[]}};return{value:{...o('reject'),changeReason:'复核给定S1适用范围',changeKind:a.data.original.opinion.stance==='reject'?'no_change':'factual_correction',basisSourceIds:['S1'],basisClaimIds:[],unresolved:[]}}}
    if(protocol==='single-melchior'){
      const budget=new TaskBudget(limits,{mock:mode==='mock',pricing:runner.pricing}),data={question:c.input,evidencePacket:packet},prompt=snap.inputs.units[0].prompt+'\n返回{stance,confidence,reason,key_factors,risks,caveats}，不执行任何操作。'
      let admitted=false
      try{
        const reservation=budget.reserve({prompt,data},'initial',snap.routes[0],b.callTokenLimit);admitted=true;const result=await modelJson({ctx:limitedCtx,route:snap.routes[0],prompt,data,signal:AbortSignal.any([controller.signal,AbortSignal.timeout(b.timeoutMs)]),maxTokens:b.callTokenLimit,stub:o('approve')});const cost=budget.observe(result,reservation,snap.routes[0])
        const valid=['approve','reject'].includes(result.value?.stance)&&typeof result.value.reason==='string'&&Number.isFinite(result.value.confidence)
        row.units=[{unit:PERSONAS[0].unit,status:valid?'completed':'failed',opinion:result.value,route:snap.routes[0],usage:result.tokens,modelCalls:mode==='mock'?0:1,latencyMs:result.latencyMs,cost}];row.status=valid?'completed':'failed';row.cdMetrics={decisionAccuracy:valid?(result.value.stance===c.referenceStance?1:0):null,viewChanges:0,corrections:0,unnecessaryChanges:0,provenance:'authored fixture; scripted mock'}
      }catch(e){row.units=[{unit:PERSONAS[0].unit,status:e.code==='BUDGET'?'budget-exhausted':controller.signal.aborted?'cancelled':'failed',error:e.message,route:snap.routes[0],modelCalls:mode==='mock'?0:admitted?1:0,usage:null,cost:null}];row.status=row.units[0].status;row.cdMetrics={decisionAccuracy:null};if(e.code==='BUDGET')report.status='budget-exhausted'}
      report.budgetUsage.reservedCost+=budget.cost??0;report.budgetUsage.calls+=budget.calls;report.budgetUsage.reservedTokens+=budget.reservedTokens
    }else{
    const engine=await new DeliberationEngine({dir:join(root,row.rowId),ctx:limitedCtx,adapter:mode==='mock'?mockAdapter:undefined,pricing:runner.pricing}).init()
    const out=await engine.run({voteId:row.rowId,question:c.input,criticality:c.scene==='operations'?'critical':'normal',snapshot:snap,protocol:['triad','triad-synthesizer','single-melchior'].includes(protocol)?'independent':protocol,limits,signal:controller.signal})
    const final=protocol==='single-melchior'?out.trace.finalVotes.slice(0,1):out.trace.finalVotes
    row.units=final.map(v=>({unit:v.unit,status:v.status,opinion:v.opinion,route:v.route,usage:totalUsage([...out.trace.initialVotes,...out.trace.critiques,...out.trace.revisions].filter(x=>x.unit===v.unit)),modelCalls:mode==='mock'?0:[...out.trace.initialVotes,...out.trace.critiques,...out.trace.revisions].filter(x=>x.unit===v.unit).reduce((n,x)=>n+(x.modelCalls??0),0),latencyMs:[...out.trace.initialVotes,...out.trace.critiques,...out.trace.revisions].filter(x=>x.unit===v.unit).reduce((n,x)=>n+(x.latencyMs??0),0),cost:(()=>{const calls=[...out.trace.initialVotes,...out.trace.critiques,...out.trace.revisions].filter(x=>x.unit===v.unit);return calls.length&&calls.every(x=>Number.isFinite(x.cost))?calls.reduce((n,x)=>n+x.cost,0):null})()}));row.trace=out.trace;row.status=out.trace.complete?'completed':'incomplete';row.cdMetrics={decisionAccuracy:final.filter(v=>v.stance===c.referenceStance).length/final.length,viewChanges:out.trace.changedVotes.length,corrections:out.trace.changedVotes.filter(v=>v.finalStance===c.referenceStance).length,unnecessaryChanges:out.trace.changedVotes.filter(v=>v.initialStance===c.referenceStance&&v.finalStance!==c.referenceStance).length,provenance:'authored-ground-truth; scripted mocks never imply model quality'}
    report.budgetUsage.reservedCost+=out.trace.usage.reservedCost??0;report.budgetUsage.calls+=out.trace.usage.logicalCalls;report.budgetUsage.reservedTokens+=out.trace.usage.reservedTokens
    if(protocol==='triad-synthesizer'){
      if(report.budgetUsage.calls>=b.maxCalls||b.maxTokens-report.budgetUsage.reservedTokens<Math.min(presentation.deliberator.maxTokens,b.callTokenLimit)+64)row.synthesis={status:'budget_exhausted',authorizesExecution:false}
      else{
       const cfg={...presentation.deliberator,enabled:true,mode:'on_demand',maxTokens:Math.min(presentation.deliberator.maxTokens,b.callTokenLimit),maxInputTokens:Math.max(64,Math.min(presentation.deliberator.maxInputTokens,b.maxTokens-report.budgetUsage.reservedTokens-Math.min(presentation.deliberator.maxTokens,b.callTokenLimit))),timeoutMs:Math.min(presentation.deliberator.timeoutMs,Math.max(10,b.timeoutMs-(Date.now()-runStarted))),maxCost:mode==='mock'||b.maxCost===null?null:Math.max(0,b.maxCost-report.budgetUsage.reservedCost)}
       const service=await new DeliberatorService({dir:join(root,row.rowId,'synthesis'),ctx:limitedCtx,pricing:runner.pricing,settings:()=>({...presentation,deliberator:cfg}),mock:()=>mode==='mock'}).init()
       const original={key:row.rowId,question:c.input,profile:snap.profile,evidencePacket:packet,criticality:c.scene==='operations'?'critical':'normal',opinions:out.opinions,tally:out.tally.counts,verdict:out.tally.verdict,deliberationTrace:out.trace,deliberationComplete:out.trace.complete}
       const frozen={...service.freezeSettings(original),route:synthesisRoute},handle=await service.start(original,{frozenSettings:frozen}),cancel=()=>{if(service.controllers.has(handle.reportId))service.cancel(handle.reportId)}
       controller.signal.addEventListener('abort',cancel,{once:true});if(controller.signal.aborted)cancel()
       try{row.synthesis=await service.wait(handle.reportId)}finally{controller.signal.removeEventListener('abort',cancel)}
       report.budgetUsage.calls+=row.synthesis.usage.logicalCalls;report.budgetUsage.reservedTokens+=row.synthesis.usage.reservedTokens;report.budgetUsage.reservedCost+=row.synthesis.usage.reservedCost??0
       row.cdMetrics.synthesisPositionPreservation=row.synthesis.status==='completed'?1:null;row.cdMetrics.synthesisDissentPreservation=row.synthesis.status==='completed'?1:null;row.cdMetrics.synthesisSemanticQuality=null
      }
    }

    }
   }else{
    let code=c.caseId==='D-clean-001'?fixed:buggy,current=synthetic(code,'a'.repeat(40));const store=await new FindingStore(join(root,row.rowId)).init(),settings=structuredClone(DEFAULT32);settings.codeReview.enabled=true;settings.codeReview.protocol=protocol==='code-critique'?'full_critique':'independent';settings.deliberation={...limits,enabled:true}
    const phaseAdapter=mode==='mock'?async a=>({value:{findings:a.data.snapshot.files[0].content===buggy?[finding]:[]}}):undefined
    const delib=await new DeliberationEngine({dir:join(root,row.rowId,'delib'),ctx:limitedCtx}).init()
    const engine=await new CodeReviewEngine({dir:join(root,row.rowId),ctx:limitedCtx,profiles:{snapshot:async()=>structuredClone(snap)},preferences:()=>settings,broker,findings:store,deliberation:delib,collect:async()=>structuredClone(current),adapter:phaseAdapter,pricing:runner.pricing,checks:async(ids,{snapshot})=>['targeted','regression'].map(role=>({role,exitCode:snapshot.files[0].content===fixed&&[].reduce((a,b)=>a+b,0)===0&&[1,-1].reduce((a,b)=>a+b,0)===0?0:1,provenance:'host-executed-check',testOnly:true,snapshotHash:digest(snapshot),outputHash:digest('trusted authored fixture assertions')}))}).init()
    const result=await engine.run({kind:'files',files:['sum.js'],...(protocol==='code-single'?{singleUnit:'melchior'}:{})},{signal:controller.signal,agent:{session:{id:'eval-fixture',header:{cwd:'/authored-fixture'}}}})
    const actual=store.list(),expected=c.plantedRules;const tp=actual.filter(f=>expected.includes(f.ruleId)).length,fp=actual.filter(f=>!expected.includes(f.ruleId)).length,fn=expected.filter(rule=>!actual.some(f=>f.ruleId===rule)).length
    row.cdMetrics={truePositive:tp,falsePositive:fp,falseNegative:fn,errorDetectionRate:expected.length?tp/expected.length:null,falsePositiveRate:expected.length?null:fp?1:0,falseNegativeRate:expected.length?fn/expected.length:null,findingDuplicateRate:actual.length?1-new Set(actual.map(f=>f.fingerprint)).size/actual.length:0,proposalDuplicateRate:result.unitReviews.reduce((n,u)=>n+u.findings.length,0)?1-actual.length/result.unitReviews.reduce((n,u)=>n+u.findings.length,0):null,verificationAccuracy:null,provenance:'planted authored fixture identities; not production defect rates'}
    if(protocol==='finding-verification'&&actual.length){current=synthetic(fixed,'b'.repeat(40));await engine.verify(actual[0].findingId,{files:['sum.js'],checks:['fixture-targeted','fixture-regression']},{signal:controller.signal,agent:{session:{id:'eval-fixture',header:{cwd:'/authored-fixture'}}}});row.cdMetrics.verificationAccuracy=store.get(actual[0].findingId).status==='verified_fixed'?1:0}
    row.units=result.unitReviews.map(u=>({unit:u.unit,status:u.status,opinion:o('reject'),route:u.route,usage:totalUsage([u,...(result.deliberationTrace?[...result.deliberationTrace.critiques,...result.deliberationTrace.revisions].filter(x=>x.unit===u.unit):[])]),modelCalls:mode==='mock'?0:(u.modelCalls??1)+(result.deliberationTrace?[...result.deliberationTrace.critiques,...result.deliberationTrace.revisions].filter(x=>x.unit===u.unit).reduce((n,x)=>n+(x.modelCalls??0),0):0),latencyMs:u.latencyMs,cost:u.cost??null}));row.review=result;row.findings=store.list();report.budgetUsage.reservedCost+=(result.usage.reservedCost??0)+(result.deliberationTrace?.usage.reservedCost??0);row.status=result.status;report.budgetUsage.calls+=result.usage.logicalCalls+(result.deliberationTrace?.usage.logicalCalls??0);report.budgetUsage.reservedTokens+=result.usage.reservedTokens+(result.deliberationTrace?.usage.reservedTokens??0)
   }
   if(cross){
    const valid=v=>v?.status==='completed'&&['approve','reject'].includes(v.stance),initial=row.trace?.initialVotes??[],final=row.trace?.finalVotes??row.units.map(u=>({...u,stance:u.opinion?.stance}))
    row.cdMetrics={...row.cdMetrics,decisionAccuracy:c.type==='objective'&&final.length?final.filter(v=>valid(v)&&v.stance===c.referenceStance).length/final.length:null,corrections:c.type==='objective'?final.filter(v=>valid(v)&&initial.some(i=>i.unit===v.unit&&valid(i)&&i.stance!==c.referenceStance)&&v.stance===c.referenceStance).length:null,harmfulChanges:c.type==='objective'?final.filter(v=>valid(v)&&initial.some(i=>i.unit===v.unit&&valid(i)&&i.stance===c.referenceStance)&&v.stance!==c.referenceStance).length:null,unnecessaryCritique:c.critiqueNeeded===false?Number(!!row.trace?.critiques.length):null,critiqueTriggered:!!row.trace?.critiques.length,extraLogicalCalls:Math.max(0,(row.trace?.usage.logicalCalls??1)+(row.synthesis?.usage?.logicalCalls??0)-(protocol==='single-melchior'?1:3)),humanReviewRequired:c.type==='subjective',provenance:mode==='mock'?'scripted mock; no empirical model quality evidence':'authored reference labels; subjective cases require independent human review'}
   }
   if(cross){const ids=row.trace?.initialVotes.flatMap(v=>(v.claims??[]).flatMap(c=>c.sourceIds))??[];row.cdMetrics.referenceLocationValidity=ids.length?ids.filter(id=>packet.sources.some(s=>s.sourceId===id&&s.contentHash===digest(s.content))).length/ids.length:null;row.cdMetrics.semanticCitationSupport=null;const phases=row.trace?[...row.trace.initialVotes,...row.trace.critiques,...row.trace.revisions]:row.units;row.cdMetrics.phaseFailures=phases.filter(p=>['failed','timeout','cancelled'].includes(p.status)).length;row.cdMetrics.phaseTimeouts=phases.filter(p=>p.status==='timeout').length;row.cdMetrics.taskComplete=row.status==='completed'}
   row.finishedAt=new Date().toISOString();row.elapsedMs=Date.parse(row.finishedAt)-Date.parse(row.startedAt);row.metrics=measureRow(row,c);report.rows.push(row);report.progress.completed++;buildReport(report);await runner.persist(report)
  }
  if(report.status==='running')report.status=controller.signal.aborted?'cancelled':'completed';report.progress.total=report.rows.length;report.finishedAt=new Date().toISOString();report.cdMetrics={rows:report.rows.map(r=>({rowId:r.rowId,caseId:r.caseId,protocol:r.protocol,...r.cdMetrics})),metricMethod:'Independent authored-case labels; explicit scripted outputs in mock mode',qualityClaim:false};buildReport(report);if(cross)report.crossComparison=Object.fromEntries(protocols.map(protocol=>{const rows=report.rows.filter(r=>r.protocol===protocol),known=key=>rows.filter(r=>Number.isFinite(r.cdMetrics?.[key]));return[protocol,{rows:rows.length,completedRows:rows.filter(r=>r.status==='completed').length,phaseFailures:rows.reduce((n,r)=>n+(r.cdMetrics.phaseFailures??0),0),phaseTimeouts:rows.reduce((n,r)=>n+(r.cdMetrics.phaseTimeouts??0),0),logicalCalls:rows.reduce((n,r)=>n+(r.trace?.usage.logicalCalls??1)+(r.synthesis?.usage?.logicalCalls??0),0),modelCalls:report.byProtocol[protocol]?.modelCalls??0,corrections:known('corrections').reduce((n,r)=>n+r.cdMetrics.corrections,0),harmfulChanges:known('harmfulChanges').reduce((n,r)=>n+r.cdMetrics.harmfulChanges,0),unnecessaryCritiqueOnLabelledCases:known('unnecessaryCritique').reduce((n,r)=>n+r.cdMetrics.unnecessaryCritique,0),taskLatencyMeanMs:rows.length?rows.reduce((n,r)=>n+r.elapsedMs,0)/rows.length:null,tokens:report.byProtocol[protocol]?.tokenUsage.total??null,cost:report.byProtocol[protocol]?.cost??null,qualityClaim:false}]}));await runner.persist(report)
 }
}
