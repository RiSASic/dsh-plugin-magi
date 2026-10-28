/** MAGI 3.3: boot a disposable real DSH Web profile from the packed archive. Stub only. */
import assert from 'node:assert/strict'
import { cp, mkdtemp, mkdir, writeFile, readFile, symlink, realpath, rm, readdir, access } from 'node:fs/promises'
import { spawn, execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { initProfile } from '@deepseek-ai/dsh-app-boot'

const source = fileURLToPath(new URL('..', import.meta.url))
const meta = JSON.parse(await readFile(join(source, 'package.json')))
if(!process.argv.includes('--allow-live'))throw new Error('Explicit --allow-live required: at most three logical Provider calls, one bounded truncation retry each')
const archive = resolve(process.argv.find(a=>a.endsWith('.tgz')) || join(source, 'dist', `${meta.name}-${meta.version}.tgz`))
// Test the supplied archive, including its actual Client version, on the exact
// declared Host. A stale workspace node_modules must fail before launching.
meta.version = JSON.parse(execFileSync('tar', ['-xOzf', archive, 'package/package.json'])).version
const artifacts = resolve(process.env.MAGI_ARTIFACT_DIR || join(source, 'release-artifacts', 'core-decoupling/provider'))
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
let host, hostLog = ''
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
  const actualProfile=resolve(process.env.MAGI_REAL_PROFILE || join(process.env.HOME,'.dsh/profiles/web'))
  const actualHome=resolve(actualProfile,'../..')
  const originalPatch=yaml.load(await readFile(join(actualProfile,'cordis.patch.yml'),'utf8'))
  const providerPatch=originalPatch.find(entry=>entry.id==='llm-pi-ai')
  const settings=JSON.parse(await readFile(join(actualProfile,'.magi/settings/settings.json'),'utf8'))
  const routes=process.argv.includes('--deepseek-only')?{melchior:{mode:'fixed',provider:'deepseek-account',model:'deepseek-flash',reasoningEffort:'high',maxTokens:2048},balthasar:settings.unitRoutes.balthasar,casper:settings.unitRoutes.casper}:settings.unitRoutes
  assert.equal(Object.keys(routes).length,3)
  const credentials=yaml.load(await readFile(join(actualHome,'.credentials.yaml'),'utf8'))
  const neededProviders=new Set(Object.values(routes).map(r=>r.provider))
  providerPatch.config.providers=Object.fromEntries(Object.entries(providerPatch.config.providers).filter(([id])=>neededProviders.has(id)))
  const neededRefs=new Set(Object.values(providerPatch.config.providers).map(p=>p.apiKeyEnv).filter(Boolean))
  const minimalCredentials={...credentials,refs:Object.fromEntries(Object.entries(credentials.refs).filter(([key])=>neededRefs.has(key))),records:Object.fromEntries(Object.entries(credentials.records).filter(([key])=>key.startsWith('deepseek-account-platform/')))}
  await writeFile(join(home,'.credentials.yaml'),yaml.dump(minimalCredentials),{mode:0o600})
  await cp(join(actualHome,'llm-deepseek'),join(home,'llm-deepseek'),{recursive:true})
  await writeFile(join(profile,'cordis.patch.yml'),JSON.stringify([
    providerPatch,
    {id:'magi',config:{llmMode:'live',maxTokens:6144,timeoutMs:90000,unitRoutes:routes,dataDir:join(home,'data'),ledgerDir:join(home,'ledger')}}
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
  const config = await request('/magi/api/config'); assert.equal(config.config.llmMode, 'live')
  assert.equal((await request('/magi/api/settings')).diagnostics.version, meta.version)
  await mkdir(artifacts, { recursive: true })

  if(process.argv.includes('--deepseek-only')){
    const result=await request('/magi/api/models',{unit:'melchior'})
    await writeFile(join(artifacts,'result.json'),JSON.stringify({host:expectedDsh,mode:'real-provider',...result},null,2))
    console.log(JSON.stringify({provider:result.provider,model:result.model,status:result.status,calls:result.calls,artifacts}))
    assert.equal(result.protocolPassed,true)
  }else{
  const input={voteId:'magi-provider-minimal',question:'仅作接口连通性验证：将公开测试笔记按日期归档是否可行？请只给出短结论和一句理由，不调用任何工具。',protocol:'independent',criticality:'normal'}
  const started=Date.now(),submitted=await request('/magi/api/vote',input)
  const result=await until(async()=>{const r=await fetch(session.base+'/magi/api/result?id='+submitted.id,{headers:{cookie:session.cookie}});return r.ok?await r.json():null},'bounded real three-model vote',115000)
  const report={version:meta.version,host:expectedDsh,mode:'real-provider',elapsedMs:Date.now()-started,voteId:result.key,coreStatus:result.coreStatus,persistenceStatus:result.persistenceStatus,verdict:result.verdict,tally:result.tally,cost:null,costStatus:'unknown; no strict monetary budget requested',executionPerformed:false,opinions:result.opinions.map(o=>({unit:o.unit,route:o.route,status:o.status,stance:o.stance,errorKey:o.errorKey,errorCode:o.errorDetail?.code,attempts:o.attempts,tokens:o.tokens,latencyMs:o.latencyMs}))}
  await writeFile(join(artifacts,'result.json'),JSON.stringify(report,null,2))
  console.log(JSON.stringify({coreStatus:report.coreStatus,verdict:report.verdict,calls:report.opinions.reduce((n,o)=>n+(o.attempts?.length??0),0),artifacts}))
  assert.equal(result.coreStatus,'complete','See sanitized per-unit Provider result')
  }
} catch(error){console.error('Isolated Provider verification failed: '+String(error.message).slice(0,200));process.exitCode=1}
finally{await stop(host);await rm(home,{recursive:true,force:true})}
