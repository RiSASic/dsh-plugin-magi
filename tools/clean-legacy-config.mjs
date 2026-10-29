/** Remove inactive MAGI settings only. Historical ledgers and observed usage are never rewritten. */
import assert from 'node:assert/strict'
import {readFile,writeFile,realpath} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
export const LEGACY_LIMIT_FIELDS=new Set(['maxTokens','maxInputTokens','maxCost','maxTokensPerTask','callTokenLimit','dailyMaxTokens','monthlyMaxTokens','dailyMaxCost','monthlyMaxCost','dailyMaxCalls','monthlyMaxCalls','budgets'])
export function cleanLegacyLimits(value){
 if(Array.isArray(value))return value.map(cleanLegacyLimits)
 if(!value||typeof value!=='object')return value
 return Object.fromEntries(Object.entries(value).filter(([k])=>!LEGACY_LIMIT_FIELDS.has(k)).map(([k,v])=>[k,cleanLegacyLimits(v)]))
}
export async function cleanLegacyConfig({profile,cli,backup}){
 profile=await realpath(profile);const proof=JSON.parse(await readFile(join(backup,'backup.json'),'utf8'));assert.equal(proof.restoreVerified,true);assert.ok(proof.entries.some(e=>e.source===profile))
 const yaml=createRequire(cli)('js-yaml'),path=join(profile,'cordis.patch.yml'),raw=await readFile(path,'utf8'),patch=yaml.load(raw),changed=[]
 for(const e of patch)if(e.id==='magi'||e.id?.startsWith('magi-')){const clean=cleanLegacyLimits(e.config);if(JSON.stringify(clean)!==JSON.stringify(e.config)){e.config=clean;changed.push('cordis.patch.yml:'+e.id)}}
 if(changed.length){
  // Preserve every non-MAGI byte in the Host patch, including comments and credentials.
  let inMagi=false
  const projected=raw.split('\n').filter(line=>{const m=/^- id: (.*)$/.exec(line);if(m)inMagi=/^magi(?:-|$)/.test(m[1].trim());const field=/^\s+([A-Za-z][A-Za-z0-9]*):\s*[^\n]*$/.exec(line);return !(inMagi&&field&&LEGACY_LIMIT_FIELDS.has(field[1]))}).join('\n')
  assert.deepEqual(yaml.load(projected),patch,'Non-scalar legacy patch requires an explicit reviewed migration')
  await writeFile(path,projected,{mode:0o600})
 }
 for(const file of ['settings.json','preferences31.json','preferences32.json','v3/policy.json']){
  const p=join(profile,'.magi/settings',file),before=await readFile(p,'utf8').catch(e=>{if(e.code==='ENOENT')return null;throw e});if(before===null)continue
  const value=JSON.parse(before),after=cleanLegacyLimits(value)
  if(JSON.stringify(value)!==JSON.stringify(after)){await writeFile(p,JSON.stringify(after,null,2)+'\n',{mode:0o600});changed.push(file)}
 }
 return{removedInactiveFieldsOnly:true,changed,ledgerRewritten:false}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){const [profile,cli,backup]=process.argv.slice(2);console.log(JSON.stringify(await cleanLegacyConfig({profile,cli,backup})))}
