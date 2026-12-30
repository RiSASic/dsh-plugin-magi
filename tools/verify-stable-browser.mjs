/** Read-only browser acceptance of an already running DSH. Screenshots/logins stay private. */
import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir,mkdtemp,rm}from'node:fs/promises'
import {join,resolve}from'node:path'
import {tmpdir}from'node:os'
import {spawn}from'node:child_process'
import {once}from'node:events'
process.umask(0o077)
const [logPath,outArg,expectedCommit]=process.argv.slice(2),out=resolve(outArg),text=await readFile(logPath,'utf8'),loginUrl=[...text.matchAll(/http:\/\/127\.0\.0\.1:3080\/\?token=[^\s\u001b]+/g)].at(-1)?.[0];assert.ok(loginUrl)
const base=new URL(loginUrl).origin,login=await fetch(loginUrl,{redirect:'manual'}),cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')
async function request(path){const r=await fetch(base+path,{headers:{cookie}});assert.equal(r.ok,true);return r.json()}
const settings=await request('/magi/api/settings');assert.equal(settings.diagnostics.version,'1.2.0-rc.2');assert.equal(settings.components.length,5);if(expectedCommit)assert.equal(settings.diagnostics.sourceCommit,expectedCommit)
await mkdir(out,{recursive:true,mode:0o700});const dir=await mkdtemp(join(tmpdir(),'magi100-browser-')),sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws,browser;const pending=new Map(),errors=[];let seq=0
async function until(check,label,timeout=30000){const deadline=Date.now()+timeout;while(Date.now()<deadline){const r=await check();if(r)return r;await sleep(100)}throw new Error('Browser timeout: '+label)}
try{
 const chrome=process.env.MAGI_CHROME??join(process.env.HOME,'.cache/ms-playwright/chromium-1134/chrome-linux/chrome')
 browser=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:'ignore'})
 const port=await until(async()=>(await readFile(join(dir,'DevToolsActivePort'),'utf8').catch(()=> '')).split('\n')[0],'browser boot'),pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);await once(ws,'open')
 ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(new Error(m.error.message)):p?.resolve(m.result)}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text)}
 const command=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(new Error('CDP timeout: '+method))},30000);pending.set(id,{resolve:r=>{clearTimeout(timer);resolve(r)},reject:e=>{clearTimeout(timer);reject(e)}});ws.send(JSON.stringify({id,method,params}))})
 const evaluate=async expression=>{const r=await command('Runtime.evaluate',{expression:'(async()=>('+expression+'))()',awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value}
 const click=async expression=>{assert.ok(await evaluate(`(()=>{const b=${expression};if(!b)return false;b.click();return true})()`),'click target')}
 await command('Runtime.enable');await command('Network.enable');await command('Page.enable');for(const part of cookie.split('; ')){const i=part.indexOf('=');await command('Network.setCookie',{name:part.slice(0,i),value:part.slice(i+1),url:base,httpOnly:true,sameSite:'Lax'})}
 await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});await command('Page.navigate',{url:base})
 await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.getAttribute('aria-label')).includes('MAGI'))`),'MAGI sidebar')
 await click(`[...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.getAttribute('aria-label')).includes('MAGI'))`)
 await until(()=>evaluate(`document.querySelector('.magi-panel')?.getAttribute('data-magi-client-version')==='1.2.0-rc.2'`),'client version')
 const client={version:await evaluate(`document.querySelector('.magi-panel').getAttribute('data-magi-client-version')`),commit:await evaluate(`document.querySelector('.magi-panel').getAttribute('data-magi-client-source')`)}
 if(expectedCommit)assert.equal(client.commit,expectedCommit)
 const shot=async name=>{const r=await command('Page.captureScreenshot',{format:'png'});await writeFile(join(out,name+'.png'),Buffer.from(r.data,'base64'),{mode:0o600})};await shot('actual-main')
 await click(`[...document.querySelectorAll('button')].find(b=>/Account menu|账号菜单|账户菜单/.test(b.getAttribute('aria-label')||'')) || [...document.querySelectorAll('button')].filter(b=>{const r=b.getBoundingClientRect();return r.x<240&&r.y>innerHeight-180}).at(-1)`)
 await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=menuitem]')].find(b=>/^(设置|Settings)$/.test(b.textContent.trim()))`),'native settings menu')
 await click(`[...document.querySelectorAll('button,[role=menuitem]')].find(b=>/^(设置|Settings)$/.test(b.textContent.trim()))`)
 await until(()=>evaluate(`!![...document.querySelectorAll('[data-shortcut-modal=settings] nav button')].find(b=>b.textContent.includes('MAGI'))`),'MAGI settings')
 await click(`[...document.querySelectorAll('[data-shortcut-modal=settings] nav button')].find(b=>b.textContent.includes('MAGI'))`)
 await until(()=>evaluate(`document.querySelectorAll('.magi-settings-tabs [role=tab]').length===5`),'five settings tabs')
 await click(`[...document.querySelectorAll('.magi-settings-tabs [role=tab]')].find(b=>/自动化|Automation|自動化/.test(b.textContent))`)
 await until(()=>evaluate(`!!document.querySelector('[data-magi-settings-group=automation]')`),'automation')
 assert.equal(await evaluate(`[...document.querySelectorAll('[data-magi-settings-group=automation] input')].some(e=>/Token|自动审议次数|每日|每月/.test(e.getAttribute('aria-label')||''))`),false)
 await shot('actual-automation');const magiErrors=errors.filter(e=>/magi|MAGI/.test(e));assert.deepEqual(magiErrors,[])
 const report={passed:true,browserPassed:true,version:client.version,sourceCommit:client.commit,host:'0.4.0-rc.2',components:settings.components,settingsTabs:5,budgetControls:0,magiBrowserExceptions:0,screenshotsPrivate:true,readOnly:true}
 await writeFile(join(out,'result.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600});console.log(JSON.stringify(report))
}finally{ws?.close();if(browser&&browser.exitCode===null){const exited=once(browser,'exit');browser.kill('SIGTERM');await Promise.race([exited,sleep(10000)]);assert.notEqual(browser.exitCode,null)}await rm(dir,{recursive:true,force:true})}
