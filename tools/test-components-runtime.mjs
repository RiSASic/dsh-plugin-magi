import {stat} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {installSuite} from './install-components.mjs'
/** MAGI 3.3: boot a disposable real DSH Web profile from the packed archive. Stub only. */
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
const directory = resolve(process.argv[2] || join(source,'dist/magi101'))
// Test the supplied archive, including its actual Client version, on the exact
// declared Host. A stale workspace node_modules must fail before launching.
meta.version=JSON.parse(await readFile(join(directory,'BUILD.json'),'utf8')).packages.find(p=>p.group==='core').version
const artifacts = resolve(process.env.MAGI_ARTIFACT_DIR || join(source, 'release-artifacts', 'magi34/C2-browser'))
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
  if(process.env.MAGI_CORE_ONLY){const manifest=JSON.parse(await readFile(join(directory,'BUILD.json'),'utf8'));dsh('plugin','--profile','web','add',join(directory,manifest.packages.find(p=>p.group==='core').file),'--ignore-scripts','--offline','--save-exact')}else {
    await installSuite({profile,directory,cli,env})
    // Independent component updates need Core declared at the profile peer boundary,
    // as in production; a transitive Suite dependency is not a root peer for pnpm.
    const coreArchive=JSON.parse(await readFile(join(directory,'BUILD.json'),'utf8')).packages.find(p=>p.group==='core')
    dsh('plugin','--profile','web','add',join(directory,coreArchive.file),'--ignore-scripts','--offline','--save-exact')
    const profileManifest=JSON.parse(await readFile(join(profile,'package.json'),'utf8'))
    profileManifest.dsh.profile.bundles=profileManifest.dsh.profile.bundles.filter(name=>name!=='dsh-plugin-magi-core')
    await writeFile(join(profile,'package.json'),JSON.stringify(profileManifest,null,2)+'\n')
  }
  if(process.env.MAGI_SEED_DATA){await cp(join(process.env.MAGI_SEED_DATA,'settings'),join(home,'data'),{recursive:true});await cp(join(process.env.MAGI_SEED_DATA,'ledger'),join(home,'ledger'),{recursive:true})}
  await writeFile(join(home,'component-fixture.mjs'),await readFile(new URL('./component-host-fixture.mjs',import.meta.url)))
  await writeFile(join(profile,'cordis.patch.yml'),JSON.stringify([
    ...(process.env.MAGI_CORE_ONLY?[{insert:[{id:'magi-core',name:'dsh-plugin-magi-core'}]}]:[]),
    {insert:[{id:'magi-component-fixture',name:join(home,'component-fixture.mjs')}]},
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
  if(process.env.MAGI_CORE_ONLY){
    await mkdir(artifacts,{recursive:true});assert.equal((await fetch(session.base+'/magi/api/config',{headers:{cookie:session.cookie}})).status,404)
    const state=await request('/magi-component-fixture');assert.deepEqual(state.components,[])
    const native=await request('/magi-component-fixture',{tool:'magi_vote',args:{question:'仅安装 Core 时整理公开笔记是否可行？',protocol:'independent'}})
    assert.equal(native.isError,false,JSON.stringify(native));assert.equal(native.value.coreStatus,'complete')
    assert.equal(await readFile(join(profile,'node_modules/dsh-plugin-magi-ui/package.json'),'utf8').then(()=>true,()=>false),false)
    await writeFile(join(artifacts,'result.json'),JSON.stringify({onlyCoreInstalled:true,realHost:expectedDsh,nativeVote:native.value.coreStatus,optionalPackagesInstalled:false,externalModelCalls:0},null,2));console.log(JSON.stringify({ok:true,onlyCoreInstalled:true,artifacts}))
  }else{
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
  await command('Runtime.enable');await command('Log.enable');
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
  const lifecycle=[]
  let state=await request('/magi-component-fixture');assert.equal(state.components.length,5,JSON.stringify(state));assert.equal(state.codeTool,true)
  const native=async(id)=>{const r=await request('/magi-component-fixture',{tool:'magi_vote',args:{voteId:id,question:'仅验证公开笔记整理的可行性',protocol:'independent'}});assert.equal(r.isError,false,JSON.stringify(r));assert.equal(r.value.coreStatus,'complete');return r.value}
  await native('magi-component-initial');checks.push('core-ui-native')
  for(const component of ['synthesis','agent-bridge','code-review']){
    for(let cycle=0;cycle<2;cycle++){
      state=await request('/magi-component-fixture',{component,enabled:false});assert.equal(state.sameCore,true);if(component==='code-review')assert.equal(state.codeTool,false)
      await native('magi-disabled-'+component+'-'+cycle)
      state=await request('/magi-component-fixture',{component,enabled:true});assert.equal(state.sameCore,true,JSON.stringify(state));if(component==='code-review')assert.equal(state.codeTool,true,JSON.stringify(state))
      lifecycle.push({component,cycle,components:state.components})
    }
    checks.push('independent-'+component+'-lifecycle')
  }
  await request('/magi-component-fixture',{component:'agent-bridge',enabled:false})
  const allowed=await request('/magi-component-fixture',{tool:'component_sentinel'});assert.equal(allowed.isError,false);assert.equal(allowed.bodies,1)
  await native('magi-bridge-absent');await request('/magi-component-fixture',{component:'agent-bridge',enabled:true});checks.push('bridge-reminder-only-no-mandatory-review')
  const unrelated=await request('/magi-component-fixture',{tool:'component_unrelated'});assert.equal(unrelated.isError,false);assert.equal(unrelated.value.unrelated,true);checks.push('unrelated-plugin-tool-unaffected')
  const evidencePrefs=await request('/magi/api/settings');evidencePrefs.settings.evidence.enabled=false;await request('/magi/api/settings',{revision:evidencePrefs.revision,settings:evidencePrefs.settings},'PUT')
  const critiquePrefs=await request('/magi/api/settings32');critiquePrefs.settings.deliberation.enabled=true;await request('/magi/api/settings32',{revision:critiquePrefs.revision,settings:critiquePrefs.settings},'PUT')
  const noEvidence=await request('/magi-component-fixture',{tool:'magi_vote',args:{voteId:'magi-no-evidence-critique',question:'审议整理公开笔记的方案',protocol:'full_critique'}});assert.equal(noEvidence.isError,false,JSON.stringify(noEvidence));assert.equal(noEvidence.value.coreStatus,'complete');assert.equal(noEvidence.value.deliberationComplete,true);checks.push('evidence-off-critique-complete')
  // Report history survives Synthesis toggles and never becomes the business ledger.
  const prefs=await request('/magi/api/settings');prefs.settings.deliberator.enabled=true;await request('/magi/api/settings',{revision:prefs.revision,settings:prefs.settings},'PUT')
  const generated=await request('/magi/api/syntheses',{action:'generate',voteId:'magi-component-initial'});await until(async()=>{const r=await request('/magi/api/syntheses?id='+generated.reportId);return r.status==='completed'},'synthesis report')
  await request('/magi-component-fixture',{component:'synthesis',enabled:false});await native('magi-synthesis-disabled')
  await request('/magi-component-fixture',{component:'synthesis',enabled:true});assert.equal((await request('/magi/api/syntheses?id='+generated.reportId)).status,'completed');checks.push('synthesis-history-preserved')
  // UI can be unmounted independently of data and Core native tools.
  await request('/magi-component-fixture',{component:'ui',enabled:false});assert.equal((await fetch(session.base+'/magi/api/config',{headers:{cookie:session.cookie}})).status,404)
  await native('magi-ui-disabled');await request('/magi-component-fixture',{component:'ui',enabled:true});assert.equal((await request('/magi/api/config')).config.llmMode,'stub');checks.push('ui-lifecycle-core-unaffected')
  // Five actual Host + Client unload/reload cycles. Inspect DOM and Window listeners.
  await command('Page.navigate',{url:session.loginUrl})
  async function openPanel(){await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=button]')].find(b=>(b.title+' '+b.getAttribute('aria-label')).includes('MAGI'))`),'sidebar after UI remount');await click(`[...document.querySelectorAll('button,[role=button]')].find(b=>(b.title+' '+b.getAttribute('aria-label')).includes('MAGI'))`);await until(()=>evaluate(`document.querySelectorAll('.magi-panel').length===1`),'unique panel');await sleep(300)}
  async function clientCounts(){const w=await command('Runtime.evaluate',{expression:'window'}),listeners=await command('DOMDebugger.getEventListeners',{objectId:w.result.objectId});return{panels:await evaluate(`document.querySelectorAll('.magi-panel').length`),entries:await evaluate(`[...document.querySelectorAll('button,[role=button]')].filter(b=>/MAGI/.test((b.title||'')+' '+(b.getAttribute('aria-label')||'')+' '+b.textContent)).length`),windowListeners:listeners.listeners.map(l=>l.type).sort()}}
  await openPanel();const baseline=await clientCounts(),clientLifecycle=[]
  for(let cycle=0;cycle<5;cycle++){
   await request('/magi-component-fixture',{component:'ui',enabled:false});await until(()=>evaluate(`document.querySelectorAll('.magi-panel').length===0`),'Client detached');await sleep(200);const off=await clientCounts()
   await request('/magi-component-fixture',{component:'ui',enabled:true});await openPanel();const on=await clientCounts();assert.deepEqual(on,baseline,'UI DOM/listener leak on cycle '+cycle);assert.equal(off.panels,0);clientLifecycle.push({cycle,off,on})
  }
  await writeFile(join(artifacts,'client-lifecycle.json'),JSON.stringify({baseline,cycles:clientLifecycle,browserErrors},null,2));checks.push('client-five-mount-unmount-cycles-dom-and-listeners')
  // Core only: every optional entry, including the Suite marker, is stopped.
  for(const component of ['synthesis','agent-bridge','code-review','ui'])await request('/magi-component-fixture',{component,enabled:false})
  state=await request('/magi-component-fixture');assert.deepEqual(state.components,[]);await native('magi-only-core');checks.push('only-core-native')
  await request('/magi-component-fixture',{component:'ui',enabled:true});state=await request('/magi-component-fixture');assert.deepEqual(state.components.map(c=>c.service),['ui'])
  const uiOnly=await request('/magi/api/vote',{voteId:'magi-core-ui-only',question:'Core 加 UI 的独立手动投票',protocol:'independent'});await until(async()=>{const r=await request('/magi/api/result?id='+uiOnly.id).catch(()=>null);return r?.coreStatus==='complete'},'Core plus UI only');checks.push('core-plus-ui-only-manual')
  await request('/magi-component-fixture',{component:'ui',enabled:false})
  for(const component of ['synthesis','agent-bridge','code-review','ui'])await request('/magi-component-fixture',{component,enabled:true})
  const beforeHistory=(await request('/magi/api/history?limit=100')).items.length;assert.ok(beforeHistory>=10)
  await writeFile(join(artifacts,'lifecycle.json'),JSON.stringify({lifecycle,state:await request('/magi-component-fixture'),beforeHistory},null,2))
  await shot('suite-components')
  // Version replacement uses an isolated Host restart. Core's installed inode/path/hash must remain unchanged.
  // Short temporary archive paths avoid pnpm's encoded file dependency segment exceeding filesystem limits.
  const variants=join(home,'test-packages')
  const packVariant=(component,version,subdir,extra=[])=>{const target=join(variants,subdir);execFileSync(process.execPath,[join(source,'tools/build-components.mjs'),'--component',component,'--version',version,'--output',target,...extra],{cwd:source,stdio:'pipe'});return join(target,'dsh-plugin-magi-'+(component==='bridge'?'agent-bridge':component)+'-'+version+'.tgz')}
  const updatedVersion=meta.version+'-component-test.1',badVersion=meta.version+'-component-test.2';const codeUpdate=packVariant('code-review',updatedVersion,'code-update'),synthesisUpdate=packVariant('synthesis',updatedVersion,'synthesis-update'),badCode=packVariant('code-review',badVersion,'incompatible',['--core-api','99'])
  const initialManifest=JSON.parse(await readFile(join(directory,'BUILD.json'),'utf8'))
  const originalArchive=group=>join(directory,initialManifest.packages.find(p=>p.group===group).file)
  const coreFile=join(profile,'node_modules/dsh-plugin-magi-core/package.json')
  const stamp=async()=>({path:await realpath(coreFile),ino:(await stat(coreFile)).ino,hash:createHash('sha256').update(await readFile(coreFile)).digest('hex')})
  const coreStamp=await stamp(),upgrades=[]
  async function replacePackage(group,archive,expectedVersion){
    await stop(host);hostLog=''
    const path=join(profile,'pnpm-workspace.yaml'),workspace=await readFile(path,'utf8'),line=workspace.match(/^overrides: (\{.*\})$/m)
    assert.ok(line,'isolated offline overrides');const overrides=JSON.parse(line[1]);overrides['dsh-plugin-magi-'+group]='file:'+archive
    await writeFile(path,workspace.replace(line[0],'overrides: '+JSON.stringify(overrides)),{mode:0o600})
    try{execFileSync('pnpm',['add','--ignore-scripts','--offline','--save-exact',archive],{cwd:profile,env,stdio:'pipe',timeout:120000})}catch(error){throw new Error('Isolated component install failed: '+(error.stdout?.toString()??'')+(error.stderr?.toString()??''))}
    assert.deepEqual(await stamp(),coreStamp,'Core was not reinstalled')
    session=await launch()
    state=await request('/magi-component-fixture');assert.equal(state.version,meta.version)
    const actual=state.components.find(c=>c.service===(group==='synthesis'?'synthesizer':'codeReview'))
    if(expectedVersion){assert.equal(actual?.version,expectedVersion,JSON.stringify(state));if(group==='code-review')assert.equal(state.codeTool,true)}
    else{assert.equal(actual,undefined);assert.equal(state.codeTool,false);assert.ok(hostLog.includes('不兼容'))}
    await native('magi-upgrade-'+group+'-'+upgrades.length)
    assert.equal((await request('/magi/api/syntheses?id='+generated.reportId)).status,'completed')
    upgrades.push({group,version:expectedVersion??'incompatible-rejected',coreUnchanged:true,coreStamp:await stamp(),historyCount:(await request('/magi/api/history?limit=100')).items.length})
  }
  await replacePackage('code-review',codeUpdate,updatedVersion);checks.push('independent-code-review-package-update')
  await replacePackage('synthesis',synthesisUpdate,updatedVersion)
  await replacePackage('synthesis',originalArchive('synthesis'),meta.version);checks.push('independent-synthesis-package-rollback')
  await replacePackage('code-review',badCode,null);checks.push('incompatible-component-rejected-core-available')
  await replacePackage('code-review',originalArchive('code-review'),meta.version)
  await writeFile(join(artifacts,'package-updates.json'),JSON.stringify({coreStamp,upgrades,externalModelCalls:0,requiresHostRestart:true,testVersionsOnly:true},null,2))
  await command('Page.navigate',{url:session.loginUrl});await until(()=>evaluate(`!![...document.querySelectorAll('button')].find(b=>(b.textContent+' '+b.title+' '+b.getAttribute('aria-label')).includes('MAGI'))`),'UI after component rollback')

  assert.deepEqual(browserErrors,[])
  state=await request('/magi-component-fixture')
  if(process.env.MAGI_TEST_33_ROLLBACK_ARCHIVE){
    const oldArchive=resolve(process.env.MAGI_TEST_33_ROLLBACK_ARCHIVE),oldMeta=JSON.parse(execFileSync('tar',['-xOzf',oldArchive,'package/package.json'],{encoding:'utf8'}))
    assert.equal(oldMeta.version,'3.3.0-beta.3.core.1');assert.equal(oldMeta.gitHead,'d9877d9378bef00ecfa86f82e0471ee957c4f564')
    const historyBefore=(await request('/magi/api/history?limit=100')).items.map(v=>v.key),auditPath=join(home,'data/v3/audit.json'),auditBefore=await readFile(auditPath).catch(()=>null)
    await stop(host);hostLog=''
    dsh('plugin','--profile','web','add',oldArchive,'--ignore-scripts','--offline','--save-exact')
    await writeFile(join(home,'legacy-fixture.mjs'),await readFile(new URL('./legacy-rollback-fixture34.mjs',import.meta.url)))
    const policyPath=join(home,'data/v3/policy.json'),policyDoc=JSON.parse(await readFile(policyPath,'utf8'));delete policyDoc.policy.automation;await writeFile(policyPath,JSON.stringify(policyDoc,null,2)+'\n',{mode:0o600})
    // Keep the newest audit/consumption records. Rollback must never resurrect spent authorizations.
    if(auditBefore)assert.deepEqual(await readFile(auditPath),auditBefore)
    const oldPatch=yaml.load(await readFile(join(profile,'cordis.patch.yml'),'utf8'))
    for(const id of ['core','ui','agent-bridge','synthesis','code-review','suite']){let e=oldPatch.find(e=>e.id==='magi-'+id);if(!e){e={id:'magi-'+id};oldPatch.push(e)}e.disabled=true}
    let entry=oldPatch.find(e=>e.id==='magi');if(!entry){entry={id:'magi'};oldPatch.push(entry)}entry.disabled=false;entry.config={llmMode:'stub',stubDelayMs:0,dataDir:join(home,'data'),ledgerDir:join(home,'ledger'),historyLimit:50}
    oldPatch.push({insert:[{id:'magi-legacy-rollback-fixture',name:join(home,'legacy-fixture.mjs')}]})
    await writeFile(join(profile,'cordis.patch.yml'),JSON.stringify(oldPatch),{mode:0o600})
    session=await launch()
    const restored=await request('/magi/api/history?limit=100');assert.deepEqual(restored.items.map(v=>v.key),historyBefore)
    const result=await request('/magi-legacy-rollback',{});assert.equal(result.isError,false,JSON.stringify(result));assert.equal(result.value.coreStatus,'complete')
    assert.equal((await request('/magi/api/settings')).diagnostics.version,oldMeta.version)
    await writeFile(join(artifacts,'legacy-rollback.json'),JSON.stringify({version:oldMeta.version,sourceCommit:oldMeta.gitHead,historyPreserved:historyBefore.length,latestAuditPreserved:true,removedOnlyNewPolicyField:true,nativeVote:result.value.coreStatus,realHost:expectedDsh,externalModelCalls:0},null,2))
    checks.push('whole-suite-stable33-rollback-history-and-native-vote')
  }
  await writeFile(join(artifacts,'result.json'),JSON.stringify({version:meta.version,realHost:expectedDsh,realBrowser:true,modelMode:'Core stub (synthetic); no real Provider calls',checks,modelCalls:0,externalModelCalls:0,browserErrors,components:state.components},null,2))
  console.log(JSON.stringify({ok:true,checks:checks.length,artifacts,externalModelCalls:0}))
  }
} catch(error){console.error(hostLog.replace(/([?&]token=)[^\s]+/g,'$1[redacted]').slice(-6000));throw error}
finally{ws?.close();await stop(browser);await stop(host);await rm(home,{recursive:true,force:true})}
