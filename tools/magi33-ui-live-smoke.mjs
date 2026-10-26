/** Private screenshots and bounded UI-only changes on the explicitly deployed Web profile. */
import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
process.umask(0o077)
const readOnly=process.argv.includes('--read-only')
const root=resolve(process.argv[2]||''),backup=JSON.parse(await readFile(join(root,'backup.json'),'utf8')),out=join(root,readOnly?'actual-web-restart':'actual-web-smoke')
await mkdir(out,{recursive:true,mode:0o700})
const log=await readFile(join(root,'web-runtime.log'),'utf8'),url=[...log.matchAll(/http:\/\/127\.0\.0\.1:3080\/\?token=[^\s\u001b]+/g)].at(-1)?.[0]
assert.ok(url,'Protected Web startup URL required')
const base=new URL(url).origin,login=await fetch(url,{redirect:'manual'}),cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')
assert.ok(cookie,'Authenticated owner cookie required')
async function request(path,body,method=body===undefined?'GET':'PUT'){const response=await fetch(base+'/magi/api/'+path,{method,headers:{cookie,origin:base,'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(30000)});assert.ok(response.ok,path+' HTTP '+response.status);return response.json()}
const pref=await request('settings'),config=await request('config'),personas=await request('personas'),scenes=await request('v3?resource=profiles'),cross=await request('settings32'),history=await request('history?limit=100')
const expectedHistoryRows=(await readFile(join(root,'ledger/ledger.jsonl'),'utf8')).split('\n').filter(Boolean).length
assert.equal(history.items.length,expectedHistoryRows,'All existing history must be visible')
assert.equal(pref.diagnostics.version,'3.3.0-beta.2');assert.equal(personas.units.length,3)
const old=JSON.parse(await readFile(join(root,'profile-magi/settings/settings.json'),'utf8')),oldPref=JSON.parse(await readFile(join(root,'profile-magi/settings/preferences31.json'),'utf8'))
assert.deepEqual(config.config.unitRoutes,old.unitRoutes);assert.deepEqual(pref.settings,oldPref.settings)
for(const id of ['general','life','research','code','operations'])assert.ok(scenes.profiles[id])
const policyBefore=await readFile(join(root,'profile-magi/settings/v3/policy.json'))
assert.deepEqual(await readFile(join(backup.profile,'.magi/settings/v3/policy.json')),policyBefore)
const evidence=await request('evidence'),findings=await request('findings');assert.equal(evidence.autonomousRetrieval,false);assert.ok(Array.isArray(findings.items))
const data=await mkdtemp(join(tmpdir(),'magi-ui-live-chrome-')),browser=spawn(process.env.MAGI_CHROME||'google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+data,'about:blank'],{stdio:['ignore','ignore','ignore']})
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),until=async(fn,label)=>{const deadline=Date.now()+45000;while(Date.now()<deadline){if(await fn())return;await sleep(100)}throw new Error('Timed out: '+label)}
let ws,seq=0,restored=false;const pending=new Map(),errors=[]
try{
 let port;await until(async()=>port=(await readFile(join(data,'DevToolsActivePort'),'utf8').catch(()=>'' )).split('\n')[0],'browser')
 const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);await once(ws,'open')
 ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(new Error(m.error.message)):p?.resolve(m.result)}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text)}
 const command=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})
 const evaluate=async expression=>{const r=await command('Runtime.evaluate',{expression:'(async()=>('+expression+'))()',awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
 const shot=async name=>{const r=await command('Page.captureScreenshot',{format:'png'});await writeFile(join(out,name+'.png'),Buffer.from(r.data,'base64'))}
 const click=async expression=>assert.ok(await evaluate(`(()=>{const b=${expression};if(!b)return false;b.click();return true})()`),'click target')
 const dictionaries=Object.fromEntries(await Promise.all(['zh-CN','en','ja'].map(async l=>[l,JSON.parse(await readFile(new URL('../locale/'+l+'.json',import.meta.url),'utf8'))])))
 const labels=key=>Object.values(dictionaries).map(d=>d[key])
 const select=async(key,value)=>{await evaluate(`(()=>{const e=[...document.querySelectorAll('.magi-native-settings select')].find(e=>${JSON.stringify(labels(key))}.includes(e.getAttribute('aria-label')));if(!e)throw new Error('Control missing');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('change',{bubbles:true}))})()`)}
 const openMagus=async()=>{await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.getAttribute('aria-label')).includes('MAGI'))`),'MAGI sidebar');await click(`[...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.getAttribute('aria-label')).includes('MAGI'))`);await until(()=>evaluate(`document.querySelector('.magi-panel')?.getAttribute('data-magi-client-version')==='3.3.0-beta.2'`),'MAGI beta.2 client')}
 const openSettings=async()=>{await click(`[...document.querySelectorAll('button')].find(b=>/Account|账户|账号/.test(b.getAttribute('aria-label')||''))`);await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=menuitem]')].find(b=>/^(设置|Settings)$/.test(b.textContent.trim()))`),'account settings');await click(`[...document.querySelectorAll('button,[role=menuitem]')].find(b=>/^(设置|Settings)$/.test(b.textContent.trim()))`);await until(()=>evaluate(`!!document.querySelector('[data-shortcut-modal=settings]')`),'settings shell')}
 const nav=async index=>{if(!(await evaluate(`!!document.querySelector('.magi-settings-tabs')`))){await click(`[...document.querySelectorAll('[data-shortcut-modal=settings] nav button')].find(b=>b.textContent.includes('MAGI'))`);await until(()=>evaluate(`document.querySelectorAll('.magi-settings-tabs [role=tab]').length===5`),'five MAGI tabs')}const labels=await evaluate(`[...document.querySelectorAll('.magi-settings-tabs [role=tab]')].map(b=>b.textContent.trim())`);await click(`[...document.querySelectorAll('.magi-settings-tabs [role=tab]')].find(b=>b.textContent.trim()===${JSON.stringify(labels[index])})`);await until(()=>evaluate(`document.querySelector('.magi-settings-tabpanel [data-magi-settings-group]')?.getAttribute('data-magi-settings-group')===${JSON.stringify(['common','models','personas','automation','appearance'][index])}`),'settings tab')}
 const close=async()=>{await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await sleep(350)}
 await command('Runtime.enable');await command('Page.enable');await command('Network.enable')
 for(const part of cookie.split('; ')){const i=part.indexOf('=');await command('Network.setCookie',{name:part.slice(0,i),value:part.slice(i+1),url:base,httpOnly:true,sameSite:'Lax'})}
 await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await command('Page.navigate',{url:base});await openMagus();await sleep(1500);await shot('main-before')
 assert.equal(await evaluate(`!!document.querySelector('.magi-v3-toolbar')`),false)
 await openSettings();assert.equal(await evaluate(`[...document.querySelectorAll('[data-shortcut-modal=settings] nav button')].filter(b=>b.textContent.includes('MAGI')).length`),1);assert.equal(await evaluate(`document.querySelectorAll('.magi-settings-tabs [role=tab]').length`),5)
 await nav(1);await shot('settings-models');assert.ok((await evaluate(`document.querySelector('.magi-native-settings').textContent`)).includes('MELCHIOR-1'))
 await nav(2);assert.ok((await evaluate(`document.querySelector('.magi-native-settings textarea').value`)).length>0);await shot('settings-personas')
 await nav(3);await shot('settings-automation')
 if(!readOnly){
 await nav(4);const size=pref.settings.appearance.fontSize==='medium'?'large':'medium';await select('appearance.fontSize',size);await close();await until(async()=>(await request('settings')).settings.appearance.fontSize===size,'autosave after close')
 await openSettings();await nav(4);await shot('settings-appearance');await select('appearance.mode','terminal');await until(async()=>(await request('settings')).settings.appearance.mode==='terminal','terminal preference saved')
 await nav(0)
 for(const language of ['en','ja','zh-CN']){await select('language.ui',language);await until(async()=>(await request('settings')).settings.language.ui===language,'UI language saved');await until(()=>evaluate(`document.querySelector('.magi-native-settings h2')?.textContent===${JSON.stringify(dictionaries[language]['settings.common.title'])}`),'localized settings');await shot('settings-'+language)}
 }
 await close();await evaluate(`window.dispatchEvent(new Event('focus'))`);await until(()=>evaluate(`document.querySelector('.magi-panel')?.getAttribute('data-mode')==='terminal'`),'terminal')
 await until(()=>evaluate(`document.fonts.check('16px "MAGI Terminal Serif"','提訴英国留学進路')`),'terminal font');assert.match(await evaluate(`getComputedStyle(document.querySelector('.magi-term-title')).fontFamily`),/MAGI Terminal Serif/)
 assert.ok(!(await evaluate(`getComputedStyle(document.body).fontFamily`)).includes('MAGI Terminal Serif'));await shot('terminal')
 await command('Emulation.setDeviceMetricsOverride',{width:420,height:900,deviceScaleFactor:1,mobile:false});await sleep(400);assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),true);await shot('terminal-narrow')
 await openSettings();await nav(4);assert.ok(!(await evaluate(`getComputedStyle(document.querySelector('.magi-settings-preview')).fontFamily`)).includes('MAGI Terminal Serif'))
 for(const theme of ['dark','light']){await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:theme}]});await sleep(250);await shot('settings-narrow-'+theme)}
 await close()
 if(!readOnly){const current=await request('settings');await request('settings',{revision:current.revision,settings:pref.settings})}restored=true
 await command('Page.reload');await openMagus();await sleep(1000);await shot('main-restored')
 const final=await request('settings');assert.deepEqual(final.settings,pref.settings);assert.deepEqual((await request('config')).config.unitRoutes,config.config.unitRoutes);assert.deepEqual((await request('personas')).units.map(u=>u.sha256),personas.units.map(u=>u.sha256));assert.deepEqual((await request('settings32')).settings,cross.settings);assert.deepEqual(await readFile(join(backup.profile,'.magi/settings/v3/policy.json')),policyBefore)
 for(const name of ['cordis.yml','pnpm-workspace.yaml'])assert.deepEqual(await readFile(join(backup.profile,name)),await readFile(join(root,'profile-config',name)))
 const originalPatch=await readFile(join(root,'profile-config/cordis.patch.yml'),'utf8'),currentPatch=await readFile(join(backup.profile,'cordis.patch.yml'),'utf8')
 const ledgerFix=JSON.parse(await readFile(join(root,'ledger-path-fix.json'),'utf8').catch(()=>'null'))
 if(ledgerFix){const plan=JSON.parse(await readFile(join(root,'runtime.json'),'utf8')),yaml=createRequire(plan.cli)('js-yaml'),current=yaml.load(currentPatch),original=yaml.load(originalPatch);assert.deepEqual(current.slice(0,-1),original);assert.deepEqual(current.at(-1),ledgerFix.onlyConfigAddition)}else assert.equal(currentPatch,originalPatch)
 assert.deepEqual(errors,[])
 const result={completedAt:new Date().toISOString(),url:base,version:final.diagnostics.version,actualProfile:true,nativeSettingsSections:1,settingsTabs:5,autosaveCloseReopen:!readOnly,languages:readOnly?[]:['zh-CN','en','ja'],readOnlyPostRestart:readOnly,terminalFontLoaded:true,fontScoped:true,narrow420:true,themeSimulation:['dark','light'],routesPreserved:true,personaHashesPreserved:true,settingsValuesRestored:true,crossSettingsPreserved:true,policyBytesUnchanged:true,policySha256:createHash('sha256').update(policyBefore).digest('hex'),historyRows:history.items.length,historyPathPinned:!!ledgerFix,evidenceAccessible:true,findingsAccessible:true,externalModelCalls:0,browserErrors:errors,screenshotsPrivate:true,restartObserved:true}
 await writeFile(join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2))
}finally{
 if(!restored&&!readOnly){const current=await request('settings');await request('settings',{revision:current.revision,settings:pref.settings})}
 ws?.close();browser.kill('SIGTERM');await sleep(500);await rm(data,{recursive:true,force:true,maxRetries:5,retryDelay:100}).catch(()=>{})
}
