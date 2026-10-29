/** Claims are auxiliary. Invalid claims must never invalidate a binary vote. */
const kinds=new Set(['fact','evidence','reasoning','risk','omission','value','wording'])
export const CLAIM_EXTRACTION_PROMPT='将 original 已公开意见按字段结构化 不重新表决 不添加事实 不复制或改写正文。只返回合法 JSON 例如 {"stance":"approve","claims":[{"field":"reason","issueKey":"具体可比较论题","kind":"reasoning","position":"unknown"}]}。stance 必须原样保留。field 只能 reason/key_factors/risks/caveats；数组字段必须提供从零开始的 index。每个非空原字段至少引用一次，包括全部数组元素，最多8项。正文由程序逐字读取字段，禁止返回替代正文。kind 仅 fact/evidence/reasoning/risk/omission/value/wording；position 仅 yes/no/unknown，表示具体论题而非 stance。论题不确定时 position=unknown。不能完整、可信地结构化时 claims=[]。sourceIds/evidenceClaimIds 不得新增。'
export function publicOpinion(value){return Object.fromEntries(['stance','confidence','reason','key_factors','risks','caveats'].map(k=>[k,value[k]]))}
export function materializeExtractedClaims(original,claims,unit){
 if(!Array.isArray(claims))return claims
 return claims.map((c,i)=>{
  if(!c||typeof c!=='object'||!('field' in c))return c
  if(!['reason','key_factors','risks','caveats'].includes(c.field))throw new Error('extraction-invalid-field')
  const field=original[c.field],statement=Array.isArray(field)?Number.isSafeInteger(c.index)?field[c.index]:undefined:field
  if(typeof statement!=='string'||!statement.trim())throw new Error('extraction-invalid-field-index')
  if(c.statement!==undefined&&c.statement!==statement)throw new Error('extraction-text-mismatch')
  return {...c,claimId:c.claimId??unit+'-extract-'+i,statement,sourceIds:c.sourceIds??[],evidenceClaimIds:c.evidenceClaimIds??[]}
 })
}

export function structuredClaims(value,unit,packet,{requireCoverage=false}={}){
 try{
  const claims=materializeExtractedClaims(value,value?.claims,unit)
  if(!Array.isArray(claims)||!claims.length||claims.length>8)throw new Error('claims-missing-or-invalid')
  const publicText=[value.reason,...(value.key_factors??[]),...(value.risks??[]),value.caveats].filter(x=>typeof x==='string'&&x.trim())
  const ids=new Set()
  const result=claims.map(c=>{
   if(!c||typeof c!=='object'||typeof c.claimId!=='string'||!c.claimId.trim()||c.claimId.length>100||ids.has(c.claimId)||!kinds.has(c.kind)||typeof c.issueKey!=='string'||!c.issueKey.trim()||c.issueKey.length>100||!['yes','no','unknown'].includes(c.position)||typeof c.statement!=='string'||!c.statement.trim()||c.statement.length>1000)throw new Error('claims-invalid-structure')
   ids.add(c.claimId)
   // Exact spans prevent invented or contradictory repairs. Whole public fields must be
   // covered below, so a negation/condition cannot be dropped by quoting a subphrase.
   if(!publicText.some(s=>s.includes(c.statement)))throw new Error('claims-not-grounded-in-public-opinion')
   for(const [field,allowed]of [['sourceIds',packet?.sources?.map(s=>s.sourceId)??[]],['evidenceClaimIds',packet?.claims?.map(c=>c.claimId)??[]]])if(!Array.isArray(c[field]??[])||(c[field]??[]).some(id=>!allowed.includes(id)))throw new Error('claims-invalid-evidence-reference')
   return{...c,unit,sourceIds:c.sourceIds??[],evidenceClaimIds:c.evidenceClaimIds??[],riskLevel:['low','medium','high','critical'].includes(c.riskLevel)?c.riskLevel:null}
  })
  if(requireCoverage&&publicText.some(s=>!result.some(c=>c.statement.includes(s))))throw new Error('claims-incomplete-public-opinion')
  return{claims:result,structuredClaimsAvailable:true,claimsOrigin:'initial-verbatim'}
 }catch(error){return{claims:[],structuredClaimsAvailable:false,claimsError:error.message}}
}
