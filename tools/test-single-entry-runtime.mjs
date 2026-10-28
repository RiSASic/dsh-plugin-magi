import {stat} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {installSuite,suiteProfileManifest} from './install-components.mjs'
/** Real native Plugin Manager UI acceptance in a disposable DSH Profile; stub models only. */
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, cp, writeFile, readFile, symlink, realpath, rm, readdir, access } from 'node:fs/promises'
import { spawn, execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { initProfile } from '@deepseek-ai/dsh-app-boot'

const source = fileURLToPath(new URL('..', import.meta.url))
const meta = JSON.parse(await readFile(join(source, 'package.json')))
const directory = resolve(process.argv[2] || join(source,'dist/magi34-single'))
// Test the supplied archive, including its actual Client version, on the exact
// declared Host. A stale workspace node_modules must fail before launching.
const artifacts = resolve(process.env.MAGI_ARTIFACT_DIR || join(source, 'release-artifacts', 'magi34-single'))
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
  const archives=JSON.parse(await readFile(join(directory,'BUILD.json'),'utf8'))
  const legacy=process.env.MAGI_UI_LEGACY_ARCHIVE
  if(legacy){await cp(legacy,join(home,'rollback-legacy.tgz'));dsh('plugin','--profile','web','add',legacy,'--ignore-scripts','--offline','--save-exact')}
  const profileMeta=suiteProfileManifest(JSON.parse(await readFile(join(profile,'package.json'),'utf8')));await writeFile(join(profile,'package.json'),JSON.stringify(profileMeta,null,2))
  dsh('plugin','--profile','web','add',join(directory,archives.packages.find(p=>p.group==='suite').file),'--lockfile-only','--ignore-scripts','--offline','--save-exact')
  if(process.env.MAGI_SEED_DATA){await cp(join(process.env.MAGI_SEED_DATA,'settings'),join(home,'data'),{recursive:true});await cp(join(process.env.MAGI_SEED_DATA,'ledger'),join(home,'ledger'),{recursive:true})}
  await writeFile(join(home,'component-fixture.mjs'),await readFile(new URL('./ui-host-fixture.mjs',import.meta.url)))
  await writeFile(join(profile,'cordis.patch.yml'),JSON.stringify([
    {insert:[{id:'magi-ui-fixture',name:join(home,'component-fixture.mjs')}]},
    {id:'locale',config:{preference:'zh'}},
    {id:'magi-core',config:{llmMode:'stub',stubDelayMs:0,dataDir:join(home,'data'),ledgerDir:join(home,'ledger'),historyLimit:50}}
  ]),{mode:0o600})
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
  const config = await request('/magi/api/config'); assert.equal(config.config.llmMode, 'stub')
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
  const shot = async name => {if(process.env.MAGI_SEED_DATA)return; const result = await command('Page.captureScreenshot', { format: 'png' }); await writeFile(join(artifacts, name + '.png'), Buffer.from(result.data, 'base64')) }
  const click = async expression => { const ok = await evaluate(`(()=>{const b=${expression};if(!b)return false;b.click();return true})()`); assert.ok(ok, 'click target') }
  await command('Runtime.enable');await command('Page.enable')
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1200,deviceScaleFactor:1,mobile:false})
  await command('Page.navigate',{url:session.loginUrl})
  await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.title+' '+b.getAttribute('aria-label')).includes('MAGI'))`),'sidebar')
  for(let i=0;i<4;i++){
    await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>['继续','Continue','稍后配置','Configure later','Skip for now','Not now'].includes(b.textContent.trim()));if(b)b.click()})()`)
    await new Promise(r=>setTimeout(r,150))
  }
  const checks=[],lifecycles=[],uiState=()=>request('/magi-ui-fixture')
  const initial=await uiState(),suiteOf=s=>s.bundles.find(p=>p.name==='dsh-plugin-magi-suite'),active=(s,id)=>s.plugins.filter(p=>p.moduleName==='dsh-plugin-'+id&&p.enabled&&p.fiberPhase==='active')
  assert.deepEqual(initial.bundles.filter(p=>p.name.startsWith('dsh-plugin-magi')).map(p=>p.name),['dsh-plugin-magi-suite']);assert.equal(suiteOf(initial).rows.length,5)
  const assertRuntime=async()=>{const s=await uiState();for(const id of ['magi-core','magi-ui','magi-agent-bridge','magi-synthesis','magi-code-review'])assert.equal(active(s,id).length,1);return s}
  await assertRuntime();checks.push('one-native-MAGI-bundle-five-live-components')
  const openPlugins=async()=>{
   await evaluate(`(()=>{const b=[...document.querySelectorAll('button[aria-label]')].find(b=>/^(关闭|Close|閉じる)$/.test(b.getAttribute('aria-label'))&&b.closest('[role=dialog],[class*=dialog]'));b?.click()})()`);await sleep(100)
   if(await evaluate(`!!document.querySelector('[data-plugin-detail]')`))await click(`document.querySelector('[class*=crumb]')`)
   else if(!await evaluate(`!!document.querySelector('[data-plugin-package="dsh-plugin-magi-suite"]')`))await click(`[...document.querySelectorAll('button,[role=button]')].find(b=>/^(插件|Plugins|プラグイン)$/.test(b.textContent.trim()))`)
   await until(()=>evaluate(`!!document.querySelector('[data-plugin-package="dsh-plugin-magi-suite"]')`),'native card')
   assert.equal(await evaluate(`document.querySelectorAll('[data-plugin-package^="dsh-plugin-magi"]').length`),1)
  }
  const openSuite=async()=>{await openPlugins();await click(`document.querySelector('[data-plugin-package="dsh-plugin-magi-suite"] button[class*=cardOpen]')`);await until(()=>evaluate(`document.querySelectorAll('[data-plugin-row]').length===5`),'five native component rows');assert.equal(await evaluate(`document.querySelectorAll('[data-magi-component-explanation], [data-magi-component], [data-plugin-config]').length`),0)}
  const vote=async()=>{const r=await request('/magi-ui-fixture',{vote:true});assert.equal(r.isError,false);assert.equal(r.value.coreStatus,'complete');return r.value}
  await vote();const preserved={history:(await request('/magi/api/history?limit=100')).items,config:(await request('/magi/api/config')).config,personas:(await request('/magi/api/personas')).units.map(p=>p.sha256),policy:(await request('/magi/api/v3?resource=policy')).policy}
  const toggle=async(id,enabled)=>{const state=await uiState(),row=suiteOf(state).rows.find(r=>r.rowId===id);await click(`document.querySelector(${JSON.stringify('[data-plugin-row="'+row.entryId+'"] [role=switch]')})`);await until(async()=>{const s=await uiState(),entry=s.plugins.find(p=>p.entryId===row.entryId);return entry?.enabled===enabled&&(!enabled||entry.fiberPhase==='active')},'component '+id);lifecycles.push({id,enabled,nativeSwitch:true})}
  await openSuite()
  for(const id of ['magi-synthesis','magi-agent-bridge','magi-code-review','magi-ui']){await toggle(id,false);assert.equal((await uiState()).coreAvailable,true);await vote();await toggle(id,true);await assertRuntime()}
  checks.push('native-optional-switches-preserve-core-vote-and-no-duplicates')
  await request('/magi-ui-fixture',{row:'magi-core',enabled:false});await until(async()=>!(await uiState()).coreAvailable,'core off');assert.equal((await uiState()).plugins.filter(p=>p.moduleName.startsWith('dsh-plugin-magi-')&&p.fiberPhase==='active').length,0);await request('/magi-ui-fixture',{row:'magi-core',enabled:true});await until(async()=>active(await uiState(),'magi-ui').length===1,'core on');checks.push('core-dependency-suspension')
  await request('/magi-ui-fixture',{bundle:'dsh-plugin-magi-suite',enabled:false});await until(async()=>!(await uiState()).coreAvailable,'suite off');assert.equal((await uiState()).plugins.filter(p=>p.moduleName.startsWith('dsh-plugin-magi-')&&p.fiberPhase==='active').length,0)
  // Plain Cordis packages remain independently usable without creating extra Bundles.
  const patchPath=join(profile,'cordis.patch.yml'),originalPatch=await readFile(patchPath,'utf8'),savedPatch=yaml.load(originalPatch),independentPatch=savedPatch.filter(e=>!['magi-core','magi-ui'].includes(e.id));independentPatch.push({insert:[{id:'magi-core',name:'dsh-plugin-magi-core',config:savedPatch.find(e=>e.id==='magi-core').config},{id:'magi-ui',name:'dsh-plugin-magi-ui'}]});await stop(host);hostLog='';await writeFile(patchPath,JSON.stringify(independentPatch));session=await launch();await vote();assert.deepEqual([...new Set((await uiState()).components.map(p=>p.name))],['dsh-plugin-magi-ui']);await stop(host);hostLog='';await writeFile(patchPath,originalPatch);session=await launch();await request('/magi-ui-fixture',{bundle:'dsh-plugin-magi-suite',enabled:true});await until(async()=>active(await uiState(),'magi-ui').length===1,'restore suite');checks.push('suite-off-stops-all-components','plain-core-ui-independent-without-extra-plugin-cards')
  const coreFile=join(profile,'node_modules/dsh-plugin-magi-core/package.json'),stamp=async()=>({path:await realpath(coreFile),ino:(await stat(coreFile)).ino,sha:createHash('sha256').update(await readFile(coreFile)).digest('hex')}),coreStamp=await stamp(),variants=join(home,'variants'),testVersion='1.0.1-test.1'
  execFileSync(process.execPath,[join(source,'tools/build-components.mjs'),'--component','code-review','--version',testVersion,'--output',variants],{cwd:source,stdio:'pipe'})
  for(const version of [testVersion,meta.version]){
   await stop(host);hostLog='';const archive=join(version===meta.version?directory:variants,'dsh-plugin-magi-code-review-'+version+'.tgz'),workspacePath=join(profile,'pnpm-workspace.yaml'),workspace=await readFile(workspacePath,'utf8'),line=workspace.match(/^overrides: ({.*})$/m),overrides=JSON.parse(line[1]);overrides['dsh-plugin-magi-code-review']='file:'+archive;await writeFile(workspacePath,workspace.replace(line[0],'overrides: '+JSON.stringify(overrides)));execFileSync('pnpm',['add',archive,'--ignore-scripts','--offline','--save-exact'],{cwd:profile,env,stdio:'pipe'});assert.deepEqual(await stamp(),coreStamp);session=await launch();const s=await assertRuntime();assert.equal(s.components.find(c=>c.service==='codeReview').version,version);assert.equal(s.bundles.filter(p=>p.name.startsWith('dsh-plugin-magi')).length,1);await vote()
  }
  checks.push('independent-code-update-rollback-keeps-core-and-single-card')
  for(const item of preserved.history)assert.deepEqual((await request('/magi/api/history?limit=100')).items.find(h=>h.key===item.key),item);assert.deepEqual((await request('/magi/api/config')).config,preserved.config);assert.deepEqual((await request('/magi/api/personas')).units.map(p=>p.sha256),preserved.personas);assert.deepEqual((await request('/magi/api/v3?resource=policy')).policy,preserved.policy);if(legacy)assert.deepEqual(await readFile(join(home,'rollback-legacy.tgz')),await readFile(legacy));checks.push('history-models-personas-policy-rollback-archive-preserved')
  await command('Page.navigate',{url:session.loginUrl});await sleep(800)
  await click(`[...document.querySelectorAll('button')].filter(b=>{const r=b.getBoundingClientRect();return r.x<240&&r.y>innerHeight-180}).at(-1)`);await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=menuitem]')].find(b=>/^(设置|Settings)$/.test(b.textContent.trim()))`),'settings menu');await click(`[...document.querySelectorAll('button,[role=menuitem]')].find(b=>/^(设置|Settings)$/.test(b.textContent.trim()))`);await until(()=>evaluate(`!!document.querySelector('[data-shortcut-modal=settings]')`),'settings');assert.equal(await evaluate(`[...document.querySelectorAll('[data-shortcut-modal=settings] nav button')].filter(b=>b.textContent.includes('MAGI')).length`),1);await click(`[...document.querySelectorAll('[data-shortcut-modal=settings] nav button')].find(b=>b.textContent.includes('MAGI'))`);await until(()=>evaluate(`document.querySelectorAll('.magi-settings-tabs [role=tab]').length===5`),'tabs');checks.push('one-settings-entry-five-tabs');
  await click(`[...document.querySelectorAll('.magi-settings-tabs [role=tab]')].find(b=>/自动化|Automation|自動化/.test(b.textContent))`);
  await until(()=>evaluate(`!!document.querySelector('[data-magi-settings-group=automation]')`),'automation tab');
  assert.equal(await evaluate(`[...document.querySelectorAll('[data-magi-settings-group=automation] input')].some(e=>/Token|自动审议次数|每日|每月/.test(e.getAttribute('aria-label')||''))`),false);
  assert.ok(await evaluate(`document.querySelector('[data-magi-settings-group=automation]').textContent.includes('由 Agent 自主决定是否调用')`));checks.push('automation-shows-agent-discretion-without-token-or-money-budget-controls');
  await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})
  for(const language of ['zh','en','ja']){await stop(host);hostLog='';const patch=yaml.load(await readFile(patchPath,'utf8'));patch.find(e=>e.id==='locale').config.preference=language;await writeFile(patchPath,JSON.stringify(patch));session=await launch();await command('Page.navigate',{url:session.loginUrl});await sleep(800);await openPlugins();await sleep(2000);await shot(language+'-single-plugin');await openSuite();const text=await evaluate(`document.querySelector('[data-plugin-detail]').textContent`);assert.ok(!text.includes('独立入口')&&!text.includes('组件装载说明'));await shot(language+'-components-only')}
  checks.push('zh-en-ja-one-card-one-native-list-no-extra-explanations');assert.deepEqual(browserErrors,[])
  await writeFile(join(artifacts,'result.json'),JSON.stringify({version:meta.version,realHost:expectedDsh,realBrowser:true,checks,lifecycles,browserErrors,externalModelCalls:0,modelMode:'Core stub; no paid Provider calls',coreUnchangedDuringUpdate:true,pluginCards:1,nativeComponentRows:5},null,2));console.log(JSON.stringify({passed:true,checks:checks.length,artifacts}))
}catch(error){console.error(hostLog.replace(/([?&]token=)[^\s]+/g,'$1[redacted]').slice(-4000));throw error}
finally{ws?.close();await stop(browser);await stop(host);await rm(home,{recursive:true,force:true})}
