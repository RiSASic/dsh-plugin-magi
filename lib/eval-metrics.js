/** Scores are tied to outputs and observations; no self-grading by evaluated models. */
import { digest } from './v3-state.js'
const validContract = o => o && ['approve','reject'].includes(o.stance) && typeof o.reason === 'string' && Number.isFinite(o.confidence) && o.confidence>=0 && o.confidence<=1 && Array.isArray(o.risks) && Array.isArray(o.key_factors) && typeof o.caveats === 'string'
export function measureRow(row, testCase) {
  const units = row.units ?? [], successful = units.filter(u => u.status === 'completed')
  const contract = u => validContract(u.opinion)
  const stances = successful.map(u=>u.opinion?.stance)
  const riskMentions = (testCase.keyRisks ?? []).map(r => ({ riskId:r.id, matched:successful.some(u=>new RegExp(r.pattern,'iu').test(JSON.stringify(u.opinion))), method:'keyword-screen-only', source:`cases:${testCase.caseId}:keyRisks:${r.id}` }))
  return {
    contractValid:units.length?units.filter(contract).length/units.length:null,
    stanceDisagreement:stances.length>1 ? new Set(stances).size>1 : null,
    riskMentions,
    factAccuracy:null, unsupportedAssertions:null, citationValidity:null, criticalRiskRecognition:null, improvementQuality:null,
    subjectiveCorrectness:testCase.type==='subjective'?null:undefined,
    semanticAssessment:'pending-independent-human-review',
    outputSha256:digest(units.map(u=>({unit:u.unit,opinion:u.opinion??null,error:u.error??null}))),
    provenance:{contractValid:'deterministic-output-schema-v1',stanceDisagreement:'recorded-unit-stances',riskMentions:'keyword-screen-v1; not semantic correctness',semantic:'no independent annotation available'},
  }
}
export function summarize(rows) {
  const units=rows.flatMap(r=>r.units??[]), complete=units.filter(u=>u.status==='completed'), failed=units.filter(u=>u.status==='failed'), timeouts=units.filter(u=>u.status==='timeout')
  const totalTokens=units.map(u=>u.usage?.totalTokens), knownTokens=totalTokens.filter(Number.isFinite)
  const costs=units.filter(u=>u.modelCalls>0).map(u=>u.cost)
  const vals=k=>rows.map(r=>r.metrics?.[k]).filter(v=>typeof v==='number')
  const avg=a=>a.length?a.reduce((s,n)=>s+n,0)/a.length:null
  const contract=units.filter(u=>['completed','failed','timeout'].includes(u.status)).map(u=>validContract(u.opinion)?1:0), latencies=units.map(u=>u.latencyMs).filter(Number.isFinite)
  const disagreement=rows.filter(r=>typeof r.metrics?.stanceDisagreement==='boolean')
  const attempted=units.filter(u=>['completed','failed','timeout'].includes(u.status));const errorRate=attempted.length?(failed.length+timeouts.length)/attempted.length:null
  // Wilson interval for observed failures; units sharing a task are correlated.
  const n=attempted.length,p=errorRate,z=1.96,d=n?1+z*z/n:null
  const center=n?(p+z*z/(2*n))/d:null,half=n?z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d:null
  return {completedRows:rows.filter(r=>r.status==='completed').length,rows:rows.length,units:units.length,successfulUnits:complete.length,modelCalls:units.reduce((s,u)=>s+(u.modelCalls??0),0),failureRate:errorRate,timeoutRate:attempted.length?timeouts.length/attempted.length:null,cancelledUnits:units.filter(u=>u.status==='cancelled').length,budgetStoppedUnits:units.filter(u=>u.status==='budget-exhausted').length,contractValidity:avg(contract),stanceDisagreement:disagreement.length?disagreement.filter(r=>r.metrics.stanceDisagreement).length/disagreement.length:null,repeatConsistency:null,tokenUsage:{knownTotal:knownTokens.reduce((s,n)=>s+n,0),unknownUnits:totalTokens.length-knownTokens.length,total:totalTokens.length&&knownTokens.length===totalTokens.length?knownTokens.reduce((s,n)=>s+n,0):null},cost:costs.length&&costs.every(Number.isFinite)?costs.reduce((s,n)=>s+n,0):null,latencyMs:{mean:avg(latencies),max:latencies.length?Math.max(...latencies):null},factAccuracy:avg(vals('factAccuracy')),unsupportedAssertions:vals('unsupportedAssertions').length?vals('unsupportedAssertions').reduce((a,b)=>a+b,0):null,citationValidity:avg(vals('citationValidity')),criticalRiskRecognition:avg(vals('criticalRiskRecognition')),improvementQuality:avg(vals('improvementQuality')),uncertainty:{failureRateWilson95:n?[Math.max(0,center-half),Math.min(1,center+half)]:null,sampleUnits:n,note:'Descriptive interval only. Units and repeated cases are correlated; no protocol superiority inference.'}}
}
function includeSynthesis(summary,rows){
  const attachments=rows.map(r=>r.synthesis).filter(Boolean)
  if(attachments.length){const usage=attachments.map(r=>r.usage).filter(Boolean);summary.synthesizer={reports:attachments.length,completed:attachments.filter(r=>r.status==='completed').length,modelCalls:usage.reduce((n,u)=>n+(u.modelCalls??0),0),reservedTokens:usage.reduce((n,u)=>n+(u.reservedTokens??0),0),observedTokens:usage.length&&usage.every(u=>Number.isFinite(u.observedTokens))?usage.reduce((n,u)=>n+u.observedTokens,0):null,cost:usage.length&&usage.every(u=>Number.isFinite(u.cost))?usage.reduce((n,u)=>n+u.cost,0):null,semanticQuality:null};summary.modelCalls+=summary.synthesizer.modelCalls;summary.tokenUsage.total=summary.tokenUsage.total!==null&&summary.synthesizer.observedTokens!==null?summary.tokenUsage.total+summary.synthesizer.observedTokens:null;summary.cost=summary.cost!==null&&summary.synthesizer.cost!==null?summary.cost+summary.synthesizer.cost:null}

  return summary
}
export function buildReport(report) {
  report.summary=includeSynthesis(summarize(report.rows),report.rows)
  report.byScene=Object.fromEntries([...new Set(report.rows.map(r=>r.scene))].map(s=>[s,includeSynthesis(summarize(report.rows.filter(r=>r.scene===s)),report.rows.filter(r=>r.scene===s))]))
  report.byProtocol=Object.fromEntries([...new Set(report.rows.map(r=>r.protocol))].map(s=>[s,includeSynthesis(summarize(report.rows.filter(r=>r.protocol===s)),report.rows.filter(r=>r.protocol===s))]))
  report.byModel=Object.fromEntries([...new Set(report.rows.flatMap(r=>r.units.map(u=>u.route?.provider+'/'+u.route?.model)))].map(id=>{
    const rows=report.rows.map(r=>{
      const units=r.units.filter(u=>u.route?.provider+'/'+u.route?.model===id)
      const stance=units.filter(u=>u.status==='completed').map(u=>u.opinion?.stance)
      const metrics={...r.metrics,stanceDisagreement:stance.length>1?new Set(stance).size>1:null}
      if(!r.protocol.startsWith('single-'))Object.assign(metrics,{factAccuracy:null,unsupportedAssertions:null,citationValidity:null,criticalRiskRecognition:null,improvementQuality:null})
      return {...r,units,metrics}
    }).filter(r=>r.units.length)
    return [id,summarize(rows)]
  }))
  const repeated=new Map()
  for(const r of report.rows.filter(r=>r.status==='completed')){const key=r.caseId+':'+r.protocol; const a=repeated.get(key)??[]; a.push(r.units.map(u=>u.opinion?.stance??u.status).join(','));repeated.set(key,a)}
  const groups=[...repeated.values()].filter(a=>a.length>1)
  report.summary.repeatConsistency=groups.length?groups.filter(a=>new Set(a).size===1).length/groups.length:null
  report.factErrors=report.rows.filter(r=>r.metrics?.factAccuracy!==null&&typeof r.metrics?.factAccuracy==='number'&&r.metrics.factAccuracy<1).map(r=>({rowId:r.rowId,caseId:r.caseId,outputSha256:r.metrics.outputSha256,review:r.review}))
  const baseline=report.byProtocol.triad,evidence=report.byProtocol['triad-evidence']
  report.evidenceComparison=baseline&&evidence?{baseline:'triad',treatment:'triad-evidence',mode:report.mode,latencyMeanDelta:evidence.latencyMs.mean!==null&&baseline.latencyMs.mean!==null?evidence.latencyMs.mean-baseline.latencyMs.mean:null,factAccuracyDelta:evidence.factAccuracy!==null&&baseline.factAccuracy!==null?evidence.factAccuracy-baseline.factAccuracy:null,conclusion:'Descriptive paired-case observations only; semantic review and larger samples required.'}:null
  return report
}
const quote = value => '"'+String(value??'').replaceAll('"','""')+'"'
export function exportEvaluation(report,format='json',labels={}) {
  if(format==='json')return JSON.stringify(report,null,2)+'\n'
  if(format==='csv')return ['run_id,mode,case_id,scene,protocol,repeat,unit,status,model_calls,provider,model,tokens,cost,latency_ms,contract_valid,output_sha256,cd_metrics',...report.rows.flatMap(r=>r.units.map(u=>[report.runId,report.mode,r.caseId,r.scene,r.protocol,r.repeat,u.unit,u.status,u.modelCalls,u.route?.provider,u.route?.model,u.usage?.totalTokens,u.cost,u.latencyMs,r.metrics?.contractValid,r.metrics?.outputSha256,r.cdMetrics?JSON.stringify(r.cdMetrics):null].map(quote).join(',')))].join('\n')+'\n'
  if(format!=='markdown')throw new Error('Unknown export format')
  return `# ${labels.title??'MAGI evaluation'} ${report.runId}\n\n${labels.mode??'Mode'}: **${report.mode}**. ${report.mode==='mock'?'Offline synthetic outputs; not real model performance.':'Explicitly started real model evaluation.'}\n\n${labels.caseVersion??'Case version'}: ${report.caseVersion}\n\n${labels.status??'Status'}: ${report.status}\n\n| ${labels.protocol??'Protocol'} | ${labels.rows??'Rows'} | ${labels.failure??'Failure rate'} | ${labels.contract??'Contract validity'} | ${labels.latency??'Mean latency ms'} | Tokens | ${labels.cost??'Cost'} |\n|---|---:|---:|---:|---:|---:|---:|\n${Object.entries(report.byProtocol??{}).map(([p,s])=>`| ${p} | ${s.rows} | ${s.failureRate??'unknown'} | ${s.contractValidity??'unknown'} | ${s.latencyMs.mean??'unknown'} | ${s.tokenUsage.total??'unknown'} | ${s.cost??'unknown'} |`).join('\n')}\n\n${report.cdMetrics?'## C/D fixture metrics\n\n| Case | Protocol | Independently labelled fixture measurements |\n|---|---|---|\n'+report.rows.map(r=>'| '+r.caseId+' | '+r.protocol+' | '+JSON.stringify(r.cdMetrics)+' |').join('\n')+'\n\nScripted mocks are mechanism tests, never evidence of real model quality.':''}\n\n## ${labels.limitations??'Limitations'}\n\n${report.limitations.map(s=>'- '+s).join('\n')}\n\nConfidence is subjective, not a probability of correctness. Majority approval is not accuracy. See JSON export for frozen routes, evidence, output hashes, metrics provenance and independent review status.\n`
}
