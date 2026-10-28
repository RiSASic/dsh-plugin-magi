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
const archive = resolve(process.argv[2] || join(source, 'dist', `${meta.name}-${meta.version}.tgz`))
// Test the supplied archive, including its actual Client version, on the exact
// declared Host. A stale workspace node_modules must fail before launching.
meta.version = JSON.parse(execFileSync('tar', ['-xOzf', archive, 'package/package.json'])).version
const artifacts = resolve(process.env.MAGI_ARTIFACT_DIR || join(source, 'release-artifacts', 'magi34/B/browser'))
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
  if(process.env.MAGI_SUITE_DIR)await installSuite({profile,directory:process.env.MAGI_SUITE_DIR,cli,env});else dsh('plugin', '--profile', 'web', 'add', archive, '--ignore-scripts', '--offline', '--save-exact')
  await writeFile(join(home,'catalog-fixture.mjs'),await readFile(new URL(process.env.MAGI_SUITE_DIR?'./model-fixture34.mjs':'./core-fault-fixture.mjs',import.meta.url)))
  await writeFile(join(home,'bridge-fixture.mjs'),await readFile(new URL('./bridge-host-fixture.mjs',import.meta.url)))
  env.MAGI_FAULT_PACKAGE=join(profile,'node_modules/dsh-plugin-magi')
  await writeFile(join(profile, 'cordis.patch.yml'), JSON.stringify([
    { insert: [{ id: 'magi-ui-catalog', name: join(home, 'catalog-fixture.mjs') },{id:'magi-bridge-driver',name:join(home,'bridge-fixture.mjs')},{id:'magi-bridge-team',name:'@deepseek-ai/dsh-experimental-agent-team'},{id:'magi-bridge-auto',name:'@deepseek-ai/dsh-experimental-auto-review',config:{provider:'magi-driver',model:'driver'}}] },
    { id: 'locale', config: { preference: 'zh' } },
    { id: process.env.MAGI_SUITE_DIR?'magi-core':'magi', config: { llmMode: 'live', stubDelayMs: 0, unitRoutes: Object.fromEntries(['melchior','balthasar','casper'].map((key,i)=>[key,{mode:'fixed',provider:['magi-core-a','magi-core-b','magi-core-c'][i],model:'core-'+['a','b','c'][i],maxTokens:8000}])), dataDir: join(home, 'data'), ledgerDir: join(home, 'ledger'), historyLimit: 50 } },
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
  const checks=[]
  async function vote(mode,extra={}){
    await request('/magi-core-fixture',{mode})
    const id='magi-host-'+mode
    const response=await browserRequest('/magi/api/vote',{voteId:id,question:'请评估整理公开笔记的方案 '+mode,protocol:'independent',...extra})
    assert.equal(response.status,202,JSON.stringify(response));assert.equal(response.body.id,id)
    const result=await finished(id);assert.equal(result.key,id);return result
  }
  let envelope=await request('/magi/api/v3?resource=policy'),policy={...envelope.policy};delete policy.revision;delete policy.sha256
  Object.assign(policy,{integrationEnabled:true,reviewPlans:true,maxTokensPerTask:200000,automation:{mode:'rules',scopes:['research','architecture'],protectedTools:['bridge_sentinel'],excludedTools:['read','read_image','glob','grep','bridge_read'],ttlMs:1800000}})
  await request('/magi/api/v3?resource=policy',{revision:envelope.policy.revision,policy})
  const scenarios=[]
  for(const [name,prompt,expected,extra]of [
    ['ordinary','普通聊天：你好',0,{}],['readonly','只读勘察：检查公开接口，不形成候选',0,{}],
    ['explicit','请用 MAGI 审议这个候选方案',3,{}],['manual-tool','请用 MAGI 审议这个候选方案，并主动提交原生工具',3,{}],['research','制定重要科研实验方案',3,{}],['architecture','制定重大架构改造方案',3,{}],
    ['protected','制定受保护的重要科研实验方案',3,{}],['missing-candidate','无候选，受保护测试动作',0,{}],
    ['child','制定重要科研实验方案',3,{child:true}],['team','制定重要科研实验方案',3,{team:true}],
    ['auto','制定受保护的重要科研实验方案',3,{auto:true}]
  ]){
    const before=(await request('/magi-core-fixture')).calls.length
    const result=await request('/magi-bridge-fixture',{prompt,...extra})
    const after=(await request('/magi-core-fixture')).calls.length
    assert.equal(after-before,expected,name+': '+JSON.stringify(result));assert.equal(result.errors.length,0,name+JSON.stringify(result))
    if(name==='protected'||name==='auto')assert.equal(result.bodies,1,name+JSON.stringify(result))
    if(name==='missing-candidate')assert.equal(result.bodies,0)
    if(name==='auto')assert.equal(result.preset,'auto')
    scenarios.push({name,modelCalls:after-before,...result});checks.push(name);await writeFile(join(artifacts,'scenarios.json'),JSON.stringify(scenarios,null,2))
  }
  await shot('bridge-terminal')
  const automation=await browserRequest('/magi/api/v3?resource=policy');assert.equal(automation.body.automation.coverage.preRender,false)
  await writeFile(join(artifacts,'scenarios.json'),JSON.stringify(scenarios,null,2))
  assert.deepEqual(browserErrors,[])
  const state=await request('/magi-core-fixture')
  await writeFile(join(artifacts,'result.json'),JSON.stringify({version:meta.version,realHost:expectedDsh,realBrowser:true,modelMode:'synthetic LlmAdapter via actual Host',checks,modelCalls:state.calls.length,externalModelCalls:0,browserErrors,calls:state.calls},null,2))
  console.log(JSON.stringify({ok:true,checks:checks.length,artifacts,externalModelCalls:0}))
} catch(error){console.error(hostLog.replace(/([?&]token=)[^\s]+/g,'$1[redacted]').slice(-6000));throw error}
finally{ws?.close();await stop(browser);await stop(host);await rm(home,{recursive:true,force:true})}
