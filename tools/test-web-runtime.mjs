/** Boot a real DSH Web host from the packed plugin. Only synthetic settings and adapters. */
import { mkdtemp, mkdir, writeFile, readFile, symlink, realpath, copyFile, rm, access } from 'node:fs/promises'
import { spawn, execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve, delimiter } from 'node:path'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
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
  await writeFile(join(profile, 'cordis.patch.yml'), JSON.stringify([{ id: 'magi', config }, { insert: [{ id: 'magi-compat-fixture', name: join(home, 'fixture.mjs'), config: { workspace: join(home, 'workspace') } }] }]), { mode: 0o600 })
  host = spawn(process.execPath, [cli, '--profile', 'web', '--host', '127.0.0.1', '--port', '0', '--no-open'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] })
  host.stdout.on('data', d => { hostLog += d }); host.stderr.on('data', d => { hostLog += d })
  const loginUrl = await until(() => {
    if (host.exitCode !== null) throw new Error('DSH exited before ready: ' + host.exitCode)
    return hostLog.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[^\s\u001b]+/)?.[0]
  }, 'real DSH Web startup')
  const base = new URL(loginUrl).origin
  const login = await fetch(loginUrl, { redirect: 'manual' }), cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')
  assert.ok(cookie)
  const request = async (path, body) => {
    const response = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { cookie, origin: base, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })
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
  await click('单元配置'); await until(() => evaluate(`document.querySelectorAll('.magi-setting-card').length===3`), 'three model cards')
  const prompt = 'MAGI compatibility synthetic persona'
  await evaluate(`(()=>{const e=document.querySelector('.magi-setting-card textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,${JSON.stringify(prompt)});e.dispatchEvent(new Event('input',{bubbles:true}))})()`)
  await click('保存本单元')
  await until(async () => (await request('/magi/api/personas')).units[0].prompt === prompt, 'browser persona persistence')
  await click('← 返回表决')
  const p = { ...policy }; delete p.sha256; delete p.revision
  Object.assign(p, { integrationEnabled: true, toolGate: true, gateMode: 'enforce', autoExecutePreapproved: false })
  await request('/magi/api/v3?resource=policy', { revision: policy.revision, policy: p })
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
  const replay = await fetch(base + '/magi/api/v3?resource=decision', { method: 'POST', headers: { cookie, origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ id: action.id, actionHash: action.actionHash, nonce: action.nonce, sessionId: action.sessionId, policyVersion: action.policyVersion, decision: 'approve' }) })
  assert.equal(replay.status, 400)
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ dsh: dsh('--version').trim(), plugin: meta.version, realWebBoot: true, authenticatedHttp: true, csrfRejected: true, sseThreeVotes: true, realHostClient: true, modelCards: 3, personaSavedFromBrowser: true, nativeApprovalFromBrowser: true, replayRejected: true, browserExceptions: 0, externalModelCalls: 0 }))
} catch (error) {
  // This log contains only synthetic sessions, but still redact startup authorization.
  console.error(hostLog.replace(/([?&]token=)[^\s]+/g, '$1[redacted]').slice(-12000))
  if (browserLog) console.error(browserLog.slice(-2000))
  throw error
} finally {
  ws?.close(); await stop(browser); await stop(host); await rm(home, { recursive: true, force: true })
}
