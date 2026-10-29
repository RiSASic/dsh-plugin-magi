/** Claims are auxiliary. Invalid claims must never invalidate a binary vote. */
const kinds=new Set(['fact','evidence','reasoning','risk','omission','value','wording'])
export const CLAIM_EXTRACTION_PROMPT='仅将 original 已公开意见结构化，不重新表决，不添加事实或外部证据。返回 {stance,claims:[{claimId,statement,kind,issueKey,position,sourceIds,evidenceClaimIds,riskLevel}]}。stance 必须原样保留。statement 必须逐字复制 reason/key_factors/risks/caveats 中的完整短句，保留否定词、条件与风险。issueKey 是可比较的具体论题；position 是对此论题的 yes/no/unknown，不是投票。所有实质理由必须被完整覆盖。不能无损提取时返回 claims:[]。不得把概括或推测当原文，不得新建证据引用。'
export function structuredClaims(value,unit,packet,{requireCoverage=false}={}){
 try{
  const claims=value?.claims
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
