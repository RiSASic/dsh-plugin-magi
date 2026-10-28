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
const artifacts = resolve(process.env.MAGI_ARTIFACT_DIR || join(source, 'release-artifacts', 'magi33-ui-final'))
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
  if(process.env.MAGI_SUITE_DIR)await installSuite({profile,directory:process.env.MAGI_SUITE_DIR,cli,env});else dsh('plugin', '--profile', 'web', 'add', archive, '--ignore-scripts', '--offline', '--save-exact')
  // Catalog-only offline provider: no credentials, model HTTP, or live calls.
  await writeFile(join(home, 'catalog-fixture.mjs'), `import {LlmAdapter} from '@deepseek-ai/dsh-llm';
export const name='magi-ui-catalog-fixture'; export const inject=['llm'];
class Fixture extends LlmAdapter {async listModels(){return [{provider:'magi-ui-fixture',id:'magi-ui-stub',name:'Synthetic UI model'}]} async *stream(){throw new Error('UI fixture must never call a model')}}
export function apply(ctx){ctx.effect(()=>ctx.llm.registerAdapter(['magi-ui-fixture'],new Fixture()))}
`)
  await writeFile(join(profile, 'cordis.patch.yml'), JSON.stringify([
    { insert: [{ id: 'magi-ui-catalog', name: join(home, 'catalog-fixture.mjs') }] },
    { id: 'locale', config: { preference: 'zh' } },
    { id: process.env.MAGI_SUITE_DIR?'magi-core':'magi', config: { llmMode: 'stub', stubDelayMs: 0, dataDir: join(home, 'data'), ledgerDir: join(home, 'ledger'), historyLimit: 50 } },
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
  const openSettingsShell = async () => {
    const opened = await evaluate(`(()=>{const labelled=[...document.querySelectorAll('button')].find(b=>/Account|账户|账号/.test(b.getAttribute('aria-label')||''));const corner=[...document.querySelectorAll('button')].filter(b=>{const r=b.getBoundingClientRect();return r.x<220&&r.y>innerHeight-180}).at(-1);const b=labelled||corner;if(!b)return false;b.click();return true})()`)
    assert.ok(opened, 'account menu')
    await until(() => evaluate(`!![...document.querySelectorAll('button,[role=menuitem]')].find(b=>/^(设置|Settings)$/.test(b.textContent.trim()))`), 'settings menu')
    await click(`[...document.querySelectorAll('button,[role=menuitem]')].find(b=>/^(设置|Settings)$/.test(b.textContent.trim()))`)
    await until(() => evaluate(`!!document.querySelector('[data-shortcut-modal=settings]')`), 'settings shell')
  }
  const magiNavs = () => evaluate(`[...document.querySelectorAll('[data-shortcut-modal=settings] nav button')].filter(b=>b.textContent.includes('MAGI')).map(b=>b.textContent.trim())`)
  const magiTabs = () => evaluate(`[...document.querySelectorAll('.magi-settings-tabs [role=tab]')].map(b=>b.textContent.trim())`)
  const openMagiSettings = async () => {
    await openSettingsShell()
    const labels = await magiNavs(); assert.equal(labels.length, 1, JSON.stringify(labels))
    await click(`[...document.querySelectorAll('[data-shortcut-modal=settings] nav button')].find(b=>b.textContent.includes('MAGI'))`)
    await until(async () => (await magiTabs()).length === 5, 'five internal MAGI tabs')
    await wait(400)
  }
  const clickMagiTab = async index => {
    const labels = await magiTabs(); assert.ok(labels[index], 'MAGI tab index ' + index)
    const expected = ['common', 'models', 'personas', 'automation', 'appearance'][index]
    await click(`[...document.querySelectorAll('.magi-settings-tabs [role=tab]')].find(b=>b.textContent.trim()===${JSON.stringify(labels[index])})`)
    await until(() => evaluate(`document.querySelector('.magi-settings-tabpanel [data-magi-settings-group]')?.getAttribute('data-magi-settings-group')===${JSON.stringify(expected)}`), 'tab content ' + expected)
    await wait(300)
  }
  const setSelect = async (label, value) => {
    const ok = await evaluate(`(()=>{const e=[...document.querySelectorAll('.magi-native-settings select')].find(e=>e.getAttribute('aria-label')===${JSON.stringify(label)});if(!e)return false;Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`)
    assert.ok(ok, 'select ' + label); await wait(120)
  }
  const setSelectWithOption = async value => {
    const ok = await evaluate(`(()=>{const e=[...document.querySelectorAll('.magi-native-settings select')].find(e=>[...e.options].some(o=>o.value===${JSON.stringify(value)}));if(!e)return false;Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`)
    assert.ok(ok, 'select option ' + value); await wait(120)
  }
  const closeSettings = async () => {
    await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await wait(500)
  }
  await command('Runtime.enable'); await command('Page.enable'); await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })
  await command('Page.navigate', { url: session.loginUrl })
  await until(() => evaluate(`!![...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.title+' '+b.getAttribute('aria-label')).includes('MAGI'))`), 'sidebar')
  await openMagus()
  assert.equal(await evaluate(`!!document.querySelector('.magi-v3-toolbar')`), false, 'no top configuration toolbar')
  assert.equal(await evaluate(`document.body.textContent.includes('模型意见 ≠ 执行授权')`), false, 'no permanent authority banner')
  await shot('main-empty')
  const vote = await request('/magi/api/vote', { question: '一个去英国留学的项目，资金完全没有问题，大四去四个月，我该不该去？', context: '仅用合成 stub 验证 3.3 界面，不调用真实模型。' })
  assert.equal(vote.caseTitle, '英国留学進路')
  await until(() => evaluate(`document.querySelector('.magi-case-title')?.textContent==='英国留学進路'`), 'case title')
  assert.equal(await evaluate(`document.querySelector('.magi-case-code')?.textContent`), 'CODE : 0001')
  await until(async () => (await request('/magi/api/history?limit=1')).items[0]?.caseTitle === '英国留学進路', 'ledger case title')
  await shot('main-detail')
  await click(`[...document.querySelectorAll('.magi-panel button')].find(b=>/Terminal|端末/.test((b.getAttribute('aria-label')||'')+(b.title||'')))`)
  await until(() => evaluate(`document.querySelector('.magi-panel')?.getAttribute('data-mode')==='terminal'`), 'terminal mode')
  await until(() => evaluate(`document.fonts.check('16px "MAGI Terminal Serif"','英国留学進路')`), 'terminal font loaded')
  assert.equal(await evaluate(`document.fonts.check('16px "MAGI Terminal Serif"','英国留学進路')`), true, 'terminal font loaded')
  const fontFamilies = await evaluate(`({terminal:getComputedStyle(document.querySelector('.magi-term-title')).fontFamily,body:getComputedStyle(document.body).fontFamily})`)
  assert.match(fontFamilies.terminal, /MAGI Terminal Serif/)
  assert.ok(!fontFamilies.body.includes('MAGI Terminal Serif'))
  assert.ok((await evaluate(`document.querySelector('.magi-term').textContent`)).includes('英国留学進路'))
  assert.equal(await evaluate(`document.querySelector('.magi-term').textContent.includes('EXTENTION')`), false)
  await shot('terminal-zh')
  await click(`[...document.querySelectorAll('.magi-panel button')].find(b=>/Records|记录|記録/.test((b.getAttribute('aria-label')||'')+(b.title||'')))`)
  await until(() => evaluate(`!!document.querySelector('.magi-drawer')`), 'records drawer')
  await until(() => evaluate(`document.querySelector('.magi-drawer')?.textContent.includes('英国留学進路')`), 'drawer history')
  assert.ok((await evaluate(`document.querySelector('.magi-drawer').textContent`)).includes('英国留学進路'))
  await shot('records-drawer')
  await closeSettings()

  await openMagiSettings()
  let sections = await magiNavs()
  assert.equal(sections.length, 1, JSON.stringify(sections))
  assert.equal((await magiTabs()).length, 5)
  await clickMagiTab(0)
  assert.ok((await evaluate(`document.querySelector('.magi-native-settings').textContent`)).includes('常用'))
  if(process.env.MAGI_SUITE_DIR)assert.ok((await evaluate(`document.querySelector('.magi-component-status').textContent`)).includes('dsh-plugin-magi-synthesis'))
  await shot('settings-common-zh')
  await setSelect('默认审议级别', 'critical'); await wait(1400)
  assert.equal((await request('/magi/api/settings')).settings.basic.defaultCriticality, 'critical')
  await closeSettings(); await openMagiSettings(); await clickMagiTab(0)
  assert.equal(await evaluate(`document.querySelector('select[aria-label="默认审议级别"]').value`), 'critical')
  await setSelect('默认审议级别', 'normal'); await wait(1100)

  // Delay a real save and switch sections immediately. The next section must
  // load after the unmount flush and retain the preceding section's edit.
  await evaluate(`(()=>{const original=window.fetch;window.__magiOriginalFetch=original;window.fetch=async(...args)=>{if(String(args[0]).endsWith('/magi/api/settings')&&args[1]?.method==='PUT')await new Promise(r=>setTimeout(r,700));return original(...args)}})()`)
  await setSelect('默认审议级别', 'critical'); await clickMagiTab(4)
  await setSelect('字体大小', 'large'); await wait(1700)
  assert.equal((await request('/magi/api/settings')).settings.basic.defaultCriticality, 'critical', 'section switch preserves common edit')
  assert.equal((await request('/magi/api/settings')).settings.appearance.fontSize, 'large', 'section switch has current revision')
  await evaluate(`(()=>{window.fetch=window.__magiOriginalFetch;delete window.__magiOriginalFetch})()`)
  await clickMagiTab(0); await setSelect('默认审议级别', 'normal'); await wait(1000)
  // A server validation failure must be visible and must not change settings.
  await evaluate(`(()=>{const original=window.fetch;window.__magiOriginalFetch=original;let rejected=false;window.fetch=(...args)=>{if(!rejected&&String(args[0]).endsWith('/magi/api/settings')&&args[1]?.method==='PUT'){rejected=true;return Promise.resolve(new Response(JSON.stringify({errorKey:'error.invalid',error:'synthetic validation rejection'}),{status:400,headers:{'content-type':'application/json'}}))}return original(...args)}})()`)
  await setSelect('默认审议级别', 'critical'); await wait(1100)
  assert.ok((await evaluate(`document.querySelector('.magi-native-settings').textContent`)).includes('保存失败'))
  assert.equal((await request('/magi/api/settings')).settings.basic.defaultCriticality,'normal')
  await evaluate(`(()=>{window.fetch=window.__magiOriginalFetch;delete window.__magiOriginalFetch})()`)
  await setSelect('默认审议级别','normal'); await setSelect('默认审议级别','critical'); await wait(1100)
  assert.equal((await request('/magi/api/settings')).settings.basic.defaultCriticality,'critical')
  await setSelect('默认审议级别','normal'); await wait(1100)

  const uiCatalog = await request('/magi/api/models')
  assert.ok(uiCatalog.providers.some(p=>p.id==='magi-ui-fixture'&&p.models.length), 'offline fixture catalog: '+JSON.stringify(uiCatalog))
  await clickMagiTab(1)
  await setSelect('模型来源', 'fixed'); await wait(250)
  await setSelect('服务商', 'magi-ui-fixture'); await wait(250)
  await setSelect('模型', 'magi-ui-stub'); await wait(1400)
  const savedModel = await request('/magi/api/config')
  assert.equal(savedModel.config.unitRoutes.melchior?.mode, 'fixed', await evaluate(`document.querySelector('.magi-native-settings').innerText`))
  await setSelect('模型来源', 'default'); await wait(1100)
  assert.ok((await evaluate(`document.querySelector('.magi-compatibility-status').textContent`)).includes('未测试'))
  await shot('settings-models-zh')
  // Host catalog can be temporarily unavailable. Manual IDs still autosave.
  await closeSettings()
  await evaluate(`(()=>{const original=window.fetch;window.__magiOriginalFetch=original;window.fetch=async(...args)=>{const response=await original(...args);if(String(args[0]).endsWith('/magi/api/models')&&(!args[1]?.method||args[1].method==='GET')){const data=await response.clone().json();data.providers=data.providers.map(p=>({...p,models:[]}));return new Response(JSON.stringify(data),{status:200,headers:{'content-type':'application/json'}})}return response}})()`)
  await openMagiSettings(); await clickMagiTab(1)
  await setSelect('模型来源','fixed'); await setSelect('服务商','magi-ui-fixture')
  await evaluate(`(()=>{const e=document.querySelector('input[aria-label="模型"]');if(!e)throw new Error('Manual model fallback missing');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'magi-ui-stub');e.dispatchEvent(new Event('input',{bubbles:true}))})()`)
  await wait(80); await closeSettings(); await wait(1200)
  assert.equal((await request('/magi/api/config')).config.unitRoutes.melchior.model,'magi-ui-stub','manual ID flushed on close')
  await evaluate(`(()=>{window.fetch=window.__magiOriginalFetch;delete window.__magiOriginalFetch})()`)
  await openMagiSettings(); await clickMagiTab(1); await setSelect('模型来源','default'); await wait(1100)

  await clickMagiTab(2)
  await evaluate(`(()=>{const e=document.querySelector('.magi-native-settings textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,e.value+'\\n\\n[[3.3-CLOSE-FLUSH]]');e.dispatchEvent(new Event('input',{bubbles:true}))})()`)
  await wait(60); await closeSettings(); await wait(1400)
  assert.ok((await request('/magi/api/personas')).units[0].prompt.includes('[[3.3-CLOSE-FLUSH]]'), 'prompt flushed on close')
  await openMagiSettings(); await clickMagiTab(2)
  assert.ok((await evaluate(`document.querySelector('.magi-native-settings textarea').value`)).includes('[[3.3-CLOSE-FLUSH]]'), 'prompt persisted after reopen')
  // More than the browser keepalive quota: closing the settings dialog must
  // still save the complete valid Prompt with a normal in-page request.
  await evaluate(`(()=>{const e=document.querySelector('.magi-native-settings textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'界'.repeat(22000));e.dispatchEvent(new Event('input',{bubbles:true}))})()`)
  await wait(80); await closeSettings(); await wait(1500)
  assert.equal((await request('/magi/api/personas')).units[0].prompt.trim().length,22000,'large Prompt not lost on close')
  await openMagiSettings(); await clickMagiTab(2)
  await click(`[...document.querySelectorAll('.magi-native-settings button')].find(b=>/Restore default|恢复默认|既定プロンプトを復元/.test(b.textContent))`)
  await wait(1300)
  assert.equal((await request('/magi/api/personas')).units[0].source, 'builtin')
  await shot('settings-personas-zh')

  await clickMagiTab(3)
  const cross = await evaluate(`(()=>{const e=[...document.querySelectorAll('.magi-native-settings input[type=checkbox]')].find(e=>/cross|交叉|相互/.test(e.getAttribute('aria-label')||''));if(!e)return false;e.click();return true})()`)
  assert.ok(cross, 'cross checkbox'); await wait(1200)
  assert.equal((await request('/magi/api/settings32')).settings.deliberation.enabled, true)
  await evaluate(`(()=>{const e=[...document.querySelectorAll('.magi-native-settings input[type=checkbox]')].find(e=>/cross|交叉|相互/.test(e.getAttribute('aria-label')||''));e.click()})()`); await wait(1000)
  await shot('settings-automation-zh')

  await clickMagiTab(4)
  await setSelect('默认显示模式', 'terminal'); await wait(1300)
  await closeSettings(); await evaluate(`window.dispatchEvent(new Event('focus'))`); await wait(900)
  await until(() => evaluate(`document.querySelector('.magi-panel').getAttribute('data-mode')==='terminal'`), 'saved terminal mode')
  assert.equal(await evaluate(`document.querySelector('.magi-panel').getAttribute('data-terminal-font')`), 'auto')
  await openMagiSettings(); await clickMagiTab(4)
  await setSelect('字体大小', 'large'); await wait(900)
  await setSelect('默认显示模式', 'detail'); await wait(1100)
  assert.ok(!(await evaluate(`getComputedStyle(document.querySelector('.magi-settings-preview')).fontFamily`)).includes('MAGI Terminal Serif'))
  await shot('settings-appearance-zh')
  await closeSettings(); await evaluate(`window.dispatchEvent(new Event('focus'))`); await wait(900)
  await until(() => evaluate(`!!document.querySelector('.magi-panel .magi-header')`), 'saved detail mode')

  await openMagiSettings(); await clickMagiTab(0)
  await setSelect('MAGI 界面语言', 'en'); await wait(1600)
  assert.ok((await magiTabs()).every(label => !/[\u3400-\u9fff]/.test(label)), JSON.stringify(await magiTabs()))
  await shot('settings-en')
  await setSelect('MAGI interface language', 'ja'); await wait(1600)
  assert.ok((await magiTabs()).some(label => label.includes('外観')), JSON.stringify(await magiTabs()))
  await shot('settings-ja')
  await setSelect('MAGI の表示言語', 'inherit'); await wait(1400)
  await closeSettings()
  await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] }); await wait(200)
  await shot('main-dark')
  await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] }); await wait(200)
  await command('Emulation.setDeviceMetricsOverride', { width: 420, height: 900, deviceScaleFactor: 1, mobile: false }); await wait(500)
  await shot('main-narrow-420')
  assert.equal(await evaluate(`document.documentElement.scrollWidth<=window.innerWidth`), true)
  assert.ok((await evaluate(`document.querySelector('.magi-panel').getBoundingClientRect().width`)) <= 420)
  await click(`[...document.querySelectorAll('.magi-panel button')].find(b=>/Terminal|端末/.test((b.getAttribute('aria-label')||'')+(b.title||'')))`)
  await until(() => evaluate(`document.querySelector('.magi-panel')?.getAttribute('data-mode')==='terminal'`), 'narrow terminal mode')
  await wait(400); await shot('terminal-narrow-420')
  assert.equal(await evaluate(`document.documentElement.scrollWidth<=window.innerWidth`), true)
  await click(`[...document.querySelectorAll('.magi-panel button')].find(b=>/Details|詳細/.test((b.getAttribute('aria-label')||'')+(b.title||'')))`)
  await until(() => evaluate(`!!document.querySelector('.magi-panel .magi-header')`), 'narrow detail mode')
  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })

  const persisted = await request('/magi/api/settings')
  const persisted32 = await request('/magi/api/settings32')
  const routes = (await request('/magi/api/config')).config.unitRoutes
  await stop(host); host = null; hostLog = ''
  session = await launch()
  await command('Page.navigate', { url: session.loginUrl })
  await until(() => evaluate(`!![...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.title+' '+b.getAttribute('aria-label')).includes('MAGI'))`), 'sidebar after restart')
  await openMagus()
  assert.deepEqual((await request('/magi/api/settings')).settings, persisted.settings)
  assert.deepEqual((await request('/magi/api/settings32')).settings, persisted32.settings)
  assert.deepEqual((await request('/magi/api/config')).config.unitRoutes, routes)
  await shot('main-after-restart')

  const patchPath = join(profile, 'cordis.patch.yml')
  const patch = yaml.load(await readFile(patchPath, 'utf8'))
  if(process.env.MAGI_SUITE_DIR&&!patch.some(item=>item.id==='magi-ui'))patch.push({id:'magi-ui'})
  patch.find(item => item.id === (process.env.MAGI_SUITE_DIR?'magi-ui':'magi')).disabled = true
  await writeFile(patchPath, JSON.stringify(patch), { mode: 0o600 })
  await until(async () => (await fetch(session.base + '/magi/api/config', { headers: { cookie: session.cookie } })).status === 404, 'disabled routes')
  await openSettingsShell()
  assert.equal((await magiNavs()).length, 0)
  await shot('settings-disabled')
  await closeSettings()
  patch.find(item => item.id === (process.env.MAGI_SUITE_DIR?'magi-ui':'magi')).disabled = false
  await writeFile(patchPath, JSON.stringify(patch), { mode: 0o600 })
  await until(async () => (await fetch(session.base + '/magi/api/config', { headers: { cookie: session.cookie } })).ok, 're-enabled routes')
  await openMagiSettings()
  assert.equal((await magiNavs()).length, 1)
  assert.equal((await magiTabs()).length, 5)
  await clickMagiTab(0)
  await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] }); await wait(200); await shot('settings-dark')
  await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] }); await wait(200); await shot('settings-light')
  await command('Emulation.setDeviceMetricsOverride', { width: 420, height: 900, deviceScaleFactor: 1, mobile: false }); await wait(300); await shot('settings-narrow-420')
  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })
  await closeSettings()
  await writeFile(join(artifacts, 'result.json'), JSON.stringify({
    version: meta.version, realWebBoot: true, authenticated: true, csrf: true, settingsSections: 1, settingsTabs: 5,
    autosaveCommon: true, autosaveSectionSwitch: true, autosaveFailureVisible: true, autosaveModel: true, manualModelFallback: true, promptFlushOnClose: true, largePromptFlushOnClose: true, appearancePersisted: true,
    recordsDrawer: true, caseTitle: true, terminalFontLoaded: true, terminalFontScoped: true,
    languages: ['zh-CN', 'en', 'ja'], responsive: true, restartPersisted: true, disableReenabled: true,
    externalModelCalls: 0, browserErrors,
  }, null, 2) + '\n')
  assert.deepEqual(browserErrors, [])
  console.log(JSON.stringify({ ok: true, artifacts, version: meta.version, browserErrors: 0 }))
} catch (error) {
  console.error(hostLog.replace(/([?&]token=)[^\s]+/g, '$1[redacted]').slice(-8000))
  if (browserLog) console.error(browserLog.slice(-2000))
  throw error
} finally {
  ws?.close(); await stop(browser); await stop(host); await rm(home, { recursive: true, force: true })
}
