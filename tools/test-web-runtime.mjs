/** Boot a real DSH Web host from the packed plugin. Only synthetic settings and adapters. */
import { mkdtemp, mkdir, writeFile, readFile, symlink, realpath, copyFile, rm, access } from 'node:fs/promises'
import { spawn, execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve, delimiter } from 'node:path'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { createRequire } from 'node:module'
const yaml = createRequire(import.meta.resolve('@deepseek-ai/dsh-app-boot'))('js-yaml')
import assert from 'node:assert/strict'
import { initProfile } from '@deepseek-ai/dsh-app-boot'
const source = fileURLToPath(new URL('..', import.meta.url)), meta = JSON.parse(await readFile(join(source, 'package.json')))
const archive = resolve(process.argv[2] || join(source, 'dist', `${meta.name}-${meta.version}.tgz`))
const home = await mkdtemp(join(tmpdir(), 'magi-web-compat-')), profile = join(home, 'profiles', 'web')
const cli = fileURLToPath(import.meta.resolve('@deepseek-ai/dsh/lib/bin.js'))
// Inherit no provider keys, credentials, approval settings, or original DSH_HOME.
const env = { PATH: process.env.PATH, HOME: home, DSH_HOME: home, LANG: 'C.UTF-8', npm_config_ignore_scripts: 'true', npm_config_offline: 'true', npm_config_verify_deps_before_run: 'false' }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const until = async (check, label, timeout = 60000) => {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) { const value = await check(); if (value) return value; await sleep(100) }
  throw new Error('Timed out: ' + label)
}
const dsh = (...args) => execFileSync(process.execPath, [cli, ...args], { cwd: home, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 })
let host, browser, ws, hostLog = '', browserLog = '', sequence = 0
const pending = new Map(), errors = []
const stop = async child => {
  if (!child || child.exitCode !== null) return
  const exited = once(child, 'exit'); child.kill('SIGTERM')
  await Promise.race([exited, sleep(5000)])
  if (child.exitCode === null) { child.kill('SIGKILL'); await exited }
}
try {
  await mkdir(join(home, 'profiles'), { recursive: true })
  const modules = await realpath(join(source, 'node_modules'))
  await symlink(modules, join(home, 'profiles', 'node_modules'), 'dir')
  await symlink(modules, join(home, 'node_modules'), 'dir')
  initProfile(profile, ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'])
  dsh('plugin', '--profile', 'web', 'add', archive, '--ignore-scripts', '--offline', '--save-exact')
  await copyFile(new URL('./web-runtime-fixture.mjs', import.meta.url), join(home, 'fixture.mjs'))
  const config = { llmMode: 'stub', stubDelayMs: 0, dataDir: join(home, 'settings'), ledgerDir: join(home, 'ledger') }
  await writeFile(join(profile, 'cordis.patch.yml'), JSON.stringify([{ id: 'locale', config: { preference: 'zh' } }, { id: 'magi', config }, { insert: [{ id: 'magi-compat-fixture', name: join(home, 'fixture.mjs'), config: { workspace: join(home, 'workspace') } }] }]), { mode: 0o600 })
  host = spawn(process.execPath, [cli, '--profile', 'web', '--host', '127.0.0.1', '--port', '0', '--no-open'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] })
  host.stdout.on('data', d => { hostLog += d }); host.stderr.on('data', d => { hostLog += d })
  let loginUrl = await until(() => {
    if (host.exitCode !== null) throw new Error('DSH exited before ready: ' + host.exitCode)
    return hostLog.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[^\s\u001b]+/)?.[0]
  }, 'real DSH Web startup')
  let base = new URL(loginUrl).origin
  let login = await fetch(loginUrl, { redirect: 'manual' }), cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')
  assert.ok(cookie)
  const request = async (path, body, method) => {
    const response = await fetch(base + path, { method: method || (body ? 'POST' : 'GET'), headers: { cookie, origin: base, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })
    const data = await response.json(); assert.ok(response.ok, JSON.stringify(data)); return data
  }
  assert.equal((await fetch(base + '/magi/api/config')).status, 401)
  const details = await request('/magi/api/config'); assert.equal(details.config.llmMode, 'stub')
  assert.equal(Object.keys((await request('/magi/api/v3?resource=profiles')).profiles).length, 5)
  const policy = (await request('/magi/api/v3?resource=policy')).policy
  assert.equal(policy.integrationEnabled, false); assert.equal(policy.autoExecutePreapproved, false)
  assert.equal((await fetch(base + '/magi/api/vote', { method: 'POST', headers: { cookie, origin: 'https://invalid.example', 'content-type': 'application/json' }, body: '{}' })).status, 403)
  const controller = new AbortController(), events = await fetch(base + '/magi/api/events', { headers: { cookie }, signal: controller.signal }), reader = events.body.getReader()
  try {
    const vote = await request('/magi/api/vote', { question: '用合成数据做兼容性检查是否合适？', criticality: 'critical' })
    const deadline = Date.now() + 15000; let frames = '', result
    while (!result && Date.now() < deadline) {
      const chunk = await Promise.race([reader.read(), sleep(15000).then(() => { throw new Error('SSE timeout') })])
      frames += new TextDecoder().decode(chunk.value)
      let cut
      while ((cut = frames.indexOf('\n\n')) >= 0) {
        const frame = frames.slice(0, cut); frames = frames.slice(cut + 2)
        const line = frame.split('\n').find(l => l.startsWith('data: ')); if (!line) continue
        const event = JSON.parse(line.slice(6)); if (event.id === vote.id && event.type === 'verdict') result = event.result
      }
    }
    assert.equal(result.opinions.length, 3)
  } finally { controller.abort(); await reader.cancel().catch(() => {}) }
  const chrome = process.env.MAGI_CHROME || 'google-chrome'
  browser = spawn(chrome, ['--headless', '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--remote-debugging-port=0', '--user-data-dir=' + join(home, 'browser'), 'about:blank'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] })
  browser.on('error', e => { browserLog += e.message }); browser.stderr.on('data', d => { browserLog += d })
  const port = await until(async () => (await readFile(join(home, 'browser', 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0], 'headless browser startup')
  const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()
  ws = new WebSocket(pages.find(p => p.type === 'page').webSocketDebuggerUrl); await once(ws, 'open')
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data)
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p?.reject(m.error) : p?.resolve(m.result) }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)
  }
  const command = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => {
    const r = await command('Runtime.evaluate', { expression: '(async()=>(' + expression + '))()', awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
    return r.result.value
  }
  const click = label => evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent===${JSON.stringify(label)});if(!b)throw new Error('Missing button: '+${JSON.stringify(label)});b.click()})()`)
  await command('Page.enable'); await command('Runtime.enable'); await command('Page.navigate', { url: loginUrl })
  await until(() => evaluate(`!![...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.title+' '+b.getAttribute('aria-label')).includes('MAGI'))`), 'actual DSH sidebar registration')
  await evaluate(`[...document.querySelectorAll('button,[role=button]')].find(b=>(b.textContent+' '+b.title+' '+b.getAttribute('aria-label')).includes('MAGI')).click()`)
  await until(() => evaluate(`!!document.querySelector('.magi-panel')`), 'actual MAGI client rendered by DSH')
  await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/^(继续|Continue)$/.test(b.textContent.trim()));if(b)b.click()})()`)
  const artifactDir = resolve(process.env.MAGI_ARTIFACT_DIR || join(source, 'release-artifacts', 'magi31-web'))
  await mkdir(artifactDir, { recursive: true })
  await command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  const screenshot = async name => { await evaluate(`(()=>{for(const b of document.querySelectorAll('button'))if(['关闭','Close'].includes(b.getAttribute('aria-label'))&&!b.closest('[data-shortcut-modal=settings]'))b.click()})()`); const r = await command('Page.captureScreenshot', { format: 'png' }); await writeFile(join(artifactDir, name + '.png'), Buffer.from(r.data, 'base64')) }
  await screenshot('main')
  assert.equal((await request('/magi/api/settings32')).settings.deliberation.enabled,false)
  const disabledForce=await request('/magi/api/vote',{question:'Synthetic force request while globally disabled',protocol:'full_critique'})
  const disabledResult=await until(async()=>{const r=await fetch(base+'/magi/api/result?id='+disabledForce.id,{headers:{cookie}});return r.ok&&await r.json()},'global off independent result')
  assert.equal(disabledResult.protocol,'independent');assert.equal(disabledResult.deliberationComplete,true);assert.equal(disabledResult.deliberationTrace.critiques.length,0)
  await until(()=>evaluate(`document.querySelector('.magi-cross-status')?.textContent.includes('关闭')`),'compact global off status')
  assert.equal(await evaluate(`!![...document.querySelectorAll('.magi-panel button')].find(b=>['单元配置','人格库','Agent 联动'].includes(b.textContent))`), false)
  await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>['Account menu','账号菜单','账户菜单'].includes(b.getAttribute('aria-label')));if(!b)throw new Error('Native account menu missing');b.click()})()`)
  await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=menuitem]')].find(b=>/设置|Settings/.test(b.textContent))`),'native settings launcher')
  await evaluate(`[...document.querySelectorAll('button,[role=menuitem]')].find(b=>/设置|Settings/.test(b.textContent)).click()`)

  await until(() => evaluate(`!!document.querySelector('[data-shortcut-modal=settings]')`), 'native DSH settings shell')
  assert.ok(await evaluate(`[...document.querySelectorAll('[data-shortcut-modal=settings] nav button')].length>=4`))
  await click('MAGI 设置')
  await until(() => evaluate(`!!document.querySelector('.magi-native-settings fieldset')`), 'native MAGI settings section')
  await screenshot('settings-basic')
  await click('模型与三贤人'); await until(() => evaluate(`document.querySelectorAll('.magi-setting-card').length===1`), 'wide single unit editor')
  const prompt = 'MAGI compatibility synthetic persona'
  await evaluate(`(()=>{const e=document.querySelector('.magi-setting-card textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,${JSON.stringify(prompt)});e.dispatchEvent(new Event('input',{bubbles:true}))})()`)
  await click('保存本单元')
  await until(async () => (await request('/magi/api/personas')).units[0].prompt === prompt, 'browser persona persistence')
  await until(()=>evaluate(`!document.querySelector('.magi-setting-card fieldset').disabled`),'first save finished')
  await click('恢复默认人格')
  await until(async () => (await request('/magi/api/personas')).units[0].prompt !== prompt, 'browser persona restore')
  await until(()=>evaluate(`!document.querySelector('.magi-setting-card fieldset').disabled`),'restore finished')
  await click('BALTHASAR'); await until(() => evaluate(`document.querySelector('.magi-setting-card').textContent.includes('BALTHASAR')`), 'second independent unit')
  await click('CASPER'); await until(() => evaluate(`document.querySelector('.magi-setting-card').textContent.includes('CASPER')`), 'third independent unit')
  for(const name of ['MELCHIOR','BALTHASAR','CASPER']) { await click(name); await until(()=>evaluate(`document.querySelector('.magi-setting-card h3').textContent.includes(${JSON.stringify(name)})`),'unit editor selected'); await until(()=>evaluate(`!document.querySelector('.magi-setting-card fieldset').disabled`),'unit editor writable'); await click('保存本单元'); await until(async()=>{const status=await evaluate(`document.querySelector('.magi-setting-card [role=status]').textContent`);if(status.includes('失败'))throw new Error(status);return status==='已保存 · 下次投票生效'},'independent unit save') }
  assert.equal(Object.keys((await request('/magi/api/config')).config.unitRoutes).length,3)
  await click('测试连接（调用模型）')
  await until(()=>evaluate(`document.querySelector('.magi-setting-card [role=status]').textContent.includes('未连接真实模型')`),'explicit offline connection test')
  await screenshot('settings-models')
  await until(()=>evaluate(`!!document.querySelector('.magi-deliberator-settings textarea')`),'Deliberator native settings')
  assert.equal((await request('/magi/api/settings')).settings.deliberator.enabled,false)
  await evaluate(`document.querySelector('.magi-deliberator-settings input[type=checkbox]').click()`)
  await evaluate(`(()=>{const e=document.querySelector('.magi-deliberator-settings select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,'on_demand');e.dispatchEvent(new Event('change',{bubbles:true}));const route=document.querySelectorAll('.magi-deliberator-settings select')[1];Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(route,'fixed');route.dispatchEvent(new Event('change',{bubbles:true}))})()`)
  await until(()=>evaluate(`!!document.querySelector('input[aria-label="Deliberator Provider"]')`),'independent synthesis route fields')
  const editInput=async(selector,value)=>evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor((e.tagName==='TEXTAREA'?HTMLTextAreaElement:HTMLInputElement).prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}))})()`)
  await editInput('input[aria-label="Deliberator Provider"]','fixture-synthesis')
  await editInput('input[aria-label="Deliberator Model"]','fixture-synthesis-model')
  await editInput('.magi-deliberator-settings textarea','Saved independent synthesizer prompt')
  await evaluate(`[...document.querySelectorAll('.magi-deliberator-settings button')].find(b=>b.textContent==='保存设置').click()`)
  await until(async()=>{const cfg=(await request('/magi/api/settings')).settings.deliberator;return cfg.enabled&&cfg.route.model==='fixture-synthesis-model'&&cfg.prompt==='Saved independent synthesizer prompt'},'synthesizer saved independently')
  await until(()=>evaluate(`!document.querySelector('.magi-deliberator-settings fieldset').disabled`),'synthesis save finished')
  await evaluate(`[...document.querySelectorAll('.magi-deliberator-settings button')].find(b=>b.textContent==='恢复默认综合器 Prompt').click()`)
  await evaluate(`[...document.querySelectorAll('.magi-deliberator-settings button')].find(b=>b.textContent==='保存设置').click()`)
  await until(async()=>{const prefs=await request('/magi/api/settings');return prefs.settings.deliberator.prompt===prefs.defaults.deliberatorPrompt},'synthesizer prompt restored')
  await screenshot('synthesizer-settings')
  const oldRoutes=(await request('/magi/api/config')).config.unitRoutes,oldPersonas=(await request('/magi/api/personas')).units.map(u=>u.sha256)
  const dictionaries=Object.fromEntries(await Promise.all(['zh-CN','en','ja'].map(async l=>[l,JSON.parse(await readFile(join(source,'locale',l+'.json'),'utf8'))])))
  let currentLanguage='zh-CN'
  for(const language of ['en','ja','zh-CN']){
    await click(dictionaries[currentLanguage]['group.basic'])
    await until(()=>evaluate(`document.querySelectorAll('.magi-language-settings select').length===2`),'independent UI/output language controls')
    await evaluate(`(()=>{const fields=document.querySelectorAll('.magi-language-settings select');for(const [e,value] of [[fields[0],${JSON.stringify(language)}],[fields[1],'zh-CN']]){Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,value);e.dispatchEvent(new Event('change',{bubbles:true}))}})()`)
    await click(dictionaries[currentLanguage]['settings.save'])
    await until(async()=>{const prefs=await request('/magi/api/settings');return prefs.settings.language.ui===language&&prefs.settings.language.output==='zh-CN'},'UI/output languages persisted separately')
    await until(()=>evaluate(`document.querySelector('.magi-native-settings h2')?.textContent===${JSON.stringify(dictionaries[language]['settings.title'])}`),'localized settings heading')
    for(const scheme of ['dark','light']){await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:scheme}]});await sleep(100);await screenshot('language-'+language+'-'+scheme)}
    await command('Emulation.setDeviceMetricsOverride',{width:640,height:900,deviceScaleFactor:1,mobile:false});await screenshot('language-'+language+'-narrow')
    assert.equal(await evaluate(`document.querySelector('.magi-native-settings').scrollWidth<=document.querySelector('.magi-native-settings').clientWidth+2`),true)
    await command('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false})
    await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})
    await until(()=>evaluate(`!![...document.querySelectorAll('.magi-panel button')].find(b=>b.textContent===${JSON.stringify(dictionaries[language]['main.submit'])})`),'localized main page')
    await screenshot('main-language-'+language)
    if(language==='en'){
      await until(()=>evaluate(`!!document.querySelector('.magi-synthesis')`),'English synthesis panel')
      await evaluate(`document.querySelector('.magi-synthesis').open=true`)
      await evaluate(`[...document.querySelectorAll('.magi-synthesis button')].find(b=>b.textContent==='Generate synthesis report').click()`)
      const fixed=await until(async()=>{const r=(await request('/magi/api/syntheses?voteId='+disabledForce.id)).items[0];return r?.status==='completed'&&r},'fixed Chinese report under English UI')
      assert.equal(fixed.outputLanguage,'zh-CN');await screenshot('english-ui-chinese-output')
    }

    await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>['Account menu','账号菜单','账户菜单'].includes(b.getAttribute('aria-label')));b.click()})()`)
    await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=menuitem]')].find(b=>/设置|Settings/.test(b.textContent))`),'native launcher during language test')
    await evaluate(`[...document.querySelectorAll('button,[role=menuitem]')].find(b=>/设置|Settings/.test(b.textContent)).click()`)
    await until(()=>evaluate(`!![...document.querySelectorAll('button')].find(b=>b.textContent===${JSON.stringify(dictionaries[language]['settings.title'])})`),'localized native section registration')
    await click(dictionaries[language]['settings.title']);await until(()=>evaluate(`!!document.querySelector('.magi-native-settings nav')`),'localized native section opened')
    currentLanguage=language
  }
  assert.deepEqual((await request('/magi/api/config')).config.unitRoutes,oldRoutes)
  assert.deepEqual((await request('/magi/api/personas')).units.map(u=>u.sha256),oldPersonas)

  const themeColors = []
  for (const scheme of ['dark', 'light']) {
    await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] })
    await sleep(100)
    themeColors.push(await evaluate(`getComputedStyle(document.querySelector('[data-shortcut-modal=settings]')).backgroundColor`))
    await screenshot('settings-' + scheme)
  }
  await command('Emulation.setDeviceMetricsOverride', { width: 640, height: 800, deviceScaleFactor: 1, mobile: false })
  await screenshot('settings-narrow')
  assert.equal(await evaluate(`document.documentElement.scrollWidth<=window.innerWidth`), true)
  await command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await click('费用与诊断')
  await until(()=>evaluate(`!![...document.querySelectorAll('.magi-native-settings label')].find(e=>e.textContent.includes('每日模型调用上限'))`),'native daily budget form')
  await evaluate(`(()=>{const e=[...document.querySelectorAll('.magi-native-settings label')].find(e=>e.textContent.includes('每日模型调用上限')).querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'1000');e.dispatchEvent(new Event('input',{bubbles:true}))})()`)
  await click('保存设置')
  await until(async()=>(await request('/magi/api/settings')).settings.budgets.dailyMaxCalls===1000,'native business budget persisted')
  await screenshot('settings-budgets')
  await click('审议协议')
  await until(()=>evaluate(`!!document.querySelector('.magi-cd-settings input')`),'native C protocol settings')
  assert.equal(await evaluate(`document.querySelector('.magi-cd-settings input[type=checkbox]').checked`),false)
  await evaluate(`document.querySelector('.magi-cd-settings input[type=checkbox]').click()`)
  await evaluate(`(()=>{const e=document.querySelector('.magi-cd-settings select[aria-label$=" code"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,'off');e.dispatchEvent(new Event('change',{bubbles:true}))})()`)

  await evaluate(`(()=>{const e=[...document.querySelectorAll('.magi-cd-settings label')].find(e=>e.textContent.includes('任务Token预留上限')).querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'2000000');e.dispatchEvent(new Event('input',{bubbles:true}))})()`)
  await click('保存设置')
  await until(async()=>(await request('/magi/api/settings32')).settings.deliberation.maxTokens===2000000,'protocol budget saved')
  assert.equal((await request('/magi/api/settings32')).settings.deliberation.enabled,true)
  assert.equal((await request('/magi/api/settings32')).settings.deliberation.sceneProtocols.code,'off')
  await screenshot('settings-deliberation32')
  for(const scheme of ['dark','light']){await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:scheme}]});await sleep(100);await screenshot('cross-settings-'+scheme)}
  await command('Emulation.setDeviceMetricsOverride',{width:640,height:900,deviceScaleFactor:1,mobile:false});await screenshot('cross-settings-narrow')
  await command('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false})

  await click('代码审查')
  await until(()=>evaluate(`!!document.querySelector('.magi-cd-settings input[type=checkbox]')`),'native D settings')
  await evaluate(`document.querySelector('.magi-cd-settings input[type=checkbox]').click()`)
  await evaluate(`(()=>{const e=document.querySelector('.magi-cd-settings textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,JSON.stringify([{id:'fixture-targeted',role:'targeted',command:'node --test sum.test.mjs'},{id:'fixture-regression',role:'regression',command:'node --test sum.test.mjs'}]));e.dispatchEvent(new Event('input',{bubbles:true}))})()`)
  await click('保存设置')
  await until(async()=>(await request('/magi/api/settings32')).settings.codeReview.enabled,'Finding setting saved')
  await screenshot('settings-code-review32')
  await click('Agent 联动与权限')
  await evaluate(`(()=>{const e=[...document.querySelectorAll('.magi-native-settings label')].find(e=>e.textContent.includes('Agent 联动总开关')).querySelector('input');e.click()})()`)
  await click('保存联动策略')
  await until(async()=> (await request('/magi/api/v3?resource=policy')).policy.integrationEnabled===true,'browser Agent switch affects runtime')
  await click('基础')
  const prefs = await request('/magi/api/settings')
  const changedSettings = structuredClone(prefs.settings); changedSettings.evidence.enabled = true; changedSettings.evidence.allowedSourceTypes.push('workspace')
  await request('/magi/api/settings', { revision: prefs.revision, settings: changedSettings }, 'PUT')
  const packet = await request('/magi/api/evidence', { profileId:'code', sources:[{sourceId:'S001',sourceType:'document',title:'Synthetic test report',locator:'fixture://test-report',content:'The synthetic test passed.'}], claims:[{claimId:'C001',statement:'The submitted report says the synthetic test passed.',sourceIds:['S001'],citations:[{sourceId:'S001',quote:'The synthetic test passed.'}]}] })
  assert.equal(packet.claims[0].supportStatus,'unverified')
  const evaluation = await request('/magi/api/evaluations', { action:'start', options:{mode:'mock',protocols:['triad','triad-evidence'],budget:{maxTokens:1000000}} })
  await until(async()=>{const r=await request('/magi/api/evaluations?id='+evaluation.runId);if(['failed','budget-exhausted','cancelled'].includes(r.status))throw new Error(JSON.stringify({status:r.status,error:r.error,budget:r.budgetUsage}));return r.status==='completed'},'isolated mock evaluation')
  for(const format of ['json','csv','markdown']){
    const exported=await fetch(base+'/magi/api/evaluations?id='+evaluation.runId+'&format='+format,{headers:{cookie}})
    assert.equal(exported.status,200);await writeFile(join(artifactDir,'eval-report.'+(format==='markdown'?'md':format)),await exported.text())
  }
  await click('评测'); await until(()=>evaluate(`document.querySelector('.magi-native-settings').textContent.includes(${JSON.stringify(evaluation.runId)})`),'native evaluation summary')
  await screenshot('settings-evaluation')
  await command('Input.dispatchKeyEvent', { type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27 })
  await command('Input.dispatchKeyEvent', { type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27 })
  await until(()=>evaluate(`!document.querySelector('[data-shortcut-modal=settings]')`),'native keyboard close')
  const withEvidence=await request('/magi/api/vote',{question:'Synthetic evidence integration?',evidencePacketId:packet.packetId,profileId:'code'})
  await until(async()=>{const r=await fetch(base+'/magi/api/result?id='+withEvidence.id,{headers:{cookie}});return r.ok},'evidence result persistence')
  await until(()=>evaluate(`document.body.textContent.includes('C001')`),'evidence claim UI')
  await screenshot('evidence-result')
  const automatic=await request('/magi/api/vote',{question:'Synthetic agreement without inspectable material disagreement',profileId:'research'})
  const automaticResult=await until(async()=>{const r=await fetch(base+'/magi/api/result?id='+automatic.id,{headers:{cookie}});return r.ok&&await r.json()},'selective skipped result')
  assert.equal(automaticResult.protocol,'selective_critique');assert.equal(automaticResult.deliberationTrace.triggerDecision.reason,'no_material_disagreement');assert.equal(automaticResult.deliberationTrace.usage.logicalCalls,3)
  await until(()=>evaluate(`!!document.querySelector('.magi-no-critique')&&!document.querySelector('.magi-deliberation')`),'concise skipped status without empty trace')
  await screenshot('cross-skipped')
  const critique=await request('/magi/api/vote',{question:'Synthetic bounded critique discussion?',profileId:'research',protocol:'full_critique'})
  const critiqueResult=await until(async()=>{const response=await fetch(base+'/magi/api/result?id='+critique.id,{headers:{cookie}});return response.ok&&await response.json()},'full critique result')
  assert.equal(critiqueResult.deliberationComplete,true,JSON.stringify(critiqueResult.deliberationTrace))
  assert.equal(critiqueResult.deliberationTrace.initialVotes.length,3)
  await until(()=>evaluate(`!!document.querySelector('.magi-deliberation')`),'deliberation trace UI')
  await evaluate(`document.querySelector('.magi-deliberation').open=true`)
  await screenshot('deliberation-trace32')
  await until(()=>evaluate(`!!document.querySelector('.magi-synthesis')`),'on-demand report panel')
  await evaluate(`document.querySelector('.magi-synthesis').open=true`)
  const beforeSynthesis=await request('/magi/api/result?id='+critique.id)
  await evaluate(`[...document.querySelectorAll('.magi-synthesis button')].find(b=>b.textContent==='生成综合报告').click()`)
  const synthesis=await until(async()=>{const r=(await request('/magi/api/syntheses?voteId='+critique.id)).items[0];return r?.status==='completed'&&r},'on-demand synthesis completed')
  assert.equal(synthesis.mode,'mock');assert.equal(synthesis.outputLanguage,'zh-CN');assert.equal(synthesis.canonical.positions.length,3);assert.equal(synthesis.authorizesExecution,false)
  assert.deepEqual(await request('/magi/api/result?id='+critique.id),beforeSynthesis)
  await until(()=>evaluate(`document.querySelector('.magi-synthesis').textContent.includes('三台真实立场')`),'synthesis result in actual client')
  await screenshot('synthesis-report')
  for(const format of ['json','markdown']){const response=await fetch(base+'/magi/api/syntheses?id='+synthesis.reportId+'&format='+format+'&language=en',{headers:{cookie}});assert.equal(response.status,200);await writeFile(join(artifactDir,'synthesis-report.'+(format==='markdown'?'md':'json')),await response.text())}
  const prefsSynthesis=await request('/magi/api/settings'),automaticSettings=structuredClone(prefsSynthesis.settings);automaticSettings.deliberator.mode='automatic'
  await request('/magi/api/settings',{revision:prefsSynthesis.revision,settings:automaticSettings},'PUT')
  const autoVote=await request('/magi/api/vote',{question:'Synthetic automatic summary with unchanged three-unit votes',protocol:'independent'})
  const autoReport=await until(async()=>{const r=(await request('/magi/api/syntheses?voteId='+autoVote.id)).items[0];return r?.status==='completed'&&r},'automatic synthesis completed')
  assert.equal(autoReport.canonical.positions.length,3)
  const restoreSynth=await request('/magi/api/settings');await request('/magi/api/settings',{revision:restoreSynth.revision,settings:prefsSynthesis.settings},'PUT')

  const activePolicy=(await request('/magi/api/v3?resource=policy')).policy
  const p = { ...activePolicy }; delete p.sha256; delete p.revision
  Object.assign(p, { integrationEnabled: true, toolGate: true, gateMode: 'enforce', autoExecutePreapproved: false })
  await request('/magi/api/v3?resource=policy', { revision: activePolicy.revision, policy: p })
  await request('/magi-compat/action', {})
  const action = await until(async () => {
    const item = (await request('/magi/api/v3?resource=pending')).items.find(x => x.status === 'pending')
    const state = await request('/magi-compat/action')
    if (['failed', 'blocked'].includes(state.status)) throw new Error(JSON.stringify(state))
    return item
  }, 'native tool pending approval', 15000)
  await click('待决 / 审计'); await until(() => evaluate(`document.body.textContent.includes('批准这一次')`), 'real pending card')
  await click('批准这一次')
  const outcome = await until(async () => { const s = await request('/magi-compat/action'); return s.status !== 'running' && s }, 'native approved file write')
  assert.equal(outcome.status, 'executed', JSON.stringify(outcome)); assert.equal(outcome.file, 'MAGI native approval compatibility')
  assert.ok(outcome.approvalEvents.some(e => e.type === 'approval/decided' && e.data.outcome === 'allowed-once'))
  const nativeEvidenceResult = await request('/magi-compat/evidence', {})
  assert.equal(nativeEvidenceResult.isError, false, JSON.stringify(nativeEvidenceResult))
  const nativeEvidencePacket=JSON.parse(nativeEvidenceResult.content[0].text)
  assert.equal(nativeEvidencePacket.sources[0].provenance,'host-authorized-adapter')
  assert.equal(nativeEvidencePacket.sources[0].content,'MAGI native approval compatibility')
  assert.equal(nativeEvidencePacket.sources[0].lineStart,1)

  const replay = await fetch(base + '/magi/api/v3?resource=decision', { method: 'POST', headers: { cookie, origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ id: action.id, actionHash: action.actionHash, nonce: action.nonce, sessionId: action.sessionId, policyVersion: action.policyVersion, decision: 'approve' }) })
  assert.equal(replay.status, 400)
  const beforeCodePolicy=(await request('/magi/api/v3?resource=policy')).policy
  const codePolicy={...beforeCodePolicy};delete codePolicy.sha256;delete codePolicy.revision;codePolicy.integrationEnabled=false
  await request('/magi/api/v3?resource=policy',{revision:beforeCodePolicy.revision,policy:codePolicy})
  const codeOutcome=await request('/magi-compat/code-review',{})
  assert.equal(codeOutcome.verification.status,'verified_fixed',JSON.stringify(codeOutcome))
  await click('← 返回三盾审议')
  await until(()=>evaluate(`!!document.querySelector('.magi-findings')`),'Finding business panel')
  await evaluate(`document.querySelector('.magi-findings').open=true`)
  await until(()=>evaluate(`!!document.querySelector('.magi-finding')`),'Finding list')
  await evaluate(`document.querySelector('.magi-finding').open=true`)
  await screenshot('finding-detail32')
  assert.equal(await evaluate(`document.querySelector('.magi-finding').getAttribute('data-finding-status')==='verified_fixed'`),true)
  const exportedSarif=await request('/magi/api/findings?format=sarif')
  assert.equal(exportedSarif.version,'2.1.0');await writeFile(join(artifactDir,'findings.sarif'),JSON.stringify(exportedSarif,null,2))
  // Exercise the real Loader and client module lifecycle in this disposable profile.
  const patchPath=join(profile,'cordis.patch.yml'),patch=yaml.load(await readFile(patchPath,'utf8'))
  patch.find(p=>p.id==='magi').disabled=true
  await writeFile(patchPath,JSON.stringify(patch),{mode:0o600})
  await until(async()=> (await fetch(base+'/magi/api/config',{headers:{cookie}})).status===404,'real plugin disabled routes')
  await until(()=>evaluate(`![...document.querySelectorAll('button')].find(b=>b.textContent==='MAGI 三贤人')`),'client registration removed')
  await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>['Account menu','账号菜单','账户菜单'].includes(b.getAttribute('aria-label')));b.click()})()`)
  await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=menuitem]')].find(b=>/设置|Settings/.test(b.textContent))`),'settings menu after disable')
  await evaluate(`[...document.querySelectorAll('button,[role=menuitem]')].find(b=>/设置|Settings/.test(b.textContent)).click()`)
  await until(()=>evaluate(`!!document.querySelector('[data-shortcut-modal=settings]')`),'settings after disable')
  assert.equal(await evaluate(`!![...document.querySelectorAll('[data-shortcut-modal=settings] nav button')].find(b=>/MAGI/.test(b.textContent))`),false)
  await screenshot('settings-disabled')
  patch.find(p=>p.id==='magi').disabled=false
  await writeFile(patchPath,JSON.stringify(patch),{mode:0o600})
  await until(async()=> (await fetch(base+'/magi/api/config',{headers:{cookie}})).ok,'real plugin reenabled')
  await until(()=>evaluate(`!![...document.querySelectorAll('[data-shortcut-modal=settings] nav button')].find(b=>/MAGI/.test(b.textContent))`),'settings registration restored')
  const persistedSettings32=await request('/magi/api/settings32'),persistedSettings=await request('/magi/api/settings'),persistedRoutes=(await request('/magi/api/config')).config.unitRoutes
  await stop(host);hostLog=''
  host=spawn(process.execPath,[cli,'--profile','web','--host','127.0.0.1','--port','0','--no-open'],{cwd:home,env,stdio:['ignore','pipe','pipe']})
  host.stdout.on('data',d=>{hostLog+=d});host.stderr.on('data',d=>{hostLog+=d})
  loginUrl=await until(()=>hostLog.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[^\s\u001b]+/)?.[0],'real host restart')
  base=new URL(loginUrl).origin;login=await fetch(loginUrl,{redirect:'manual'});cookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')
  assert.deepEqual((await request('/magi/api/settings')).settings,persistedSettings.settings)
  assert.deepEqual((await request('/magi/api/settings32')).settings,persistedSettings32.settings)
  assert.deepEqual((await request('/magi/api/config')).config.unitRoutes,persistedRoutes)
  assert.equal((await request('/magi/api/evaluations?id='+evaluation.runId)).status,'completed')
  await command('Page.navigate',{url:loginUrl})
  await until(()=>evaluate(`!![...document.querySelectorAll('button')].find(b=>b.textContent==='MAGI 三贤人')`),'browser after real restart')
  await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>['Account menu','账号菜单','账户菜单'].includes(b.getAttribute('aria-label')));b.click()})()`)
  await until(()=>evaluate(`!![...document.querySelectorAll('button,[role=menuitem]')].find(b=>/设置|Settings/.test(b.textContent))`),'restart account menu')
  await evaluate(`[...document.querySelectorAll('button,[role=menuitem]')].find(b=>/设置|Settings/.test(b.textContent)).click()`)
  await until(()=>evaluate(`!![...document.querySelectorAll('button')].find(b=>b.textContent==='MAGI 设置')`),'restart native settings launcher')
  await click('MAGI 设置');await until(()=>evaluate(`!![...document.querySelectorAll('.magi-native-settings button')].find(b=>b.textContent==='审议协议')`),'restart MAGI settings')
  await click('审议协议');await until(()=>evaluate(`!!document.querySelector('.magi-cd-settings input[type=checkbox]')`),'restart protocol controls')
  assert.equal(await evaluate(`document.querySelector('.magi-cd-settings input[type=checkbox]').checked`),true)
  assert.equal(await evaluate(`document.querySelector('.magi-cd-settings select[aria-label$=" code"]').value`),'off')
  await screenshot('cross-settings-restarted')
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ dsh: dsh('--version').trim(), plugin: meta.version, realWebBoot: true, authenticatedHttp: true, csrfRejected: true, sseThreeVotes: true, realHostClient: true, nativeSettings: true, modelUnitTabs: 3, personaSavedFromBrowser: true, personaRestoredFromBrowser: true, themeColors, narrowScreen: true, mockEvaluation: true, evidenceUI: true, screenshotDir: artifactDir, nativeApprovalFromBrowser: true, replayRejected: true, browserExceptions: 0, externalModelCalls: 0, nativeBusinessBudgetSaved: true, nativeAuthorizedEvidenceRead: true, explicitConnectionTestOffline: true, realDisableUnregisteredSettings: true, realReenableRegisteredSettings: true, realHostRestartPreservedSettings: true, globalSwitchEnforced:true,sceneOverrideSaved:true,noEmptyCritiquePanel:true,crossSettingsRestoredInBrowser:true,deliberatorOnDemand:true,deliberatorAutomatic:true,threeVotesUnchanged:true,outputLanguageFrozenChinese:true,threeUiLanguages:true,languageThemesAndNarrow:true,critiqueTraceVisible:true, findingDetailsVisible:true, findingVerifiedWithNativeChecks:true }))
} catch (error) {
  // This log contains only synthetic sessions, but still redact startup authorization.
  console.error(hostLog.replace(/([?&]token=)[^\s]+/g, '$1[redacted]').slice(-12000))
  if (browserLog) console.error(browserLog.slice(-2000))
  throw error
} finally {
  ws?.close(); await stop(browser); await stop(host); await rm(home, { recursive: true, force: true })
}
