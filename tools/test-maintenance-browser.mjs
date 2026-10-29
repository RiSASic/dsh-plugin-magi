import {installSuite} from './install-components.mjs'
/** MAGI 3.3: boot a disposable real DSH Web profile from the packed archive. Stub only. */
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, symlink, realpath, rm, readdir, access } from 'node:fs/promises'
import { spawn, execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { initProfile } from '@deepseek-ai/dsh-app-boot'

const source = fileURLToPath(new URL('..', import.meta.url))
const meta = JSON.parse(await readFile(join(source, 'package.json')))
const directory=resolve(process.argv[2]||join(source,'dist/magi101'))
const artifacts = resolve(process.env.MAGI_ARTIFACT_DIR || join(source, 'release-artifacts', 'magi101/terminal'))
const home = await mkdtemp(join(tmpdir(), 'magi33-web-'))
const profile = join(home, 'profiles', 'web')
const cli = fileURLToPath(import.meta.resolve('@deepseek-ai/dsh/lib/bin.js'))
const yaml = createRequire(import.meta.resolve('@deepseek-ai/dsh-app-boot'))('js-yaml')
const env = { PATH: process.env.PATH, HOME: home, DSH_HOME: home, LANG: 'C.UTF-8', npm_config_ignore_scripts: 'true', npm_config_offline: 'true', npm_config_verify_deps_before_run: 'false' }
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const until = async (check, label, timeout = 45000) => {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const value = await check()
    if (value) return value
    await sleep(100)
  }
  throw new Error('Timed out: ' + label)
}
const dsh = (...args) => execFileSync(process.execPath, [cli, ...args], { cwd: home, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 })
const stop = async child => {
  if (!child || child.exitCode !== null) return
  const exited = once(child, 'exit')
  child.kill('SIGTERM')
  await Promise.race([exited, sleep(5000)])
  if (child.exitCode === null) throw new Error('Child did not stop normally; forced termination prohibited')
}
async function chromeBinary() {
  if (process.env.MAGI_CHROME) return process.env.MAGI_CHROME
  for (const candidate of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    try { return execFileSync('which', [candidate], { encoding: 'utf8' }).trim() } catch {}
  }
  const roots = [join(process.env.HOME || '', '.cache/ms-playwright'), join(process.env.HOME || '', '.cache/puppeteer')]
  for (const root of roots) {
    const entries = await readdir(root).catch(() => [])
    for (const entry of entries) {
      for (const path of [join(root, entry, 'chrome-linux', 'chrome'), join(root, entry, 'chrome-linux64', 'chrome'), join(root, entry, 'chrome-headless-shell-linux64', 'headless_shell')]) {
        try { await access(path); return path } catch {}
      }
    }
  }
  throw new Error('Chrome not found; set MAGI_CHROME')
}
let host, browser, ws, hostLog = '', browserLog = '', seq = 0
const pending = new Map(), browserErrors = []
try {
  await mkdir(join(home, 'profiles'), { recursive: true })
  const expectedDsh = meta.devDependencies['@deepseek-ai/dsh']
  const candidates = [process.env.MAGI_DEV_MODULES, join(source, 'node_modules'), join(process.env.HOME || '', '.dsh', 'profiles', 'web', 'node_modules')].filter(Boolean)
  let modules
  for (const candidate of candidates) {
    try {
      const version = JSON.parse(await readFile(join(candidate, '@deepseek-ai', 'dsh', 'package.json'), 'utf8')).version
      if (version === expectedDsh) { modules = await realpath(candidate); break }
    } catch {}
  }
  if (!modules) throw new Error('No matching dev node_modules; set MAGI_DEV_MODULES to a DSH ' + expectedDsh + ' install')
  await symlink(modules, join(home, 'profiles', 'node_modules'), 'dir')
  await symlink(modules, join(home, 'node_modules'), 'dir')
  initProfile(profile, ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'])
  const actualHostVersion = dsh('--version').trim()
  assert.ok(actualHostVersion.includes(expectedDsh), 'Run browser checks in an isolated source copy with matching DSH dependencies')
  await installSuite({profile,directory,cli,env})
  await writeFile(join(home,'catalog-fixture.mjs'),await readFile(new URL('./core-fault-fixture.mjs',import.meta.url)))
  env.MAGI_FAULT_PACKAGE=join(profile,'node_modules/dsh-plugin-magi-core')
  await writeFile(join(profile, 'cordis.patch.yml'), JSON.stringify([
    { insert: [{ id: 'magi-ui-catalog', name: join(home, 'catalog-fixture.mjs') }] },
    { id: 'locale', config: { preference: 'zh' } },
    { id: 'magi-core', config: { llmMode: 'live', stubDelayMs: 0, unitRoutes: Object.fromEntries(['melchior','balthasar','casper'].map((key,i)=>[key,{mode:'fixed',provider:['magi-core-a','magi-core-b','magi-core-c'][i],model:'core-'+['a','b','c'][i],maxTokens:8000}])), dataDir: join(home, 'data'), ledgerDir: join(home, 'ledger'), historyLimit: 50 } },
  ]), { mode: 0o600 })
  const launch = async () => {
    host = spawn(process.execPath, [cli, '--profile', 'web', '--host', '127.0.0.1', '--port', '0', '--no-open'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] })
    host.stdout.on('data', d => { hostLog += d }); host.stderr.on('data', d => { hostLog += d })
    const loginUrl = await until(() => {
      if (host.exitCode !== null) throw new Error('DSH exited before ready: ' + host.exitCode)
      return hostLog.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[^\s\u001b]+/)?.[0]
    }, 'real DSH Web startup')
    const response = await fetch(loginUrl, { redirect: 'manual' })
    const cookie = response.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')
    assert.ok(cookie, 'authenticated login cookie')
    return { loginUrl, base: new URL(loginUrl).origin, cookie }
  }
  let session = await launch()
  const request = async (path, body, method) => {
    const response = await fetch(session.base + path, { method: method || (body ? 'POST' : 'GET'), headers: { cookie: session.cookie, origin: session.base, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })
    const data = await response.json(); assert.ok(response.ok, JSON.stringify(data)); return data
  }
  assert.equal((await fetch(session.base + '/magi/api/config')).status, 401)
  const config = await request('/magi/api/config'); assert.equal(config.config.llmMode, 'live')
  assert.equal((await request('/magi/api/settings')).diagnostics.version, meta.version)
  await mkdir(artifacts, { recursive: true })

  const chrome = await chromeBinary()
  browser = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--remote-debugging-port=0', '--user-data-dir=' + join(home, 'browser'), 'about:blank'], { cwd: home, env, stdio: ['ignore', 'ignore', 'pipe'] })
  browser.stderr.on('data', d => { browserLog += d })
  const port = await until(async () => (await readFile(join(home, 'browser', 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0], 'headless browser startup')
  const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()
  ws = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl); await once(ws, 'open')
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    if (message.id) { const entry = pending.get(message.id); pending.delete(message.id); message.error ? entry?.reject(new Error(message.error.message)) : entry?.resolve(message.result) }
    else if (message.method === 'Runtime.exceptionThrown') browserErrors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text)
  }
  const command = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const timer=setTimeout(()=>{pending.delete(id);reject(new Error('CDP timeout: '+method))},30000); pending.set(id, { resolve:value=>{clearTimeout(timer);resolve(value)}, reject:error=>{clearTimeout(timer);reject(error)} }); ws.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => {
    const result = await command('Runtime.evaluate', { expression: '(async()=>(' + expression + '))()', awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text)
    return result.result.value
  }
  const wait = ms => evaluate(`new Promise(r=>setTimeout(r,${ms}))`)
  const shot = async name => { const result = await command('Page.captureScreenshot', { format: 'png' }); await writeFile(join(artifacts, name + '.png'), Buffer.from(result.data, 'base64')) }
  const click = async expression => { const ok = await evaluate(`(()=>{const b=${expression};if(!b)return false;b.click();return true})()`); assert.ok(ok, 'click target') }
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false})
  await command('Page.navigate',{url:session.loginUrl})
  await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.title+' '+b.getAttribute('aria-label')).includes('MAGI'))`),'sidebar')
  for(let i=0;i<4;i++){
    await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>['继续','Continue','稍后配置','Configure later','Skip for now','Not now'].includes(b.textContent.trim()));if(b)b.click()})()`)
    await new Promise(r=>setTimeout(r,150))
  }
  await click(`[...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.title+' '+b.getAttribute('aria-label')).includes('MAGI'))`)
  await until(()=>evaluate(`!!document.querySelector('.magi-panel')`),'MAGI panel')
  const browserRequest=(path,body)=>evaluate(`fetch(${JSON.stringify(path)},${JSON.stringify(body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})}).then(async r=>({status:r.status,body:await r.json()}))`)
  const finished=async id=>until(async()=>{const response=await request('/magi/api/result?id='+id).catch(()=>null);return response?.coreStatus?response:null},'vote '+id)
  const reports=[]
  await command('Runtime.enable');await command('Log.enable');await command('Network.enable')
  const patchPath=join(profile,'cordis.patch.yml')
  const openPanel=async()=>{await command('Page.navigate',{url:session.loginUrl});await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=button]')].find(b=>(b.title+' '+b.getAttribute('aria-label')).includes('MAGI'))`),'language sidebar');await click(`[...document.querySelectorAll('button,[role=button]')].find(b=>(b.title+' '+b.getAttribute('aria-label')).includes('MAGI'))`);await until(()=>evaluate(`!!document.querySelector('.magi-panel')`),'language panel');await sleep(800);await evaluate(`localStorage.setItem('magi-panel-mode','terminal')`);if(await evaluate(`document.querySelector('.magi-panel').dataset.mode!=='terminal'`)){await click(`document.querySelector('.magi-panel-actions button[aria-label=端末]') || [...document.querySelectorAll('.magi-panel-actions button')].at(-1)`)}await until(()=>evaluate(`document.querySelector('.magi-panel')?.dataset.mode==='terminal'`),'terminal mode')}
  const capture=async(language,state)=>{
   const text=await evaluate(`(()=>{const p=document.querySelector('.magi-panel');return {terminal:[...p.querySelectorAll('.magi-term-kanji,.magi-term-key,.magi-term-slot,.magi-term-stance,.magi-composer-compact button,.magi-composer-compact summary,.magi-reliability,.magi-error > summary')].map(e=>e.textContent),models:[...p.querySelectorAll('.magi-term-name')].map(e=>e.textContent),font:getComputedStyle(p.querySelector('.magi-term-stance')).fontFamily,animated:p.querySelectorAll('.is-thinking').length,overflow:p.scrollWidth>p.clientWidth+2}})()`)
   for(const fixed of text.terminal){assert.ok(!/[。、「」！?!？!]|です|ます|ました|ください|ございます/.test(fixed),state+' '+fixed);assert.ok(!/PROPOSAL|STANDBY|Approve|Reject/.test(fixed),state+' '+fixed)}
   assert.equal(text.models.length,3);assert.equal(text.overflow,false);await shot(language+'-'+state);reports.push({language,state,...text})
  }
  let sequence=0
  const vote=async(mode,extra={})=>{await request('/magi-core-fixture',{mode});const id='magi-browser-'+(++sequence);const r=await request('/magi/api/vote',{voteId:id,question:'公开测试 原文标点 https://example.com/a?b=1 JSON {"x":1} 路径 /tmp/a.json',criticality:'normal',protocol:'independent',...extra});return{id,done:()=>finished(id)}}
  for(const language of ['zh','en','ja']){
   await stop(host);hostLog='';const patch=yaml.load(await readFile(patchPath,'utf8'));patch.find(e=>e.id==='locale').config.preference=language;const cfg=patch.find(e=>e.id==='magi-core').config;cfg.dataDir=join(home,'data-'+language);cfg.ledgerDir=join(home,'ledger-'+language);await writeFile(patchPath,JSON.stringify(patch));session=await launch();await openPanel()
   await capture(language,'standby')
   let v=await vote('slow');await until(()=>evaluate(`document.querySelectorAll('.is-thinking').length===3`),'three voting');await capture(language,'voting');await v.done();await until(()=>evaluate(`document.querySelector('.magi-reliability').textContent.includes('表決完了')`),'core complete');await capture(language,'approve')
   v=await vote('minority',{criticality:'critical'});await v.done();await until(()=>evaluate(`document.querySelector('.magi-term-slot').textContent==='否決'`),'veto');await capture(language,'veto')
   v=await vote('all-fail');await v.done();await until(()=>evaluate(`document.querySelectorAll('.magi-term-stance').length===3&&[...document.querySelectorAll('.magi-term-stance')].every(e=>e.textContent==='表決失敗')`),'vote failure');await capture(language,'vote-failure')
   v=await vote('content-filter');await v.done();await until(()=>evaluate(`document.querySelector('.magi-reliability').textContent.includes('出力制限')`),'filtered');await capture(language,'provider-filter')
   await request('/magi-core-fixture',{mode:'normal'});await click(`[...document.querySelectorAll('.magi-reliability button')].find(b=>b.textContent.includes('MELCHIOR-1'))`);await until(()=>evaluate(`document.querySelector('.magi-reliability').textContent.includes('表決完了')`),'retry');await capture(language,'retry')
   v=await vote('storage');await v.done();await until(()=>evaluate(`document.querySelector('.magi-reliability').textContent.includes('記録失敗')`),'record failure');await capture(language,'save-failure')
   let pref=await request('/magi/api/settings32');pref.settings.deliberation.enabled=true;await request('/magi/api/settings32',{revision:pref.revision,settings:pref.settings},'PUT')
   v=await vote('slow',{protocol:'full_critique'});await until(()=>evaluate(`document.querySelector('.magi-record-details summary')?.textContent.includes('質疑中')`),'critique running');await capture(language,'critique');await v.done()
   v=await vote('critique',{protocol:'full_critique'});await v.done();await until(()=>evaluate(`document.querySelector('.magi-reliability').textContent.includes('質疑未完了')`),'critique failure');await capture(language,'critique-failure')
   const synthesisPrefs=await request('/magi/api/settings');synthesisPrefs.settings.deliberator.enabled=true;synthesisPrefs.settings.deliberator.mode='on_demand';synthesisPrefs.settings.deliberator.route={mode:'fixed',provider:'magi-core-a',model:'core-a'};await request('/magi/api/settings',{revision:synthesisPrefs.revision,settings:synthesisPrefs.settings},'PUT');await request('/magi-core-fixture',{mode:'synthesis-slow'});const synth=await request('/magi/api/syntheses',{action:'generate',voteId:v.id});await until(()=>evaluate(`document.querySelector('.magi-reliability').textContent.includes('統合中')`),'synthesis running');await capture(language,'synthesis');await until(async()=>{const r=await request('/magi/api/syntheses?id='+synth.reportId);return !['queued','running'].includes(r.status)},'synthesis done')
   await command('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});await stop(host);await until(()=>evaluate(`document.querySelector('.magi-error > summary')?.textContent.includes('通信切断')`),'network disconnect');await capture(language,'network-disconnect');await command('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});hostLog='';session=await launch();await openPanel()
   await openPanel();await until(()=>evaluate(`document.querySelector('.magi-reliability')?.textContent.includes('表決完了')`),'history preserved');await capture(language,'history')
   await click(`[...document.querySelectorAll('.magi-panel-actions button')].find(b=>b.getAttribute('aria-label')==='詳細')`);await until(()=>evaluate(`document.querySelector('.magi-panel')?.dataset.mode!=='terminal'&&!!document.querySelector('.magi-header')`),'localized details');const detail=await evaluate(`document.querySelector('.magi-panel').textContent`);assert.ok(detail.includes(language==='en'?'Vote complete':language==='ja'?'表決完了':'表决完成'));await shot(language+'-detail');reports.push({language,state:'detail',localized:true,dynamicDataPreserved:detail.includes('https://example.com/a?b=1')&&detail.includes('/tmp/a.json')});assert.equal(reports.at(-1).dynamicDataPreserved,true)
  }
  assert.deepEqual(browserErrors,[])
  await writeFile(join(artifacts,'result.json'),JSON.stringify({version:meta.version,host:'0.2.1-rc.3',realBrowser:true,modelMode:'synthetic adapter in real DSH',reports,browserErrors},null,2));console.log(JSON.stringify({passed:true,states:reports.length,artifacts}))
} catch(error){console.error(hostLog.replace(/([?&]token=)[^\s]+/g,'$1[redacted]').slice(-6000));throw error}
finally{ws?.close();await stop(browser);await stop(host);await rm(home,{recursive:true,force:true})}
