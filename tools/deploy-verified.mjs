/** Authorized, targeted Web update. Stage and restore-test before normal SIGTERM. */
import { readFile, writeFile, readdir, lstat, readlink, mkdir, cp, rename, symlink, open, rm, mkdtemp } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
process.umask(0o077)
const [backupArg, archiveArg, pidArg] = process.argv.slice(2)
assert.ok(backupArg && archiveArg && /^\d+$/.test(pidArg ?? ''), 'Usage: BACKUP ARCHIVE HOST_PID [--execute]')
const root = resolve(backupArg), archive = resolve(archiveArg), pid = Number(pidArg)
const backup = JSON.parse(await readFile(join(root, 'backup.json'), 'utf8')), profile = backup.profile
const argv = (await readFile(`/proc/${pid}/cmdline`, 'utf8')).split('\0').filter(Boolean)
const cli = argv.find(p => p.endsWith('/@deepseek-ai/dsh/lib/bin.js'))
assert.ok(cli && argv.includes('web'), 'Only the identified Web Host may be stopped')
const node = await readlink(`/proc/${pid}/exe`), cwd = await readlink(`/proc/${pid}/cwd`)
const env = Object.fromEntries((await readFile(`/proc/${pid}/environ`, 'utf8')).split('\0').filter(Boolean).map(s => { const n = s.indexOf('='); return [s.slice(0, n), s.slice(n + 1)] }))
const sha = b => createHash('sha256').update(b).digest('hex'), sleep = ms => new Promise(r => setTimeout(r, ms))
const meta = JSON.parse(execFileSync('tar', ['-xOzf', archive, 'package/package.json']))
assert.match(meta.gitHead ?? '', /^[a-f0-9]{40}$/)
assert.equal(JSON.parse(await readFile(resolve(cli, '../../package.json'), 'utf8')).version, '0.2.1-rc.3')
const before = JSON.parse(await readFile(join(root, 'other-modules.json'), 'utf8'))
async function inventory(path, skipMagi = false) {
  const found = {}
  async function walk(p, rel) {
    if (skipMagi && rel === 'dsh-plugin-magi') return
    const s = await lstat(p)
    if (s.isSymbolicLink()) found[rel] = 'link:' + await readlink(p)
    else if (s.isFile()) found[rel] = 'sha256:' + sha(await readFile(p))
    else if (s.isDirectory()) for (const n of (await readdir(p)).sort()) await walk(join(p, n), rel ? rel + '/' + n : n)
  }
  await walk(path, ''); return found
}
async function restoreLinks(modules, label) {
  const recovery = join(root, label)
  for (const [name, value] of Object.entries(before)) {
    if (!value.startsWith('link:')) continue
    const path = join(modules, name), target = value.slice(5), s = await lstat(path).catch(() => null)
    if (s?.isSymbolicLink() && await readlink(path) === target) continue
    assert.ok(await lstat(resolve(dirname(path), target)).catch(() => null), 'Original peer target missing')
    await mkdir(recovery, { recursive: true, mode: 0o700 })
    if (s) await rename(path, join(recovery, name.replaceAll('/', '__')))
    await symlink(target, path, 'dir')
  }
}
async function matches(modules, file) {
  const names = execFileSync('tar', ['-tzf', file], { encoding: 'utf8' }).trim().split('\n').filter(n => !n.endsWith('/'))
  const expected = {}
  for (const n of names) { assert.ok(n.startsWith('package/') && !n.split('/').includes('..')); expected[n.slice(8)] = 'sha256:' + sha(execFileSync('tar', ['-xOzf', file, n], { maxBuffer: 16 * 1024 * 1024 })) }
  assert.deepEqual(await inventory(join(modules, 'dsh-plugin-magi')), expected)
}
async function install(targetProfile, file, targetEnv, label) {
  const log = await open(join(root, label + '.log'), 'a', 0o600)
  const modules = join(targetProfile, 'node_modules')
  const run = lockOnly => new Promise((resolve, reject) => {
    const child = spawn(node, [cli, 'plugin', '--profile', 'web', 'add', file, '--ignore-scripts', '--offline', '--save-exact', ...(lockOnly ? ['--lockfile-only'] : [])], {
      cwd: targetProfile, env: { ...targetEnv, npm_config_ignore_scripts: 'true', npm_config_offline: 'true', npm_config_verify_deps_before_run: 'false' }, stdio: ['ignore', log.fd, log.fd],
    })
    child.on('error', reject); child.on('exit', resolve)
  })
  try {
    let status = await run(false)
    if (status !== 0) { await matches(modules, file); status = await run(true) }
    assert.equal(status, 0, 'Official installer failed')
    await matches(modules, file)
    await restoreLinks(modules, label + '-peer-recovery')
    assert.deepEqual(await inventory(modules, true), before, 'Another plugin/dependency changed')
  } finally { await log.close() }
}
async function idle() {
  const states = ['v32/deliberations.json', 'v33/syntheses.json', 'evaluations/runs.json']
  let running = 0
  for (const name of states) {
    const state = await readFile(join(profile, '.magi/settings', name), 'utf8').then(JSON.parse).catch(e => { if (e.code === 'ENOENT') return {}; throw e })
    running += Object.values(state.traces ?? state.reports ?? state.runs ?? {}).filter(x => ['running', 'queued'].includes(x.status)).length
  }
  assert.equal(running, 0, 'MAGI has running work')
  const boot = (await lstat(`/proc/${pid}`)).ctimeMs
  let recentSessionWrites = 0
  async function sessions(p) { for (const n of await readdir(p)) { const path = join(p, n), s = await lstat(path); if (s.isDirectory()) await sessions(path); else if (n !== 'session.lock' && s.mtimeMs > boot) recentSessionWrites++ } }
  await sessions(join(resolve(profile, '../..'), 'sessions'))
  assert.equal(recentSessionWrites, 0, 'DSH session activity since boot requires a fresh idle assessment')
  assert.equal((await readFile(`/proc/${pid}/task/${pid}/children`, 'utf8')).trim(), '', 'DSH has child tasks')
  const outbound = execFileSync('ss', ['-tpn'], { encoding: 'utf8' }).split('\n').filter(l => l.includes(`pid=${pid},`) && !l.includes('127.0.0.1:3080'))
  assert.equal(outbound.length, 0, 'DSH has active outbound requests')
  return { runningMagi: 0, recentSessionWrites: 0, childTasks: 0, outboundRequests: 0 }
}
const stage = await mkdtemp(join(tmpdir(), 'magi-production-stage-')), stageProfile = join(stage, 'profiles/web')
try {
  await mkdir(stageProfile, { recursive: true })
  for (const n of ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'cordis.yml', 'cordis.patch.yml', 'node_modules']) await cp(join(profile, n), join(stageProfile, n), { recursive: true, dereference: false })
  await symlink(join(resolve(profile, '../..'), 'profiles/node_modules'), join(stage, 'profiles/node_modules'), 'dir')
  const stageEnv = { ...env, DSH_HOME: stage }
  await install(stageProfile, archive, stageEnv, 'stage-install')
  await install(stageProfile, join(root, backup.archive), stageEnv, 'stage-rollback')
  await install(stageProfile, archive, stageEnv, 'stage-reinstall')
  await writeFile(join(root, 'deployment-stage.json'), JSON.stringify({ passed: true, install: true, rollback: true, reinstall: true, otherModulesUnchanged: true, sourceCommit: meta.gitHead, version: meta.version }, null, 2) + '\n')
} finally { await rm(stage, { recursive: true, force: true }) }
console.log(JSON.stringify({ stagingPassed: true, rollbackDrill: true, version: meta.version }))
if (!process.argv.includes('--execute')) process.exit(0)
for (const entry of backup.snapshots) assert.deepEqual(await inventory(entry.source), entry.files, 'Backup is stale')
const proof = await idle()
await writeFile(join(root, 'pre-stop-idle.json'), JSON.stringify(proof, null, 2) + '\n')
await cp(join(profile, 'node_modules'), join(root, 'modules-before'), { recursive: true, dereference: false })
let stopped = false, startedPid
async function start() {
  const log = await open(join(root, 'web-runtime.log'), 'a', 0o600), offset = (await log.stat()).size
  // Use the user's normal wrapper, including its single-instance lock and browser handoff.
  const launcher = '/home/ritacuk/.npm-global/bin/dsh'
  const child = spawn(node, [launcher, 'web'], { cwd, env, detached: true, stdio: ['ignore', log.fd, log.fd] })
  startedPid = child.pid
  child.unref(); await log.close()
  for (let n = 0; n < 450; n++) {
    const text = (await readFile(join(root, 'web-runtime.log'))).subarray(offset).toString('utf8')
    if (/http:\/\/127\.0\.0\.1:3080\/\?token=/.test(text)) return child.pid
    await sleep(100)
  }
  throw new Error('Web startup not observed; inspect protected log')
}
try {
  process.kill(pid, 'SIGTERM')
  for (let n = 0; n < 200; n++) { if (!await lstat(`/proc/${pid}`).catch(() => null)) { stopped = true; break } await sleep(100) }
  assert.ok(stopped, 'Normal stop did not complete; forced kill prohibited')
  await install(profile, archive, env, 'production-install')
  for (const n of ['cordis.yml', 'cordis.patch.yml', 'pnpm-workspace.yaml']) assert.deepEqual(await readFile(join(profile, n)), await readFile(join(root, 'profile-config', n)))
  const launcherPid = await start()
  await writeFile(join(root, 'deployment.json'), JSON.stringify({ installed: true, oldVersion: backup.oldVersion, version: meta.version, sourceCommit: meta.gitHead, archiveSha256: sha(await readFile(archive)), launcherPid, url: 'http://127.0.0.1:3080', otherModulesUnchanged: true, normalStop: true, environmentPersisted: false }, null, 2) + '\n')
  console.log(JSON.stringify({ installed: true, oldVersion: backup.oldVersion, version: meta.version, launcherPid, otherModulesUnchanged: true }))
} catch (error) {
  await writeFile(join(root, 'deployment-error.txt'), String(error.stack) + '\n')
  if (stopped) {
    // A failed fresh start is never force-killed. Roll back only while 3080 is down.
    let alive = execFileSync('ss', ['-ltnp'], { encoding: 'utf8' }).includes('127.0.0.1:3080')
    if (alive && startedPid) {
      process.kill(startedPid, 'SIGTERM')
      for (let n = 0; n < 200; n++) { alive = execFileSync('ss', ['-ltnp'], { encoding: 'utf8' }).includes('127.0.0.1:3080'); if (!alive) break; await sleep(100) }
    }
    if (!alive) {
      await rename(join(profile, 'node_modules'), join(root, 'failed-node-modules'))
      await cp(join(root, 'modules-before'), join(profile, 'node_modules'), { recursive: true, dereference: false })
      for (const n of ['package.json', 'pnpm-lock.yaml', 'cordis.yml', 'cordis.patch.yml', 'pnpm-workspace.yaml']) await cp(join(root, 'profile-config', n), join(profile, n))
      const launcherPid = await start()
      await writeFile(join(root, 'rollback.json'), JSON.stringify({ restored: true, oldVersion: backup.oldVersion, launcherPid, ledgerRestoredFromOldSnapshot: false }) + '\n')
      console.error('Deployment failed; original installation restored and started. Ledger retained.')
    }
  }
  throw error
}
