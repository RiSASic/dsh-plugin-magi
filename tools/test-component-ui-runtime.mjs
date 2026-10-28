import {stat} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {installSuite} from './install-components.mjs'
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
const directory = resolve(process.argv[2] || join(source,'dist/magi34-ui'))
// Test the supplied archive, including its actual Client version, on the exact
// declared Host. A stale workspace node_modules must fail before launching.
const artifacts = resolve(process.env.MAGI_ARTIFACT_DIR || join(source, 'release-artifacts', 'magi34-ui'))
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
  for(const p of archives.packages.filter(p=>p.group!=='suite'))dsh('plugin','--profile','web','add',join(directory,p.file),'--ignore-scripts','--offline','--save-exact')
  const legacy=process.env.MAGI_UI_LEGACY_ARCHIVE
  if(legacy)dsh('plugin','--profile','web','add',legacy,'--ignore-scripts','--offline','--save-exact')
  const profileMeta=JSON.parse(await readFile(join(profile,'package.json'),'utf8'));profileMeta.dsh.profile.bundles=['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app','dsh-plugin-magi-suite'];await writeFile(join(profile,'package.json'),JSON.stringify(profileMeta,null,2))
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
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:2000,deviceScaleFactor:1,mobile:false})
  await command('Page.navigate',{url:session.loginUrl})
  await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.title+' '+b.getAttribute('aria-label')).includes('MAGI'))`),'sidebar')
  for(let i=0;i<4;i++){
    await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>['继续','Continue','稍后配置','Configure later','Skip for now','Not now'].includes(b.textContent.trim()));if(b)b.click()})()`)
    await new Promise(r=>setTimeout(r,150))
  }
  const checks=[],lifecycles=[]
  const uiState=()=>request('/magi-ui-fixture')
  const initial=await uiState();await writeFile(join(artifacts,'initial-inventory.json'),JSON.stringify(initial,null,2))
  const magiBundles=initial.bundles.filter(p=>p.name.startsWith('dsh-plugin-magi'))
  assert.equal(magiBundles.length,process.env.MAGI_UI_LEGACY_ARCHIVE?7:6)
  for(const pkg of magiBundles.filter(p=>p.name!=='dsh-plugin-magi')){assert.ok(pkg.meta.title.zh);assert.equal(pkg.meta.title['zh-cn'],pkg.meta.title.zh);assert.ok(pkg.meta.description.zh);assert.ok(pkg.meta.icon?.startsWith('data:image/svg+xml;'));assert.equal(pkg.meta.error,undefined)}
  const suite=magiBundles.find(p=>p.name==='dsh-plugin-magi-suite');assert.equal(suite.meta.title.zh,'MAGI');assert.equal(suite.rows.length,6)
  assert.ok(magiBundles.filter(p=>p.name!=='dsh-plugin-magi-suite').every(p=>!p.enabled))
  const openPlugins=async()=>{await evaluate(`(()=>{const b=[...document.querySelectorAll('button[aria-label]')].find(b=>/^(关闭|Close|閉じる)$/.test(b.getAttribute('aria-label'))&&b.closest('[role=dialog],[class*=dialog]'));b?.click()})()`);await sleep(200);if(await evaluate(`!!document.querySelector('[data-plugin-detail]')`)){await click(`document.querySelector('[class*=crumb]')`)}else if(!await evaluate(`!!document.querySelector('[data-plugin-package="dsh-plugin-magi-suite"]')`))await click(`[...document.querySelectorAll('button,[role=button]')].find(b=>/^(插件|Plugins|プラグイン)$/.test(b.textContent.trim()))`);await until(()=>evaluate(`!!document.querySelector('[data-plugin-package="dsh-plugin-magi-suite"]')`),'installed plugin cards')}
  const openSuite=async()=>{await openPlugins();await click(`document.querySelector('[data-plugin-package="dsh-plugin-magi-suite"] button')`);await until(()=>evaluate(`!!document.querySelector('[data-plugin-detail="dsh-plugin-magi-suite"]')`),'Suite details');await until(()=>evaluate(`document.querySelector('[data-magi-component="magi-core"]')?.getAttribute('data-runtime')==='managed'`),'runtime facts from host')}
  await openPlugins()
  const cards=await evaluate(`[...document.querySelectorAll('[data-plugin-package]')].filter(e=>e.getAttribute('data-plugin-package').startsWith('dsh-plugin-magi')).map(e=>({package:e.getAttribute('data-plugin-package'),text:e.textContent,images:e.querySelectorAll('img').length}))`)
  assert.equal(cards.filter(c=>c.text.includes('MAGI 三贤人')).length,process.env.MAGI_UI_LEGACY_ARCHIVE?1:0)
  await evaluate(`(()=>{const page=document.querySelector('[data-plugin-package="dsh-plugin-magi-suite"]').closest('[class*=page]');page.scrollTop=0})()`)
  await sleep(3000);await shot('zh-installed-list')
  for(const [pkg,badge]of [['dsh-plugin-magi-synthesis','已随 MAGI 运行'],...(process.env.MAGI_UI_LEGACY_ARCHIVE?[['dsh-plugin-magi','旧版回滚包']]:[])]){
   await click(`document.querySelector('[data-plugin-package="${pkg}"] button[class*=cardOpen]')`);await until(()=>evaluate(`document.querySelector('[data-magi-management-badge]')?.textContent.includes(${JSON.stringify(badge)})`),'native detail badge '+pkg);await shot('zh-'+pkg+'-detail');await openPlugins()
  }
  checks.push('standalone-off-managed-active-explanation','legacy-rollback-detail-distinguished')
  await click(`document.querySelector('[data-plugin-package="dsh-plugin-magi-suite"] button')`)
  await until(()=>evaluate(`!!document.querySelector('[data-magi-component="magi-core"]')`),'Suite explanation')
  await evaluate(`document.querySelector('[data-plugin-detail]').parentElement.scrollTop=0`);await shot('zh-suite-top')
  await evaluate(`document.querySelector('[data-plugin-row]')?.scrollIntoView()`);await shot('zh-suite-components')
  const toggle=async(id,enabled)=>{
   const state=await uiState(),row=state.bundles.find(p=>p.name==='dsh-plugin-magi-suite').rows.find(r=>r.rowId===id);assert.ok(row.entryId);const selector=`[data-plugin-row=${JSON.stringify(row.entryId)}] [role=switch]`
   await click(`document.querySelector(${JSON.stringify(selector)})`)
   await until(async()=>{const s=await uiState(),declared=s.bundles.find(p=>p.name==='dsh-plugin-magi-suite').rows.find(r=>r.rowId===id),r=s.plugins.find(p=>p.entryId===declared.entryId);return r.enabled===enabled&&(!enabled||r.fiberPhase==='active')},'native row toggle '+id)
   lifecycles.push({id,enabled,host:'native Plugin Manager row switch'})
  }
  const nativeVote=async label=>{const r=await request('/magi-ui-fixture',{vote:true});assert.equal(r.isError,false,label);assert.equal(r.value.coreStatus,'complete',label);return r.value}
  await nativeVote('baseline');checks.push('basic-triad-native-vote')
  const before={history:(await request('/magi/api/history?limit=100')).items,config:(await request('/magi/api/config')).config,personas:(await request('/magi/api/personas')).units.map(p=>p.sha256),policy:(await request('/magi/api/v3?resource=policy')).policy}
  for(const id of ['magi-synthesis','magi-agent-bridge']){
   for(let cycle=0;cycle<2;cycle++){
    await toggle(id,false);assert.equal((await uiState()).coreAvailable,true);await until(()=>evaluate(`document.querySelector('[data-magi-component="${id}"]')?.getAttribute('data-runtime')==='stopped'`),'actual disabled state')
    if(cycle===0)await shot(id+'-off')
    await nativeVote(id+' disabled');await toggle(id,true);const s=await uiState();assert.equal(s.plugins.filter(p=>p.moduleName==='dsh-plugin-'+id&&p.enabled&&p.fiberPhase==='active').length,1)
    await until(()=>evaluate(`document.querySelector('[data-magi-component="${id}"]')?.getAttribute('data-runtime')==='managed'`),'actual restored state')
   }
  }
  checks.push('native-synthesis-disable-restore','native-bridge-disable-restore','no-duplicate-registrations')
  await request('/magi-ui-fixture',{row:'magi-core',enabled:false})
  await until(async()=>{const s=await uiState();return !s.coreAvailable&&s.plugins.filter(p=>/^dsh-plugin-magi-/.test(p.moduleName)).every(p=>p.fiberPhase!=='active')},'Core dependency suspension')
  await shot('core-disabled-native')
  await request('/magi-ui-fixture',{row:'magi-core',enabled:true});await until(async()=>{const s=await uiState();return s.coreAvailable&&s.plugins.some(p=>p.moduleName==='dsh-plugin-magi-suite'&&p.fiberPhase==='active')},'Core restored');checks.push('core-dependency-suspension')
  // Suite selection and independent Core+UI are exercised via the same official APIs the native switches call.
  await request('/magi-ui-fixture',{bundle:'dsh-plugin-magi-suite',enabled:false})
  await until(async()=>!(await uiState()).coreAvailable,'Suite actually stops all components')
  assert.equal((await uiState()).plugins.filter(p=>/^dsh-plugin-magi-/.test(p.moduleName)&&p.fiberPhase==='active').length,0)
  await request('/magi-ui-fixture',{bundle:'dsh-plugin-magi-core',enabled:true});await request('/magi-ui-fixture',{bundle:'dsh-plugin-magi-ui',enabled:true});await until(async()=>(await request('/magi/api/settings')).diagnostics.version===meta.version,'Core + UI')
  await nativeVote('Core + UI only');assert.deepEqual([...new Set((await uiState()).components.map(c=>c.name))],['dsh-plugin-magi-ui'])
  await request('/magi-ui-fixture',{bundle:'dsh-plugin-magi-ui',enabled:false});await request('/magi-ui-fixture',{bundle:'dsh-plugin-magi-core',enabled:false});await request('/magi-ui-fixture',{bundle:'dsh-plugin-magi-suite',enabled:true});await until(async()=>(await uiState()).components.length===6,'Suite restored');checks.push('suite-off-stops-components','core-ui-independent')
  // Persisted data, not ephemeral UI state, must survive these actions.
  const restoredHistory=(await request('/magi/api/history?limit=100')).items
  for(const old of before.history)assert.deepEqual(restoredHistory.find(h=>h.key===old.key),old)
  assert.deepEqual((await request('/magi/api/config')).config,before.config);assert.deepEqual((await request('/magi/api/personas')).units.map(p=>p.sha256),before.personas);assert.deepEqual((await request('/magi/api/v3?resource=policy')).policy,before.policy)
  checks.push('history-personas-routes-policy-preserved')
  await command('Page.navigate',{url:session.loginUrl});await until(()=>evaluate(`!!document.querySelector('[data-plugin-css]')||!!document.querySelector('button')`),'client restored');await sleep(500);await openSuite()
  const variants=join(artifacts,'test-packages'),coreFile=join(profile,'node_modules/dsh-plugin-magi-core/package.json')
  const coreStamp=async()=>({path:await realpath(coreFile),ino:(await stat(coreFile)).ino,sha:createHash('sha256').update(await readFile(coreFile)).digest('hex')})
  const originalCore=await coreStamp(),updates=[]
  const codeVersion='3.4.0-alpha.2.ui-test.1'
  execFileSync(process.execPath,[join(source,'tools/build-components.mjs'),'--component','code-review','--version',codeVersion,'--output',variants],{cwd:source,stdio:'pipe'})
  const codeArchive=version=>join(version===meta.version?directory:variants,'dsh-plugin-magi-code-review-'+version+'.tgz')
  for(const version of [codeVersion,meta.version]){
   await stop(host);hostLog=''
   const workspacePath=join(profile,'pnpm-workspace.yaml'),workspace=await readFile(workspacePath,'utf8'),line=workspace.match(/^overrides: (\{.*\})$/m),overrides=JSON.parse(line[1]);overrides['dsh-plugin-magi-code-review']='file:'+codeArchive(version);await writeFile(workspacePath,workspace.replace(line[0],'overrides: '+JSON.stringify(overrides)))
   execFileSync('pnpm',['add',codeArchive(version),'--offline','--ignore-scripts','--save-exact'],{cwd:profile,env,stdio:'pipe'})
   assert.deepEqual(await coreStamp(),originalCore);session=await launch();const state=await uiState();assert.equal(state.components.find(c=>c.service==='codeReview').version,version);await nativeVote('Code Review update or rollback');updates.push({version,coreUnchanged:true,instances:state.plugins.filter(p=>p.moduleName==='dsh-plugin-magi-code-review'&&p.enabled&&p.fiberPhase==='active').length})
  }
  await stop(host);hostLog='';dsh('plugin','--profile','web','remove','dsh-plugin-magi-code-review');assert.deepEqual(await coreStamp(),originalCore);session=await launch();let removedState=await uiState();assert.equal(removedState.plugins.filter(p=>p.moduleName==='dsh-plugin-magi-code-review'&&p.enabled&&p.fiberPhase==='active').length,1);assert.ok(!removedState.bundles.some(p=>p.name==='dsh-plugin-magi-code-review'))
  await stop(host);hostLog='';dsh('plugin','--profile','web','add',codeArchive(meta.version),'--offline','--ignore-scripts','--save-exact');const restoredMeta=JSON.parse(await readFile(join(profile,'package.json'),'utf8'));restoredMeta.dsh.profile.bundles=restoredMeta.dsh.profile.bundles.filter(n=>n!=='dsh-plugin-magi-code-review');await writeFile(join(profile,'package.json'),JSON.stringify(restoredMeta,null,2));session=await launch();assert.deepEqual(await coreStamp(),originalCore);assert.equal((await uiState()).plugins.filter(p=>p.moduleName==='dsh-plugin-magi-code-review'&&p.enabled&&p.fiberPhase==='active').length,1)
  checks.push('independent-code-package-update-rollback-core-unchanged','remove-standalone-retains-required-suite-dependency','restore-package-no-duplicate-registration')
  await writeFile(join(artifacts,'package-updates.json'),JSON.stringify({updates,coreUnchanged:true,standaloneRemovalDoesNotDisableSuiteDependency:true,requiresRestartForDiskUpdates:true},null,2))
  await command('Page.navigate',{url:session.loginUrl});await sleep(1000)
  await click(`[...document.querySelectorAll('button')].filter(b=>{const r=b.getBoundingClientRect();return r.x<240&&r.y>innerHeight-180}).at(-1)`)
  await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=menuitem]')].find(b=>/^(设置|Settings)$/.test(b.textContent.trim()))`),'settings menu')
  await click(`[...document.querySelectorAll('button,[role=menuitem]')].find(b=>/^(设置|Settings)$/.test(b.textContent.trim()))`)
  await until(()=>evaluate(`!!document.querySelector('[data-shortcut-modal=settings]')`),'native settings')
  assert.equal(await evaluate(`[...document.querySelectorAll('[data-shortcut-modal=settings] nav button')].filter(b=>b.textContent.includes('MAGI')).length`),1)
  await click(`[...document.querySelectorAll('[data-shortcut-modal=settings] nav button')].find(b=>b.textContent.includes('MAGI'))`)
  await until(()=>evaluate(`document.querySelectorAll('.magi-settings-tabs [role=tab]').length===5`),'five settings tabs');await shot('zh-single-settings')
  await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});checks.push('single-settings-entry-five-tabs')
  // Three UI languages: Host preference saved only in this disposable profile, then browser reload.
  for(const language of ['zh','en','ja']){
   const patch=yaml.load(await readFile(join(profile,'cordis.patch.yml'),'utf8'));patch.find(e=>e.id==='locale').config.preference=language;await writeFile(join(profile,'cordis.patch.yml'),JSON.stringify(patch));
   await stop(host);hostLog='';session=await launch();await command('Page.navigate',{url:session.loginUrl});await sleep(1000);await openSuite();await shot(language+'-suite-detail')
   const details=await evaluate(`document.querySelector('[data-plugin-detail="dsh-plugin-magi-suite"]').textContent`);assert.ok(details.includes(language==='zh'?'组件装载说明':language==='en'?'Component loading':'コンポーネントの読み込み'))
   await openPlugins();await evaluate(`(()=>{const page=document.querySelector('[data-plugin-package="dsh-plugin-magi-suite"]').closest('[class*=page]');page.scrollTop=0})()`);await shot(language+'-installed-list')
  }
  checks.push('zh-en-ja-native-metadata-and-management')
  assert.deepEqual(browserErrors,[])
  await writeFile(join(artifacts,'ui-result.json'),JSON.stringify({version:meta.version,realHost:expectedDsh,realBrowser:true,externalModelCalls:0,modelMode:'stub (synthetic); no real Provider calls',checks,lifecycles,cards,browserErrors,packages:magiBundles.map(p=>({name:p.name,version:p.version,enabled:p.enabled,title:p.meta?.title,description:p.meta?.description,rows:p.rows.map(r=>({rowId:r.rowId,entryId:r.entryId,moduleName:r.moduleName,enabled:r.enabled,phase:initial.plugins.find(p=>p.entryId===r.entryId)?.fiberPhase}))}))},null,2))
  console.log(JSON.stringify({ok:true,checks:checks.length,artifacts}))
}catch(error){console.error(hostLog.replace(/([?&]token=)[^\s]+/g,'$1[redacted]').slice(-4000));throw error}
finally{ws?.close();await stop(browser);await stop(host);await rm(home,{recursive:true,force:true})}
