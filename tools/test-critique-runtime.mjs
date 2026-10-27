/** MAGI 3.3: boot a disposable real DSH Web profile from the packed archive. Stub only. */
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, symlink, realpath, rm, readdir, access, copyFile } from 'node:fs/promises'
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
const artifacts = resolve(process.env.MAGI_ARTIFACT_DIR || join(source, 'release-artifacts', 'critique-deploy/browser-isolated'))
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
  // Catalog-only offline provider: no credentials, model HTTP, or live calls.
  await copyFile(new URL('./critique-runtime-fixture.mjs', import.meta.url), join(home, 'catalog-fixture.mjs'));
  await writeFile(join(profile, 'cordis.patch.yml'), JSON.stringify([
    { insert: [{ id: 'magi-ui-catalog', name: join(home, 'catalog-fixture.mjs') }] },
    { id: 'locale', config: { preference: 'zh' } },
    { id: 'magi', config: { llmMode: 'live', provider:'magi-critique-fixture', model:'melchior', unitRoutes:Object.fromEntries(['melchior','balthasar','casper'].map(key=>[key,{mode:'fixed',provider:'magi-critique-fixture',model:key}])), stubDelayMs: 0, dataDir: join(home, 'data'), ledgerDir: join(home, 'ledger'), historyLimit: 50 } },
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
  const openMagus = async () => {
    await click(`[...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.title+' '+b.getAttribute('aria-label')).includes('MAGI'))`)
    await until(() => evaluate(`document.querySelector('.magi-panel')?.getAttribute('data-magi-client-version')===${JSON.stringify(meta.version)}`), 'MAGI client version')
    await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>['继续','Continue'].includes(b.textContent.trim()));if(b)b.click();return true})()`)
    await wait(200)
    await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/稍后配置|Configure later|Skip for now|Not now/.test(b.textContent.trim()));if(b)b.click();return true})()`)
    await wait(200)
    for (let index = 0; index < 18; index += 1) {
      const clicked = await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>['继续','Continue','稍后配置','Configure later','Skip for now','Not now'].includes(b.textContent.trim()));if(!b)return false;b.click();return true})()`)
      await wait(clicked ? 350 : 180)
    }
  }


  const network=[];
  ws.addEventListener('message',({data})=>{const m=JSON.parse(data);if(m.method==='Network.responseReceived'&&new URL(m.params.response.url).pathname==='/magi/api/vote')network.push({status:m.params.response.status});});
  await command('Runtime.enable');await command('Page.enable');await command('Network.enable');
  const pref32=await request('/magi/api/settings32');pref32.settings.deliberation.enabled=true;pref32.settings.deliberation.maxTokens=2000000;
  await request('/magi/api/settings32',{revision:pref32.revision,settings:pref32.settings},'PUT');
  await until(async()=>(await fetch(session.base+'/magi-test/stats',{headers:{cookie:session.cookie}})).ok,'fixture ready');
  await command('Page.navigate',{url:session.loginUrl});
  await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.title+' '+b.getAttribute('aria-label')).includes('MAGI'))`),'sidebar');
  await openMagus();
  const setInput=async(selector,value)=>{await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw new Error('missing input');const p=e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);await wait(100);};
  const protocol=async value=>{await evaluate(`(()=>{const e=[...document.querySelectorAll('.magi-session-grid select')].find(e=>[...e.options].some(o=>o.value==='independent'));Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);await wait(100);};
  const broker=async enabled=>{const p=await request('/magi/api/settings');p.settings.evidence.enabled=enabled;await request('/magi/api/settings',{revision:p.revision,settings:p.settings},'PUT');};
  const stats=()=>request('/magi-test/stats');
  const checks={};
  const submitUi=async(question,mode)=>{
    await protocol(mode);await setInput('.magi-panel .magi-textarea',question);
    const count=network.length;await click(`document.querySelector('.magi-composer .magi-btn')`);await until(()=>network.length>count,'UI POST');
    assert.equal(network.at(-1).status,202);
    const id=await evaluate(`JSON.parse(sessionStorage.getItem('magi-pending-vote')).voteId`);
    const record=await until(async()=>{const r=await fetch(session.base+'/magi/api/result?id='+encodeURIComponent(id),{headers:{cookie:session.cookie}});if(!r.ok)return false;const value=await r.json();return value.persistence?.status==='recorded'?value:false;},'persisted UI vote');
    await until(()=>evaluate(`document.querySelector('.magi-composer .magi-btn')?.disabled===false`),'UI result');return record;
  };
  await broker(false);
  const independent=await submitUi('Synthetic independent seed','independent');assert.deepEqual(independent.tally,{approve:3,reject:0});checks.offIndependent=true;
  const selective=await submitUi('Synthetic selective argument','selective_critique');assert.equal(selective.deliberationComplete,true);assert.ok(selective.deliberationTrace.critiques.length>0);assert.ok(selective.deliberationTrace.revisions.length>0);checks.offSelective=true;
  assert.equal(selective.evidencePacket,undefined);assert.equal(selective.deliberationTrace.evidenceHash,null);assert.deepEqual(selective.deliberationTrace.verificationResults,[]);assert.equal(selective.deliberationTrace.evidenceCapabilities.externalFactsVerified,false);checks.noFabricatedEvidence=true;
  const full=await submitUi('Synthetic full argument','full_critique');assert.equal(full.deliberationComplete,true);assert.equal(full.deliberationTrace.usage.logicalCalls,9);checks.offFull=true;
  await broker(true);
  const withEvidence=await submitUi('Synthetic selective evidence','selective_critique');assert.equal(withEvidence.deliberationComplete,true,JSON.stringify({stop:withEvidence.deliberationTrace.stopReason,usage:withEvidence.deliberationTrace.usage,critiques:withEvidence.deliberationTrace.critiques.map(x=>({status:x.status,error:x.error})),revisions:withEvidence.deliberationTrace.revisions.map(x=>({status:x.status,error:x.error}))}));assert.ok(withEvidence.evidencePacket.sha256);assert.equal(withEvidence.deliberationTrace.evidenceHash,withEvidence.evidencePacket.sha256);checks.onSelective=true;
  const seed=await submitUi('Synthetic previous approve','independent');assert.equal(seed.tally.approve,3);
  await setInput('.magi-session-grid input','ev-00000000-0000-0000-0000-000000000000');
  await setInput('.magi-panel .magi-textarea','Synthetic invalid packet');
  let count=network.length;const beforeInvalid=(await stats()).calls.length;
  await click(`document.querySelector('.magi-composer .magi-btn')`);await until(()=>network.length>count,'invalid packet response');assert.equal(network.at(-1).status,404);
  await until(()=>evaluate(`document.querySelector('.magi-error')?.textContent.includes('证据包')`),'packet error visible');
  assert.equal((await stats()).calls.length,beforeInvalid);assert.equal(await evaluate(`!!document.querySelector('[data-verdict="APPROVE"]')`),false);checks.invalidPacket=true;checks.failedSubmitClearsOldApprove=true;await shot('invalid-packet-no-old-result');
  await setInput('.magi-session-grid input','');await broker(false);
  const callsBeforeDisabled=(await stats()).calls.length;
  const disabledExplicit=await fetch(session.base+'/magi/api/vote',{method:'POST',headers:{cookie:session.cookie,origin:session.base,'content-type':'application/json'},body:JSON.stringify({question:'Synthetic disabled explicit',voteId:'magi-disabled-explicit',evidencePacketId:'ev-00000000-0000-0000-0000-000000000000'})});
  assert.equal(disabledExplicit.status,409);assert.equal((await stats()).calls.length,callsBeforeDisabled);checks.disabledExplicitRejected=true;
  const failed=await submitUi('Synthetic model-failure','selective_critique');assert.equal(failed.verdict,'INCOMPLETE');assert.equal(failed.tally.failed,1);assert.equal(failed.tally.reject,0);assert.equal(failed.opinions[2].stance,null);assert.equal(failed.authorizationEligible,false);checks.failureNotReject=true;
  const incomplete=await submitUi('Synthetic revision-failure','full_critique');assert.equal(incomplete.deliberationComplete,false);assert.equal(incomplete.authorizationEligible,false);assert.equal(incomplete.verdict,'INCOMPLETE');checks.incompleteFailClosed=true;
  // Browser fetch goes through the same DSH auth, HTTP route, frozen limits and ledger.
  const budget=await evaluate(`(async()=>{const r=await fetch('/magi/api/vote',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({question:'Synthetic budget exhaustion',voteId:'magi-browser-budget',protocol:'full_critique',deliberationBudget:{maxCalls:3}})});return{status:r.status,data:await r.json()};})()`);assert.equal(budget.status,202);
  const budgetResult=await until(async()=>{const r=await fetch(session.base+'/magi/api/result?id=magi-browser-budget',{headers:{cookie:session.cookie}});return r.ok?await r.json():false;},'budget record');assert.equal(budgetResult.verdict,'INCOMPLETE');assert.equal(budgetResult.authorizationEligible,false);assert.equal(budgetResult.deliberationComplete,false);assert.equal(budgetResult.deliberationTrace.triggerDecision.budgetDecision,'exhausted');checks.budgetFailClosed=true;
  const retry=await submitUi('Synthetic idempotent argument','selective_critique');const beforeRetry=(await stats()).calls.length;
  const retryAgain=await submitUi('Synthetic idempotent argument','selective_critique');assert.equal(retry.key,retryAgain.key);assert.equal((await stats()).calls.length,beforeRetry);checks.idempotentRetry=true;
  const cancelled=await evaluate(`(async()=>{const r=await fetch('/magi/api/vote',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({question:'Synthetic cancellation',voteId:'magi-browser-cancel',protocol:'full_critique'})});return{status:r.status,data:await r.json()};})()`);assert.equal(cancelled.status,202);
  const trace=await until(async()=>{const traces=(await request('/magi/api/deliberations')).items;return traces.find(t=>t.voteId==='magi-browser-cancel'&&t.status==='running');},'cancellable trace');
  await request('/magi/api/deliberations',{action:'cancel',id:trace.deliberationId});
  const cancellation=await until(async()=>{const r=await fetch(session.base+'/magi/api/result?id=magi-browser-cancel',{headers:{cookie:session.cookie}});return r.ok?await r.json():false;},'cancel record');assert.equal(cancellation.authorizationEligible,false);checks.cancellation=true;
  const proposal={title:'GAQM guide plan',goal:'Compile whitelisted problems into a styled review-guide PDF.',candidate:'ctexbook fandol, clone ddlx style, three chapters, four-part per-problem structure, XeLaTeX output.'};
  const nativeProposal=async(scenario,p)=>evaluate(`(async()=>{const r=await fetch('/magi-test/proposal',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(${JSON.stringify({scenario,proposal:p})})});return r.json()})()`);
  const nativeResult=await nativeProposal('success',proposal);assert.equal(nativeResult.isError,false);assert.equal(nativeResult.value.executionAuthorized,false);checks.nativeProposalJson=true;
  const beforeCached=(await stats()).calls.length;
  const nativeCached=await nativeProposal('success',proposal);assert.equal(nativeCached.isError,false);assert.equal(nativeCached.value.cached,true);assert.equal((await stats()).calls.length,beforeCached);checks.nativeProposalCachedJson=true;
  const nativeFailure=await nativeProposal('failure',{...proposal,goal:'Synthetic model-failure'});assert.equal(nativeFailure.isError,false);assert.equal(nativeFailure.value.nextAction,'INCOMPLETE');assert.equal(nativeFailure.value.executionAuthorized,false);checks.nativeProposalFailureJson=true;
  assert.ok((await stats()).calls.some(c=>c.candidateIncluded));checks.nativeProposalContext=true;
  await shot('argument-critique');
  await writeFile(join(artifacts,'result.json'),JSON.stringify({version:meta.version,hostVersion:meta.devDependencies['@deepseek-ai/dsh'],checks,browserErrors,networkStatuses:network.map(n=>n.status),records:(await request('/magi/api/history?limit=100')).items.length,externalModelCalls:0},null,2)+'\n');
  assert.deepEqual(browserErrors,[]);console.log(JSON.stringify({ok:true,checks,artifacts,externalModelCalls:0}));
} catch(error){console.error(hostLog.replace(/([?&]token=)[^\s]+/g,'$1[redacted]').slice(-5000));throw error}
finally{ws?.close();await stop(browser);await stop(host);await rm(home,{recursive:true,force:true})}
