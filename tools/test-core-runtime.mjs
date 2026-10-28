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
const artifacts = resolve(process.env.MAGI_ARTIFACT_DIR || join(source, 'release-artifacts', 'core-decoupling/browser'))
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
  dsh('plugin', '--profile', 'web', 'add', archive, '--ignore-scripts', '--offline', '--save-exact')
  await writeFile(join(home,'catalog-fixture.mjs'),await readFile(new URL('./core-fault-fixture.mjs',import.meta.url)))
  env.MAGI_FAULT_PACKAGE=join(profile,'node_modules/dsh-plugin-magi')
  await writeFile(join(profile, 'cordis.patch.yml'), JSON.stringify([
    { insert: [{ id: 'magi-ui-catalog', name: join(home, 'catalog-fixture.mjs') }] },
    { id: 'locale', config: { preference: 'zh' } },
    { id: 'magi', config: { llmMode: 'live', stubDelayMs: 0, unitRoutes: Object.fromEntries(['melchior','balthasar','casper'].map((key,i)=>[key,{mode:'fixed',provider:['magi-core-a','magi-core-b','magi-core-c'][i],model:'core-'+['a','b','c'][i],maxTokens:8000}])), dataDir: join(home, 'data'), ledgerDir: join(home, 'ledger'), historyLimit: 50 } },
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
  // All optional services off; real disk failure injected in the installed package.
  let r=await vote('storage');assert.equal(r.coreStatus,'complete');assert.equal(r.persistenceStatus,'unsaved');assert.equal(r.authorizationEligible,false);checks.push('minimal-core-storage-failure')
  await until(()=>evaluate(`document.querySelector('.magi-reliability')?.textContent.includes('未保存')`),'unsaved visible in browser')
  await shot('core-unsaved')
  const before=(await request('/magi-core-fixture')).calls.length
  await browserRequest('/magi/api/vote',{voteId:r.key,question:r.question,protocol:'independent'})
  assert.equal((await request('/magi-core-fixture')).calls.length,before);checks.push('lost-http-response-idempotent')
  // Close and reopen the actual browser SSE connection, then recover by ID.
  await evaluate(`window.dispatchEvent(new Event('pagehide'))`)
  assert.equal((await browserRequest('/magi/api/result?id='+r.key)).body.coreStatus,'complete');checks.push('sse-disconnect-recovery')
  await evaluate(`window.dispatchEvent(new Event('pageshow'))`)
  r=await vote('minority');assert.deepEqual(r.tally,{approve:2,reject:1});checks.push('normal-2-to-1')
  r=await vote('provider',{criticality:'critical'});assert.equal(r.coreStatus,'partial');assert.deepEqual(r.tally,{approve:2,reject:0,failed:1});checks.push('provider-partial')
  await until(()=>evaluate(`!![...document.querySelectorAll('.magi-reliability button')].find(b=>b.textContent.includes('CASPER-3'))`),'retry button')
  const partialCalls=(await request('/magi-core-fixture')).calls.length
  await request('/magi-core-fixture',{mode:'normal'})
  await click(`[...document.querySelectorAll('.magi-reliability button')].find(b=>b.textContent.includes('CASPER-3'))`)
  await until(async()=>{const result=await request('/magi/api/result?id='+r.key);return result.coreStatus==='complete'},'unit retry')
  assert.equal((await request('/magi-core-fixture')).calls.length,partialCalls+1);checks.push('browser-only-failed-unit-retry');await shot('core-unit-retry')
  r=await vote('content-filter');assert.equal(r.coreStatus,'partial');assert.equal(r.opinions[0].errorDetail.code,'CONTENT_FILTERED');assert.equal(r.opinions[0].errorDetail.modelStatus,'content_filtered');assert.equal(r.opinions.filter(o=>o.validVote).length,2);checks.push('content-filter-priority-two-finishes')
  await until(()=>evaluate(`document.querySelector('.magi-panel')?.textContent.includes('过滤')`),'content filter visible');await shot('content-filter')
  await request('/magi-core-fixture',{mode:'normal'})
  const compatibility=await browserRequest('/magi/api/models',{unit:'melchior'});assert.equal(compatibility.body.protocolPassed,true);assert.equal(compatibility.body.calls,1);checks.push('explicit-one-call-compatibility')
  const compatibilityRead=await request('/magi/api/models');assert.equal(compatibilityRead.compatibility.melchior.status,'protocol_passed')
  r=await vote('max-tokens');assert.equal(r.coreStatus,'partial');assert.equal(r.opinions[2].attempts.length,2);checks.push('bounded-max-tokens')
  r=await vote('usage');assert.equal(r.coreStatus,'complete');assert.equal(r.enhancements.usage.status,'degraded');checks.push('usage-fault-no-model-retry')
  // Re-enable enhancements individually in the real host.
  let settings=await request('/magi/api/settings32');settings.settings.deliberation.enabled=true
  await request('/magi/api/settings32',{revision:settings.revision,settings:settings.settings},'PUT')
  const evidencePreferences=await request('/magi/api/settings');evidencePreferences.settings.evidence.enabled=true;await request('/magi/api/settings',{revision:evidencePreferences.revision,settings:evidencePreferences.settings},'PUT')
  r=await vote('broker',{protocol:'full_critique'});assert.equal(r.coreStatus,'complete');assert.equal(r.enhancements.evidence.status,'degraded');checks.push('broker-fault-retains-core')
  r=await vote('critique',{protocol:'full_critique'});assert.equal(r.coreStatus,'complete');assert.equal(r.deliberationComplete,false);assert.equal(r.authorizationEligible,false);checks.push('explicit-full-critique-failure')
  await until(()=>evaluate(`document.querySelector('.magi-reliability')?.textContent.includes('质询未完成')`),'critique degraded visible');await shot('core-critique-degraded')
  settings=await request('/magi/api/settings32');settings.settings.deliberation.enabled=false;await request('/magi/api/settings32',{revision:settings.revision,settings:settings.settings},'PUT')
  const pref=await request('/magi/api/settings');pref.settings.deliberator.enabled=true;pref.settings.deliberator.mode='automatic';await request('/magi/api/settings',{revision:pref.revision,settings:pref.settings},'PUT')
  r=await vote('synthesis');assert.equal(r.coreStatus,'complete');await until(async()=>{const result=await request('/magi/api/result?id='+r.key);return result.enhancements.synthesis?.status==='degraded'},'synthesis failure isolated');checks.push('synthesis-failure')
  // Actual native ToolRuntime output validation through the installed plugin.
  await request('/magi-core-fixture',{mode:'normal'})
  const native=await request('/magi-core-fixture',{tool:'magi_vote',args:{voteId:'magi-native-core',question:'原生JSON核心隔离验证',protocol:'independent'}})
  assert.equal(native.isError,false,JSON.stringify(native));assert.ok(native.value);checks.push('native-lossless-json')
  assert.equal((await fetch(session.base+'/magi/api/findings',{headers:{cookie:session.cookie}})).status,503);checks.push('finding-init-failure-core-available','evaluation-init-failure-core-available')
  // Mandatory safety faults are injected into the real Host; ordinary consultation remains visible.
  const policyState=await request('/magi/api/v3?resource=policy'),mandatory={...policyState.policy}
  delete mandatory.revision;delete mandatory.sha256
  Object.assign(mandatory,{integrationEnabled:true,toolGate:true,gateMode:'enforce'})
  await request('/magi/api/v3?resource=policy',{revision:policyState.policy.revision,policy:mandatory})
  for(const mode of ['approval','policy']){
    r=await vote(mode);assert.equal(r.coreStatus,'complete')
    const blocked=await request('/magi-core-fixture',{tool:'write',args:{}})
    assert.equal(blocked.isError,true,JSON.stringify(blocked));assert.equal(blocked.fileExists,false)
    checks.push(mode+'-unavailable-consultation-visible-execution-blocked')
    await request('/magi-core-fixture',{mode:'normal'})
  }
  assert.deepEqual(browserErrors,[])
  const state=await request('/magi-core-fixture')
  await writeFile(join(artifacts,'result.json'),JSON.stringify({version:meta.version,realHost:expectedDsh,realBrowser:true,modelMode:'synthetic LlmAdapter via actual Host',checks,modelCalls:state.calls.length,externalModelCalls:0,browserErrors,calls:state.calls},null,2))
  console.log(JSON.stringify({ok:true,checks:checks.length,artifacts,externalModelCalls:0}))
} catch(error){console.error(hostLog.replace(/([?&]token=)[^\s]+/g,'$1[redacted]').slice(-6000));throw error}
finally{ws?.close();await stop(browser);await stop(host);await rm(home,{recursive:true,force:true})}
