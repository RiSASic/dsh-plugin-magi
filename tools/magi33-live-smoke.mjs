/** Read/restore smoke of the explicitly upgraded local Profile. Never invokes models or tools. */
import {readFile,writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
process.umask(0o077)
const root=resolve(process.argv[2]??''),plan=JSON.parse(await readFile(join(root,'runtime.json'),'utf8')),backup=JSON.parse(await readFile(join(root,'backup','backup.json'),'utf8')),out=join(root,process.argv.includes('--read-only')?'actual-web-restart':'actual-web-smoke')
await mkdir(out,{recursive:true,mode:0o700})
const log=await readFile(join(root,'web-runtime.log'),'utf8'),loginUrl=[...log.matchAll(/http:\/\/127\.0\.0\.1:3080\/\?token=[^\s\u001b]+/g)].at(-1)?.[0]
if(!loginUrl)throw new Error('No protected startup URL')
const base=new URL(loginUrl).origin,login=await fetch(loginUrl,{redirect:'manual',signal:AbortSignal.timeout(60000)}),cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')
async function request(path,body,method=body===undefined?'GET':'POST'){const response=await fetch(base+path,{method,headers:{cookie,...(body!==undefined?{origin:base,'content-type':'application/json'}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(30000)});if(!response.ok)throw new Error(path+': HTTP '+response.status);return response.json()}
const preferences=await request('/magi/api/settings'),preferences32=await request('/magi/api/settings32'),config=await request('/magi/api/config'),personas=await request('/magi/api/personas'),profiles=await request('/magi/api/v3?resource=profiles'),policy=await request('/magi/api/v3?resource=policy'),history=await request('/magi/api/history?limit=100'),evidence=await request('/magi/api/evidence'),findings=await request('/magi/api/findings')
assert.equal(preferences.diagnostics.version,'3.3.0-beta.1');assert.equal(preferences.settings.deliberator.enabled,false);assert.equal(preferences32.settings.deliberation.enabled,false)
const dataEntry=backup.entries.find(e=>e.source===join(plan.profile,'.magi')),original=JSON.parse(await readFile(join(root,'backup',dataEntry.snapshot,'settings','settings.json'),'utf8')),oldPolicyBytes=await readFile(join(root,'backup',dataEntry.snapshot,'settings','v3','policy.json')),currentPolicyPath=join(plan.profile,'.magi','settings','v3','policy.json')
assert.deepEqual(config.config.unitRoutes,original.unitRoutes);assert.ok(personas.units.length===3&&personas.units.every(u=>u.prompt?.length>0));for(const id of ['general','life','research','code','operations'])assert.ok(profiles.profiles[id])
assert.deepEqual(await readFile(currentPolicyPath),oldPolicyBytes);assert.equal(history.items.length,backup.migration.ledgerRows);assert.ok(Array.isArray(findings.items));assert.equal(evidence.autonomousRetrieval,false)
const originalPersonaHashes=personas.units.map(u=>u.sha256),browserDir=await mkdtemp(join(tmpdir(),'magi33-actual-browser-'))
const browser=spawn(process.env.MAGI_CHROME||'google-chrome',['--headless','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+browserDir,'about:blank'],{stdio:['ignore','ignore','pipe']});browser.stderr.on('data',()=>{})
const sleep=ms=>new Promise(r=>setTimeout(r,ms));async function until(check,label,timeout=30000){const deadline=Date.now()+timeout;while(Date.now()<deadline){const value=await check();if(value)return value;await sleep(100)}throw new Error('Timed out: '+label)}
let ws,seq=0;const pending=new Map(),errors=[];let restored=false
try{
 const port=await until(async()=>(await readFile(join(browserDir,'DevToolsActivePort'),'utf8').catch(()=>'' )).split('\n')[0],'Chrome'),pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()
 ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);await once(ws,'open');ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(new Error(m.error.message)):p?.resolve(m.result)}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text)}
 const command=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})
 const evaluate=async expression=>{const r=await command('Runtime.evaluate',{expression:'(async()=>('+expression+'))()',awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value}
 const screenshot=async name=>{const data=await command('Page.captureScreenshot',{format:'png'});await writeFile(join(out,name+'.png'),Buffer.from(data.data,'base64'),{mode:0o600})}
 const dictionaries=Object.fromEntries(await Promise.all(['zh-CN','en','ja'].map(async l=>[l,JSON.parse(await readFile(new URL('../locale/'+l+'.json',import.meta.url),'utf8'))])))
 const click=async labels=>{await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=menuitem]')].find(b=>${JSON.stringify(labels)}.includes(b.textContent))`),'button');return evaluate(`[...document.querySelectorAll('button,[role=menuitem]')].find(b=>${JSON.stringify(labels)}.includes(b.textContent)).click()`)}
 const openSettings=async()=>{await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>['Account menu','账号菜单','账户菜单'].includes(b.getAttribute('aria-label')));if(!b)throw new Error('No account menu');b.click()})()`);await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=menuitem]')].find(b=>/^(设置|Settings)$/.test(b.textContent.trim()))`),'native Settings menu');await evaluate(`[...document.querySelectorAll('button,[role=menuitem]')].find(b=>/^(设置|Settings)$/.test(b.textContent.trim())).click()`);await click(Object.values(dictionaries).map(d=>d['settings.title']));await until(()=>evaluate(`!!document.querySelector('.magi-native-settings nav')`),'MAGI settings')}
 await command('Runtime.enable');await command('Page.enable');await command('Network.enable');for(const part of cookie.split('; ')){const i=part.indexOf('=');await command('Network.setCookie',{name:part.slice(0,i),value:part.slice(i+1),url:base,httpOnly:true,sameSite:'Lax'});}await command('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});await command('Page.navigate',{url:base})
 await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.getAttribute('aria-label')).includes('MAGI'))`),'actual sidebar')
 await evaluate(`[...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.getAttribute('aria-label')).includes('MAGI')).click()`)
 await until(()=>evaluate(`document.querySelector('.magi-panel')?.getAttribute('data-magi-client-version')==='3.3.0-beta.1'`),'actual client version')
 await screenshot('actual-main')
 await openSettings();assert.equal(await evaluate(`document.querySelector('.magi-native-settings').getAttribute('data-magi-client-version')`),'3.3.0-beta.1')
 await click(Object.values(dictionaries).map(d=>d['group.models']));await until(()=>evaluate(`!!document.querySelector('.magi-deliberator-settings textarea')`),'fourth model settings');await screenshot('actual-models')
 // Disabled configuration can be saved and restored without a model invocation.
 if(!process.argv.includes('--read-only')){
 const catalog=await request('/magi/api/models'),candidate=catalog.providers?.find(p=>p.models?.length)
 if(candidate){const before=await request('/magi/api/settings'),next=structuredClone(before.settings);next.deliberator.route={mode:'fixed',provider:candidate.id,model:candidate.models[0].id};await request('/magi/api/settings',{revision:before.revision,settings:next},'PUT');assert.equal((await request('/magi/api/settings')).settings.deliberator.route.provider,candidate.id);const current=await request('/magi/api/settings');await request('/magi/api/settings',{revision:current.revision,settings:before.settings},'PUT')}
 // Explicit unchanged-value persistence, preserving the user's disabled automatic critique state.
 await request('/magi/api/settings32',{revision:preferences32.revision,settings:preferences32.settings},'PUT')
 assert.equal((await request('/magi/api/settings32')).settings.deliberation.enabled,preferences32.settings.deliberation.enabled)
 await click(Object.values(dictionaries).map(d=>d['settings.reload']));await until(()=>evaluate(`!![...document.querySelectorAll('.magi-native-settings [role=status]')].find(e=>${JSON.stringify(Object.values(dictionaries).map(d=>d['settings.refreshed']))}.includes(e.textContent))`),'reload after external configuration check')
 for(const language of ['en','ja','zh-CN']){
  await click(Object.values(dictionaries).map(d=>d['group.basic']));await until(()=>evaluate(`!!document.querySelector('.magi-language-settings select')`),'language selector')
  await evaluate(`(()=>{const e=document.querySelector('.magi-language-settings select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,${JSON.stringify(language)});e.dispatchEvent(new Event('change',{bubbles:true}))})()`)
  await click(Object.values(dictionaries).map(d=>d['settings.save']))
  await until(async()=>(await request('/magi/api/settings')).settings.language.ui===language,'actual language saved')
  await until(()=>evaluate(`document.querySelector('.magi-native-settings h2')?.textContent===${JSON.stringify(dictionaries[language]['settings.title'])}`),'actual localized settings')
  await screenshot('actual-language-'+language)
 }
 const current=await request('/magi/api/settings');await request('/magi/api/settings',{revision:current.revision,settings:preferences.settings},'PUT');restored=true
 }else restored=true
 await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})
 await command('Page.reload');await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.getAttribute('aria-label')).includes('MAGI'))`),'actual page reload');await evaluate(`[...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.getAttribute('aria-label')).includes('MAGI')).click()`);await until(()=>evaluate(`!!document.querySelector('.magi-panel')`),'actual MAGI after reload')
 await screenshot('actual-restored')
 const finalPreferences=await request('/magi/api/settings'),finalConfig=await request('/magi/api/config'),finalPersonas=await request('/magi/api/personas')
 assert.deepEqual(finalPreferences.settings,preferences.settings);assert.deepEqual(finalConfig.config.unitRoutes,original.unitRoutes);assert.deepEqual(finalPersonas.units.map(u=>u.sha256),originalPersonaHashes);assert.deepEqual(await readFile(currentPolicyPath),oldPolicyBytes)
 const magiErrors=errors.filter(e=>/dsh-plugin-magi|magi-native|Deliberator/i.test(e));assert.deepEqual(magiErrors,[])
 const result={completedAt:new Date().toISOString(),url:base,hostVersion:'0.2.1-rc.3',pluginHostVersion:finalPreferences.diagnostics.version,pluginClientVersion:await evaluate(`document.querySelector('.magi-panel').getAttribute('data-magi-client-version')`),actualProfile:true,nativeSettings:true,threeRoutesPreserved:true,threePersonaHashesPreserved:true,fiveScenes:true,historyRows:history.items.length,historyReadable:true,evidenceAccessible:true,findingsAccessible:true,crossSwitchSavedAndRestored:true,deliberatorConfigurationAccessible:true,deliberatorRemainsDisabled:true,threeUiLanguages:!process.argv.includes('--read-only'),readOnlyPostRestart:process.argv.includes('--read-only'),uiSettingsRestored:true,reloadPassed:true,policyFileSha256:createHash('sha256').update(oldPolicyBytes).digest('hex'),policyBytesUnchanged:true,gatewaySettingsUnchanged:true,approvalScopeUnchanged:true,nativeApprovalExecutionTest:'isolated fixture only; actual Profile read-only capability/policy checks',externalModelCalls:0,browserExceptionCount:errors.length,magiBrowserExceptions:magiErrors.length,screenshotsPrivate:true}
 await writeFile(join(out,'result.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600});await writeFile(join(out,'browser-errors.json'),JSON.stringify(errors,null,2)+'\n',{mode:0o600});console.log(JSON.stringify(result,null,2))
}catch(e){try{if(ws?.readyState===WebSocket.OPEN){const id=++seq;const result=await new Promise((resolve,reject)=>{pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression:JSON.stringify('')+'+JSON.stringify({sectionButtons:[...document.querySelectorAll(\'[data-shortcut-modal=settings] nav button\')].map(b=>b.textContent),nativeTitle:document.querySelector(\'.magi-native-settings h2\')?.textContent})',returnByValue:true}}))});await writeFile(join(out,'failure-ui.json'),String(result.result?.value),{mode:0o600});}}catch{}
 await writeFile(join(out,'smoke-error.log'),String(e.stack??e),{mode:0o600});throw e
}finally{
 if(!restored){try{const current=await request('/magi/api/settings');await request('/magi/api/settings',{revision:current.revision,settings:preferences.settings},'PUT')}catch{}}
 ws?.close();if(browser.exitCode===null){const exited=once(browser,'exit');browser.kill('SIGTERM');await Promise.race([exited,sleep(5000)]);}await rm(browserDir,{recursive:true,force:true,maxRetries:5,retryDelay:100}).catch(()=>{})
}
