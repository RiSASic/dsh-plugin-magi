/** Disposable DSH acceptance of real native Agent calls; optional minimal live triad. */
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,symlink,writeFile,readFile,cp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {initProfile} from '@deepseek-ai/dsh-app-boot'
import {installSuite} from './install-components.mjs'
process.umask(0o077)
const source=fileURLToPath(new URL('..',import.meta.url)),directory=resolve(process.argv[2]??'dist/magi101'),live=process.argv.includes('--live'),artifacts=resolve(process.env.MAGI_ARTIFACT_DIR??'release-artifacts/magi101/'+(live?'provider':'native-agent'))
const home=await mkdtemp(join(tmpdir(),'magi100-native-')),profile=join(home,'profiles/web'),cli=fileURLToPath(import.meta.resolve('@deepseek-ai/dsh/lib/bin.js')),yaml=createRequire(cli)('js-yaml')
const env={PATH:process.env.PATH,HOME:home,DSH_HOME:home,LANG:'C.UTF-8',npm_config_ignore_scripts:'true',npm_config_offline:'true',npm_config_verify_deps_before_run:'false'}
let host,log=''
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function until(f,label,timeout=120000){const deadline=Date.now()+timeout;while(Date.now()<deadline){const r=await f();if(r)return r;await sleep(100)}throw new Error('Timed out '+label)}
try{
 await mkdir(join(home,'profiles'));await symlink(join(source,'node_modules'),join(home,'node_modules'));await symlink(join(source,'node_modules'),join(home,'profiles/node_modules'))
 initProfile(profile,['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app'])
 await installSuite({profile,directory,cli,env});await cp(join(source,'tools/stable-host-fixture.mjs'),join(home,'acceptance.mjs'))
 let routes,providerPatch
 if(live){
  const production=resolve(process.env.MAGI_REAL_PROFILE??join(process.env.HOME,'.dsh/profiles/web')),patch=yaml.load(await readFile(join(production,'cordis.patch.yml'),'utf8'))
  routes=JSON.parse(await readFile(join(production,'.magi/settings/settings.json'),'utf8')).unitRoutes
  providerPatch=structuredClone(patch.find(e=>e.id==='llm-pi-ai'));assert.ok(providerPatch)
  const selected=new Set(Object.values(routes).map(r=>r.provider));providerPatch.config.providers=Object.fromEntries(Object.entries(providerPatch.config.providers).filter(([k])=>selected.has(k)))
  const refs=new Set(Object.values(providerPatch.config.providers).map(p=>p.apiKeyEnv).filter(Boolean)),credentials=yaml.load(await readFile(join(production,'../../.credentials.yaml'),'utf8'))
  await writeFile(join(home,'.credentials.yaml'),yaml.dump({version:credentials.version,refs:Object.fromEntries(Object.entries(credentials.refs).filter(([k])=>refs.has(k))),records:{}}),{mode:0o600})
  for(const route of Object.values(routes))delete route.maxTokens
 }
 await writeFile(join(profile,'cordis.patch.yml'),JSON.stringify([
  {insert:[{id:'stable-acceptance',name:join(home,'acceptance.mjs')},...(!live?[{id:'stable-team',name:'@deepseek-ai/dsh-experimental-agent-team'}]:[])]},
  ...(providerPatch?[providerPatch]:[]),{id:'magi-core',config:{llmMode:live?'live':'stub',stubDelayMs:0,timeoutMs:180000,...(routes?{unitRoutes:routes}:{}),dataDir:join(home,'data'),ledgerDir:join(home,'ledger')}}
 ]),{mode:0o600})
 host=spawn(process.execPath,[cli,'--profile','web','--host','127.0.0.1','--port','0','--no-open'],{cwd:home,env,stdio:['ignore','pipe','pipe']});host.stdout.on('data',d=>log+=d);host.stderr.on('data',d=>log+=d)
 const url=await until(()=>{if(host.exitCode!==null)throw new Error('Host exited '+host.exitCode);return log.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[^\s\u001b]+/)?.[0]},'host',45000),base=new URL(url).origin
 const response=await fetch(url,{redirect:'manual'}),cookie=response.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')
 async function request(path,body,method){const r=await fetch(base+path,{method:method??(body?'POST':'GET'),headers:{cookie,origin:base,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(240000)});const d=await r.json();assert.ok(r.ok,JSON.stringify(d));return d}
 const policy=await request('/magi/api/v3?resource=policy'),p=structuredClone(policy.policy);delete p.revision;delete p.sha256;p.integrationEnabled=true
 await request('/magi/api/v3?resource=policy',{revision:policy.policy.revision,policy:p})
 const checks=[]
 if(process.argv.includes('--claims-matrix')){
  const version=(await request('/magi-stable-fixture')).coreVersion
  const pref=await request('/magi/api/settings32');pref.settings.deliberation.enabled=true;pref.settings.deliberation.defaultProtocol='selective_critique';pref.settings.deliberation.timeoutMs=180000
  if(version==='1.2.0-rc.1')pref.settings.deliberation.maxCalls=12
  await request('/magi/api/settings32',{revision:pref.revision,settings:pref.settings},'PUT')
  const topics=['将公开测试笔记按日期归档并保留原文件是否可行 请说明边界条件','比较先备份再整理与直接整理公开示例文件的可验证性','为公开科研示例记录输入参数与运行日期是否有助于复现 请指出局限']
  const rows=[];await mkdir(artifacts,{recursive:true})
  for(const [index,question]of (process.argv.includes('--replay-only')?[]:topics).entries()){
   const started=Date.now(),submitted=await request('/magi/api/vote',{voteId:'magi-101-live-'+index,question,protocol:'selective_critique',criticality:'normal'})
   const r=await until(async()=>{const f=await fetch(base+'/magi/api/result?id='+submitted.id,{headers:{cookie}});return f.ok?f.json():null},'real claims '+index,240000)
   const row={index,question,coreStatus:r.coreStatus,verdict:r.verdict,coreVerdict:r.coreVerdict,enhancementStatus:r.enhancementStatus??(r.deliberationComplete?'completed-or-skipped':'incomplete'),deliberationComplete:r.deliberationComplete,stopReason:r.deliberationTrace?.stopReason,modelCalls:r.deliberationTrace?.usage?.modelCalls,extractions:r.deliberationTrace?.claimExtractions?.map(e=>({unit:e.unit,status:e.status,error:e.error,originalReason:e.originalReason})),authorizationEligible:r.authorizationEligible,elapsedMs:Date.now()-started,opinions:r.opinions.map(o=>({unit:o.unit,route:o.route,stance:o.stance,errorKey:o.errorKey,attempts:o.attempts?.length})),initialClaims:r.deliberationTrace?.initialVotes?.map(v=>({unit:v.unit,available:v.structuredClaimsAvailable,error:v.claimsError,origin:v.claimsOrigin})),enhancementErrors:[...(r.deliberationTrace?.critiques??[]),...(r.deliberationTrace?.revisions??[])].filter(x=>x.status==='failed').map(x=>({stage:x.stage,error:x.error}))}
   rows.push(row);await writeFile(join(artifacts,'result.json'),JSON.stringify({version,host:'0.4.0-rc.1',realProviders:true,executionPerformed:false,rows},null,2));await writeFile(join(artifacts,'vote-'+index+'.json'),JSON.stringify(r,null,2));console.log(JSON.stringify(row));assert.equal(r.coreStatus,'complete')
  }
  if(process.argv.includes('--replay-claims')){
   const record=process.env.MAGI_REPLAY_RECORD?JSON.parse(await readFile(process.env.MAGI_REPLAY_RECORD,'utf8')):undefined,replays=[]
   for(const [mode,missing]of [['one-missing',1],['two-missing',2],['three-missing',3],['malformed',0],['contradictory',0]]){
    const r=await request('/magi-stable-fixture',{action:'claims-replay',voteId:'magi-101-live-2',record,mode,missing});replays.push({mode,missing,...r});console.log(JSON.stringify({mode,missing,...r}));assert.equal(r.coreStatus,'complete');assert.equal(r.originalVotesPreserved,true)
    await writeFile(join(artifacts,'replay.json'),JSON.stringify({realProviderExtractions:true,initialOpinionSource:'real recorded MiMo/GLM/Qwen; initial votes never recalled',replays},null,2))
   }
  }
 }else if(process.argv.includes('--replay-synthesis')){
  const previous=JSON.parse(await readFile(join(artifacts,'failure-data-private/v33/syntheses.json'),'utf8')),r=Object.values(previous.reports).at(-1),i=r.inputSnapshot
  const record={key:i.voteId,question:i.question,context:i.context,criticality:i.criticality,verdict:i.verdict,tally:i.tally,opinions:i.finalVotes,deliberationComplete:i.complete,evidencePacket:i.evidencePacket,profile:i.profile}
  const result=await request('/magi-stable-fixture',{action:'synthesis',record});assert.equal(result.status,'completed',JSON.stringify(result));assert.equal(result.positions.length,3)
  await mkdir(artifacts,{recursive:true});await writeFile(join(artifacts,'synthesis-replay.json'),JSON.stringify({passed:true,realProvider:live,sourceVoteId:i.voteId,originalThreeVotesPreserved:true,...result},null,2));console.log(JSON.stringify({passed:true,synthesisReplay:true,artifacts}))
 }else{
 const status=await request('/magi-stable-fixture');assert.equal(status.coreVersion,'1.2.0-rc.1');assert.equal(status.promptSections.filter(s=>s.name==='magi:agent-reminder'&&s.present).length,1)
 for(const mode of (process.argv.includes('--only-critique')?[]:['vote','proposal','ordinary'])){
  const value=await request('/magi-stable-fixture',{action:'agent',mode});assert.ok(value.tools.every(t=>t.visible));assert.equal(value.reminderCount,1);assert.equal(value.reminderPresent,true)
  if(mode==='ordinary')assert.equal(value.toolResult,null)
  else{assert.equal(value.toolResult?.isError,false,JSON.stringify(value));assert.equal(value.toolResult.value.opinions.length,3);assert.ok(value.toolResult.value.opinions.every(o=>!o.errorKey),JSON.stringify(value));assert.equal(value.toolResult.value.criticality,'normal');if(mode==='proposal')assert.equal(value.toolResult.value.nextAction,'PRESENT_TO_USER')}
  checks.push({mode,...value})
 }
 if(!live)for(const kind of ['child','team']){const value=await request('/magi-stable-fixture',{action:'agent',mode:'ordinary',[kind]:true});assert.ok(value.tools.every(t=>t.visible));assert.equal(value.reminderCount,1);checks.push(value)}
 if(!process.argv.includes('--only-native')){
 // One explicit full critique + one non-voting synthesis. No stress output.
 const pref32=await request('/magi/api/settings32');pref32.settings.deliberation.enabled=true;pref32.settings.deliberation.timeoutMs=180000
 await request('/magi/api/settings32',{revision:pref32.revision,settings:pref32.settings},'PUT')
 const voted=await request('/magi-stable-fixture',{action:'tool',args:{question:'对非敏感的公开测试笔记按日期归档，并保留原始文件，是否可行？请指出一个实际边界条件。',voteId:'magi-stable-critique',protocol:'full_critique',criticality:'normal'}})
 checks.push({mode:'critique',...voted});assert.equal(voted.isError,false,JSON.stringify(voted));assert.equal(voted.result.opinions.length,3);assert.equal(voted.result.deliberationComplete,true,JSON.stringify(voted))
 const prefs=await request('/magi/api/settings');prefs.settings.deliberator.enabled=true;prefs.settings.deliberator.mode='on_demand';prefs.settings.deliberator.timeoutMs=120000
 if(routes){const route=routes.melchior;prefs.settings.deliberator.route={mode:'fixed',provider:route.provider,model:route.model,...(route.reasoningEffort?{reasoningEffort:route.reasoningEffort}:{})}}
 await request('/magi/api/settings',{revision:prefs.revision,settings:prefs.settings},'PUT')
 const synthesis=await request('/magi/api/syntheses',{action:'generate',voteId:'magi-stable-critique'})
 const report=await until(async()=>{const r=await request('/magi/api/syntheses?id='+encodeURIComponent(synthesis.reportId));return !['running','queued'].includes(r.status)?r:null},'synthesis',150000)
 checks.push({mode:'synthesis',status:report.status,error:report.error,usage:report.usage});assert.equal(report.status,'completed',JSON.stringify(report.errorDetail));assert.equal(report.canonical.positions.length,3)
 }
 await mkdir(artifacts,{recursive:true});await writeFile(join(artifacts,'result.json'),JSON.stringify({passed:true,host:'0.4.0-rc.1',version:'1.2.0-rc.1',liveProviders:live,driver:'deterministic native DSH Agent; business triad '+(live?'real Providers':'stub'),checks},null,2)+'\n')
 console.log(JSON.stringify({passed:true,liveProviders:live,checks:checks.length,artifacts}))
 }
}catch(e){await cp(join(home,'data'),join(artifacts,'failure-data-private'),{recursive:true}).catch(()=>{});await mkdir(artifacts,{recursive:true});await writeFile(join(artifacts,'failure-private.log'),log+'\n'+e.stack);console.error(String(e.message).slice(0,2000));process.exitCode=1}
finally{if(host&&host.exitCode===null){const exited=once(host,'exit');host.kill('SIGTERM');await Promise.race([exited,sleep(10000)]);if(host.exitCode===null)throw new Error('Host did not stop normally; no force kill')}await rm(home,{recursive:true,force:true})}
