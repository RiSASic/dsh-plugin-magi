import { digest } from './v3-state.js'
/** Versioned rules classify public claims, never infer truth from votes or confidence. */
export const DETECTOR_VERSION='magi-disagreement-2.1.0'
const uniq=xs=>[...new Set(xs)]
const riskRanks={low:0,medium:1,high:2,critical:3}
export function detectDisagreements(votes,packet,{checkCriticalEvidenceConflict=true}={}){
 const argumentOnly=!packet
 const issues=[],claims=votes.filter(v=>v.status==='completed').flatMap(v=>v.claims??[]),sources=new Map((packet?.sources??[]).map(s=>[s.sourceId,s]))
 const inspectable=ids=>ids.some(id=>{const s=sources.get(id);return s&&typeof s.content==='string'&&s.content.trim().length>0})
 const add=d=>issues.push({disagreementId:'DG-'+(issues.length+1),...d,detectorVersion:DETECTOR_VERSION})
 for(let i=0;i<claims.length;i++)for(let j=i+1;j<claims.length;j++){
  const a=claims[i],b=claims[j];if(a.unit===b.unit||a.issueKey!==b.issueKey)continue
  const kind=a.kind===b.kind?a.kind:'reasoning',sourceIds=uniq([...a.sourceIds,...b.sourceIds])
  const opposite=a.position!=='unknown'&&b.position!=='unknown'&&a.position!==b.position
  const riskGap=kind==='risk'&&a.riskLevel&&b.riskLevel?Math.abs(riskRanks[a.riskLevel]-riskRanks[b.riskLevel]):0
  const conflict=kind==='risk'?riskGap>=2:opposite
  const material=conflict&&!['value','wording'].includes(kind)
  add({kind:conflict?kind:kind==='value'?'value':'wording',claimIds:[a.claimId,b.claimId],units:[a.unit,b.unit],sourceIds,conflict:!!conflict,actionable:!!material&&(argumentOnly||inspectable(sourceIds)),basis:material?'structured-model-reports; not independently established truth':'value-or-wording-difference',limitation:argumentOnly?'argument_only_not_externally_verified':material&&!inspectable(sourceIds)?'no_inspectable_evidence':null})
 }
 for(const c of claims){
  const missing=c.sourceIds.filter(id=>!sources.has(id))
  if(missing.length)add({kind:'evidence',claimIds:[c.claimId],units:[c.unit],sourceIds:missing,basis:argumentOnly?'reported-reference-unavailable; not externally checked':'citation-source-not-found',conflict:true,actionable:true})
  if(c.kind==='omission'&&c.position==='yes')add({kind:'omission',claimIds:[c.claimId],units:uniq([c.unit,...claims.filter(x=>x.issueKey===c.issueKey).map(x=>x.unit)]),sourceIds:c.sourceIds,basis:'reported-critical-omission; requires verification',conflict:true,actionable:argumentOnly||inspectable(c.sourceIds)})
 }
 if(checkCriticalEvidenceConflict)for(const c of packet?.claims??[]){
  if(!['conflicting','refuted'].includes(c.supportStatus))continue
  // A packet conflict matters here only when a unit actually relies on that material.
  const linked=claims.filter(x=>x.evidenceClaimIds?.length?x.evidenceClaimIds.includes(c.claimId):x.sourceIds.some(id=>c.sourceIds?.includes(id)))
  if(!linked.length)continue
  add({kind:'evidence',claimIds:uniq([c.claimId,...linked.map(x=>x.claimId)]),units:uniq(linked.map(x=>x.unit)),sourceIds:c.sourceIds??[],basis:'frozen-evidence-status',conflict:true,actionable:inspectable(c.sourceIds??[]),supportStatus:c.supportStatus})
 }
 return issues
}
export class DisagreementDetector{
 inspect(votes,packet,limits,{protocol='selective_critique'}={}){
  const disagreements=detectDisagreements(votes,packet,limits),selected=disagreements.filter(d=>d.actionable&&limits.triggers.includes(d.kind))
  const trigger=protocol==='full_critique'||selected.length>0
  const reason=protocol==='independent'?'independent_protocol':protocol==='full_critique'?'explicit_full_critique':selected.length?(!packet?'material_argument_disagreement':'material_inspectable_disagreement'):disagreements.some(d=>d.actionable)?'trigger_type_disabled':disagreements.some(d=>d.conflict&&!d.actionable&&!['value','wording'].includes(d.kind))?'insufficient_verifiable_evidence':'no_material_disagreement'
  return {disagreements,decision:{trigger:protocol!=='independent'&&trigger,reason,disagreementType:uniq(selected.map(d=>d.kind)),relatedClaimIds:uniq(selected.flatMap(d=>d.claimIds)),relatedEvidenceIds:uniq(selected.flatMap(d=>d.sourceIds)),relatedUnits:uniq(selected.flatMap(d=>d.units)),detectorVersion:DETECTOR_VERSION,budgetDecision:'pending'}}
 }
}

/** Deterministic document-location check, limited to the already authorized frozen packet. */
export function inspectEvidenceReferences(disagreement,packet){
 const locations=(disagreement.sourceIds??[]).map(sourceId=>{
  const source=packet?.sources?.find(s=>s.sourceId===sourceId)
  return {sourceId,exists:!!source,locator:source?.locator??null,retrievedAt:source?.retrievedAt??null,contentHash:source?.contentHash??null,hashMatches:source?.contentHash?digest(source.content??'')===source.contentHash:null}
 })
 return {status:'checked',method:'frozen-evidence-location-sha256-v1',locations,semanticSupport:'not_established',limitations:['定位和哈希有效不代表来源支持主张；事实纠错仍需要内容核验']}
}
