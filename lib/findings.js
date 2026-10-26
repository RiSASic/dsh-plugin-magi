import { DocumentStore, digest, text } from './v3-state.js'
import { privacyCheck } from './policy.js'
import { safeFile } from './code-snapshot.js'
export const CATEGORIES=['correctness','security','concurrency','performance','maintainability','testing']
export const SEVERITIES=['critical','high','medium','low','info']
export const FINDING_STATES=['open','acknowledged','fix_pending_verification','verified_fixed','still_present','false_positive','wontfix','needs_information']
const normalize=s=>s.replace(/\s+/g,'')
export function locateFinding(raw,snapshot){
 privacyCheck(raw);if(!CATEGORIES.includes(raw.category)||!SEVERITIES.includes(raw.severity))throw new Error('Finding类别/严重度无效')
 const file=safeFile(raw.file),source=snapshot.files.find(f=>f.file===file)
 const startLine=raw.startLine,endLine=raw.endLine??startLine
 const title=text(raw.title,'title',300),description=text(raw.description,'description',4000),suggestedFix=text(raw.suggestedFix??'待人工复核','suggestedFix',4000)
 const anchor=text(raw.anchor,'anchor',2000),ruleId=text(raw.ruleId??raw.category,'ruleId',100);let symbol=text(raw.symbol??'unknown','symbol',200)
 if(!source||!Number.isInteger(startLine)||!Number.isInteger(endLine)||startLine<source.startLine||endLine<startLine||endLine>source.endLine)return{located:false,file,title,description,category:raw.category,severity:raw.severity,reason:'文件或行窗口不存在',suggestedFix}
 const excerpt=source.content.split('\n').slice(startLine-source.startLine,endLine-source.startLine+1).join('\n')
 if(!excerpt.includes(anchor)||excerpt.split(anchor).length!==2)return{located:false,file,title,description,reason:'锚点不在所指行范围',category:raw.category,severity:raw.severity,suggestedFix}
 const prefix=source.content.split('\n').slice(0,endLine-source.startLine+1).join('\n'),functions=[...prefix.matchAll(/function\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\(/g)];const actualSymbol=functions.at(-1)?.[1];if(actualSymbol){if(symbol!=='unknown'&&symbol!==actualSymbol)return{located:false,file,title,description,reason:'函数身份与代码不匹配',category:raw.category,severity:raw.severity,suggestedFix};symbol=actualSymbol}
 const semanticKey=digest({repositoryId:snapshot.repositoryId,ruleId,category:raw.category,symbol,anchor:normalize(anchor)})
 return{located:true,repositoryId:snapshot.repositoryId,commit:snapshot.commit,file,startLine,endLine,category:raw.category,severity:raw.severity,title,description,suggestedFix,ruleId,symbol,anchor,semanticKey,fingerprint:digest({semanticKey,file}),sourceHash:source.sha256,diffHash:snapshot.diffSha256,workspaceState:snapshot.workspaceState,evidence:raw.evidence??[],verification:{status:'unverified',location:'verified-against-frozen-code',defectTruth:'unverified'},status:'open'}
}
export class FindingStore{
 constructor(dir){this.doc=new DocumentStore(dir,'findings.json',{schemaVersion:1,revision:0,nextId:1,items:{}},s=>{if(s.schemaVersion!==1)throw new Error('Finding版本不兼容');for(const f of Object.values(s.items))if(!FINDING_STATES.includes(f.status))throw new Error('Finding状态损坏')})}
 async init(){await this.doc.init();return this}
 list(filter={}){return Object.values(this.doc.snapshot().items).filter(f=>(!filter.repositoryId||f.repositoryId===filter.repositoryId)&&(!filter.status||f.status===filter.status))}
 get(id){return this.doc.snapshot().items[id]??null}
 async ingest(raws,snapshot,{reviewId,actor='model',packetId,packetHash}={}){
  const candidates=raws.map(raw=>locateFinding(raw,snapshot)),leads=candidates.filter(c=>!c.located),ids=[]
  await this.doc.update(undefined,s=>{
   for(const c of candidates.filter(c=>c.located)){
    let existing=Object.values(s.items).find(f=>f.fingerprint===c.fingerprint)
    const possible=Object.values(s.items).filter(f=>f.semanticKey===c.semanticKey&&f.fingerprint!==c.fingerprint)
    if(!existing&&possible.length===1&&snapshot.renames?.some(r=>r.from===possible[0].file&&r.to===c.file))existing=possible[0]
    const timestamp=new Date().toISOString(),occurrence={reviewId,commit:snapshot.commit,file:c.file,startLine:c.startLine,endLine:c.endLine,sourceHash:c.sourceHash,diffHash:c.diffHash,packetId,packetHash,at:timestamp}
    if(existing){existing.occurrences.push(occurrence);existing.commit=c.commit;existing.file=c.file;existing.startLine=c.startLine;existing.endLine=c.endLine;existing.sourceHash=c.sourceHash;existing.fingerprint=c.fingerprint;if(existing.status==='verified_fixed'){existing.status='still_present';existing.verification={status:'unverified',reason:'再次审查报告同一缺陷，需复核'};existing.history.push({from:'verified_fixed',to:'still_present',actor,at:timestamp,reason:'新的扫描再次报告相同锚点',evidence:[occurrence]})}ids.push(existing.findingId)}
    else{const findingId='MAGI-CODE-'+String(s.nextId++).padStart(6,'0');s.items[findingId]={schemaVersion:1,findingId,...c,possibleDuplicates:possible.map(f=>f.findingId),occurrences:[occurrence],history:[{from:null,to:'open',actor,at:timestamp,reason:'结构化审查定位；问题真实性尚未验证',evidence:[occurrence]}]};ids.push(findingId)}
   }
  });return{findingIds:[...new Set(ids)],leads}
 }
 async transition(id,{status,reason,evidence=[],revision},actor,{verified=false}={}){
  if(!FINDING_STATES.includes(status))throw new Error('未知Finding状态');if(status==='verified_fixed'&&!verified)throw new Error('Agent声称修复不足以标记verified_fixed')
  if(!actor)throw new Error('缺少真实操作者身份');text(reason,'reason',4000);privacyCheck({reason,evidence})
  return this.doc.update(revision,s=>{const f=s.items[id];if(!f)throw new Error('Finding不存在');const from=f.status;if(from==='verified_fixed'&&status==='fix_pending_verification')throw new Error('已验证修复需要新证据重开');f.status=status;f.history.push({from,to:status,actor,reason,evidence,at:new Date().toISOString()});if(status==='verified_fixed')f.verification={status:'verified',method:'host-checks-and-condition-verifier',evidence};else if(['fix_pending_verification','needs_information','still_present'].includes(status))f.verification={status:'unverified',reason};return{findingId:id,status}})
 }
}
export function exportFindings(findings,format='json',labels={}){
 if(format==='json')return JSON.stringify({schemaVersion:1,findings},null,2)+'\n'
 if(format==='markdown')return '# '+(labels.title??'MAGI Code Findings')+'\n\n'+findings.map(f=>`## ${f.findingId}: ${f.title}\n\n${f.severity} / ${f.status} / ${f.verification.status}\n\n${f.file}:${f.startLine}-${f.endLine} @ ${f.commit}\n\n${f.description}\n\n${labels.fix??'Fix'}: ${f.suggestedFix}\n\n${labels.fingerprint??'Fingerprint'}: ${f.fingerprint}\n`).join('\n')
 if(format!=='sarif')throw new Error('未知导出格式')
 const rules=[...new Set(findings.map(f=>f.ruleId))].map(id=>({id,name:id,shortDescription:{text:id}}))
 return JSON.stringify({$schema:'https://docs.oasis-open.org/sarif/sarif/v2.1.0/os/schemas/sarif-schema-2.1.0.json',version:'2.1.0',runs:[{tool:{driver:{name:'MAGI',version:'3.2.0-alpha.1',rules}},results:findings.map(f=>({ruleId:f.ruleId,ruleIndex:rules.findIndex(r=>r.id===f.ruleId),level:['critical','high'].includes(f.severity)?'error':f.severity==='medium'?'warning':'note',message:{text:f.title+'\n'+f.description},locations:[{physicalLocation:{artifactLocation:{uri:f.file.split('/').map(encodeURIComponent).join('/')},region:{startLine:f.startLine,endLine:f.endLine}}}],partialFingerprints:{'magiSemantic/v1':f.fingerprint},properties:{findingId:f.findingId,severity:f.severity,status:f.status,verification:f.verification,commit:f.commit,repositoryId:f.repositoryId}}))}]},null,2)+'\n'
}
