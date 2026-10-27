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
const artifacts = resolve(process.env.MAGI_ARTIFACT_DIR || join(source, 'release-artifacts', 'http500-fix/browser'))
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
  await writeFile(join(home, 'catalog-fixture.mjs'), `import {LlmAdapter} from '@deepseek-ai/dsh-llm';
const {EvidenceBroker}=await import(${JSON.stringify('file://'+join(profile,'node_modules/dsh-plugin-magi/lib/evidence-broker.js'))});
const originalAssert=EvidenceBroker.prototype.assertEnabled;EvidenceBroker.prototype.assertEnabled=function(){try{return originalAssert.call(this)}catch(e){console.warn('[synthetic-evidence-stack]\\n'+e.stack);throw e}};
export const name='magi-ui-catalog-fixture'; export const inject=['llm'];
class Fixture extends LlmAdapter {async listModels(){return [{provider:'magi-ui-fixture',id:'magi-ui-stub',name:'Synthetic UI model'}]} async *stream(){throw new Error('UI fixture must never call a model')}}
export function apply(ctx){ctx.effect(()=>ctx.llm.registerAdapter(['magi-ui-fixture'],new Fixture()))}
`)
  await writeFile(join(profile, 'cordis.patch.yml'), JSON.stringify([
    { insert: [{ id: 'magi-ui-catalog', name: join(home, 'catalog-fixture.mjs') }] },
    { id: 'locale', config: { preference: 'zh' } },
    { id: 'magi', config: { llmMode: 'stub', stubDelayMs: 0, dataDir: join(home, 'data'), ledgerDir: join(home, 'ledger'), historyLimit: 50 } },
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

  const network = [];
  ws.addEventListener('message', ({data}) => {
    const m=JSON.parse(data);
    if(m.method==='Network.responseReceived' && new URL(m.params.response.url).pathname==='/magi/api/vote')
      network.push({networkId:m.params.requestId,status:m.params.response.status,headers:m.params.response.headers});
  });
  await command('Runtime.enable');await command('Page.enable');await command('Network.enable');
  await command('Page.addScriptToEvaluateOnNewDocument',{source:`window.__magiVoteResponses=[];const originalFetch=window.fetch;window.fetch=async function(...args){const r=await originalFetch.apply(this,args);if(new URL(typeof args[0]==='string'?args[0]:args[0].url,location.href).pathname==='/magi/api/vote'){const body=await r.clone().text();window.__magiVoteResponses.push({status:r.status,body});}return r;};`});
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  // Seed a completed historical vote, then reproduce the exact incompatible switches.
  const old=await request('/magi/api/vote',{question:'是否整理书桌 2？',protocol:'independent'});
  await until(async()=> (await request('/magi/api/history?limit=1')).items[0]?.key===old.id,'seed ledger');
  const prefs=await request('/magi/api/settings32');prefs.settings.deliberation.enabled=true;
  await request('/magi/api/settings32',{revision:prefs.revision,settings:prefs.settings},'PUT');
  assert.equal((await request('/magi/api/settings')).settings.evidence.enabled,false);
  await command('Page.navigate',{url:session.loginUrl});
  await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.title+' '+b.getAttribute('aria-label')).includes('MAGI'))`),'sidebar');
  await openMagus();
  await until(()=>evaluate(`!!document.querySelector('.magi-panel .magi-textarea')`),'vote input');
  assert.equal((await request('/magi/api/history?limit=1')).items[0].tally.approve,3);
  await evaluate(`(()=>{const e=document.querySelector('.magi-session-grid input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'ev-00000000-0000-0000-0000-000000000000');e.dispatchEvent(new Event('change',{bubbles:true}));e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
  await wait(150);
  const before = await evaluate(`({approve:document.querySelector('[data-verdict="APPROVE"]')!==null})`);
  await evaluate(`(()=>{const e=document.querySelector('.magi-panel .magi-textarea');const p=e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(e,'是否整理书桌 2？');e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
  await wait(200);
  await evaluate(`(()=>{const b=document.querySelector('.magi-composer .magi-btn');if(!b||b.disabled)throw new Error('submit unavailable');b.click();return true})()`);
  await until(()=>network.length>0,'vote network response');
  await wait(350);
  await until(()=>evaluate('window.__magiVoteResponses?.length'),'browser response body');
  const response=network.at(-1), body=JSON.parse((await evaluate('window.__magiVoteResponses.at(-1)')).body);
  const expected=process.env.MAGI_EXPECT_STATUS?Number(process.env.MAGI_EXPECT_STATUS):409;
  assert.equal(response.status,expected,JSON.stringify(body));
  await until(()=>evaluate(`document.querySelector('.magi-error')?.textContent`),'visible error');
  const ui=await evaluate(`({error:document.querySelector('.magi-error')?.textContent,approve:document.querySelector('[data-verdict="APPROVE"]')!==null})`);
  if(expected===409){assert.match(ui.error,/EvidenceBroker/);assert.equal(ui.approve,false);assert.ok(body.requestId);assert.equal(body.code,'EVIDENCE_DISABLED');}
  await shot('configuration-conflict-'+expected);
  assert.equal((await request('/magi/api/history?limit=100')).items.length,1,'failed preflight must not append');
  const checks = {};
  if (expected === 409) {
    const setQuestion = value => evaluate(`(()=>{const e=document.querySelector('.magi-panel .magi-textarea');const p=e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
    const submit = async () => { await wait(150);await click(`document.querySelector('.magi-composer .magi-btn')`); };
    const ready = () => until(()=>evaluate(`document.querySelector('.magi-composer .magi-btn')?.disabled===false`),'composer ready');
    const historyCount = async n => until(async()=>(await request('/magi/api/history?limit=100')).items.length===n,'history '+n);
    const setProtocol = async value => {
      await evaluate(`(()=>{const e=[...document.querySelectorAll('.magi-session-grid select')].find(e=>[...e.options].some(o=>o.value==='independent'));Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
      await wait(150);
    };
    await evaluate(`(()=>{const e=document.querySelector('.magi-session-grid input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'');e.dispatchEvent(new Event('change',{bubbles:true}));e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);await wait(150);
    await setProtocol('independent');await submit();await historyCount(2);await ready();
    assert.equal(await evaluate(`!!document.querySelector('[data-verdict="APPROVE"]')`),true);
    assert.equal((await request('/magi/api/settings32')).settings.deliberation.enabled,true);
    assert.equal((await request('/magi/api/settings')).settings.evidence.enabled,false);
    checks.explicitIndependent = true;
    await shot('independent-success');
    // A recorded idempotent retry has no new SSE stream; UI must recover by GET.
    const responsesBefore = network.length;
    await submit();await until(()=>network.length>responsesBefore,'duplicate acknowledgement');await ready();
    assert.equal((await request('/magi/api/history?limit=100')).items.length,2);
    checks.idempotentUiRetry = true;

    let fault = 'request500', faultError;
    ws.addEventListener('message', ({data}) => {
      const message=JSON.parse(data);
      if(message.method!=='Fetch.requestPaused')return;
      void (async()=>{
        const paused=message.params;
        if(fault==='response500'){
          const id=JSON.parse(paused.request.postData).voteId;
          await until(async()=> (await fetch(session.base+'/magi/api/result?id='+encodeURIComponent(id),{headers:{cookie:session.cookie}})).ok,'accepted vote persisted before lost acknowledgement');
        }
        await command('Fetch.fulfillRequest',{requestId:paused.requestId,responseCode:500,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify({error:'Synthetic '+fault,code:'SYNTHETIC_FAILURE',requestId:'synthetic-browser-fault'})).toString('base64')});
      })().catch(error=>{faultError=error;});
    });
    await command('Fetch.enable',{patterns:[{urlPattern:'*/magi/api/vote',requestStage:'Request'}]});
    await setQuestion('Synthetic frontend failure');await submit();
    await until(()=>evaluate(`document.querySelector('.magi-error')?.textContent.includes('Synthetic request500')`),'HTTP500 error remains visible');
    assert.equal(await evaluate(`!!document.querySelector('[data-verdict="APPROVE"]')`),false);
    assert.equal((await request('/magi/api/history?limit=100')).items.length,2);
    await shot('frontend-http500');checks.frontendHttp500=true;
    await command('Fetch.disable');
    fault='response500';
    await command('Fetch.enable',{patterns:[{urlPattern:'*/magi/api/vote',requestStage:'Response'}]});
    await setQuestion('Synthetic acknowledgement recovery');await submit();
    await historyCount(3);
    await until(()=>evaluate(`document.querySelector('.magi-error')?.textContent.includes('已按 voteId 恢复')`),'read-only result recovery');
    await ready();await shot('acknowledgement-recovered');checks.lostResponseRecovered=true;
    await command('Fetch.disable');
    if(faultError)throw faultError;

    // Same stored critique rules, explicitly enabled broker, real HTTP/SSE with stubs.
    const evidenceSettings=await request('/magi/api/settings');
    evidenceSettings.settings.evidence.enabled=true;
    await request('/magi/api/settings',{revision:evidenceSettings.revision,settings:evidenceSettings.settings},'PUT');
    await setProtocol('');await setQuestion('合成质询测试');await submit();await historyCount(4);await ready();
    const critique=(await request('/magi/api/history?limit=1')).items[0];
    assert.equal(critique.protocol,'selective_critique');assert.equal(critique.deliberationComplete,true);
    checks.critiqueWithEnabledBroker=true;
    await shot('critique-success');
  }
  await writeFile(join(artifacts,'result.json'),JSON.stringify({hostVersion:meta.devDependencies['@deepseek-ai/dsh'],clientVersion:meta.version,network:{method:'POST',path:'/magi/api/vote',status:response.status,body},before,ui,checks,historyCount:(await request('/magi/api/history?limit=100')).items.length,externalModelCalls:0,browserErrors,syntheticServerStack:hostLog.split('[synthetic-evidence-stack]\n').at(-1).split('\n').filter(l=>/^Error: EvidenceBroker|^\s+at /.test(l)).join('\n')},null,2)+'\n');
  assert.deepEqual(browserErrors,[]);
  console.log(JSON.stringify({ok:true,status:response.status,body,before,ui,artifacts,externalModelCalls:0}));
} catch(error) {
  console.error(hostLog.replace(/([?&]token=)[^\s]+/g,'$1[redacted]').slice(-4000));throw error;
} finally {ws?.close();await stop(browser);await stop(host);await rm(home,{recursive:true,force:true})}
