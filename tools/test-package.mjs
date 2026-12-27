/** Real DSH package-manager lifecycle in a fresh DSH_HOME. No user configuration is copied. */
import { mkdtemp, mkdir, readFile, writeFile, symlink, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import { nativeTools } from '../test/native-tools.mjs'
import { initProfile } from '@deepseek-ai/dsh-app-boot'
const source = resolve(fileURLToPath(new URL('..', import.meta.url)))
const meta = JSON.parse(await readFile(join(source, 'package.json')))
const archive = resolve(process.argv[2] || join(source, 'dist', `${meta.name}-${meta.version}.tgz`))
const home = await mkdtemp(join(tmpdir(), 'magi-package-'))
const cli = fileURLToPath(import.meta.resolve('@deepseek-ai/dsh/lib/bin.js'))
const dependencies = await realpath(join(source, 'node_modules'))
const env = { ...process.env, DSH_HOME: home, npm_config_verify_deps_before_run: 'false', npm_config_ignore_scripts: 'true', npm_config_offline: 'true' }
const profile = join(home, 'profiles', 'web')
const dsh = (...args) => execFileSync(process.execPath, [cli, ...args], { env, cwd: home, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 })
const readMeta = async () => JSON.parse(await readFile(join(profile, 'package.json')))
const count = async n => (await readMeta()).dsh.profile.bundles.filter(b => b === meta.name).length === n
const add = p => dsh('plugin', '--profile', 'web', 'add', p, '--ignore-scripts', '--offline', '--save-exact')
let context
try {
  await mkdir(join(home, 'profiles'), { recursive: true })
  await symlink(dependencies, join(home, 'profiles', 'node_modules'), 'dir')
  initProfile(profile, ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'])
  // A separate synthetic bundle detects accidental changes to other installed plugins.
  const neighbor = join(home, 'neighbor'); await mkdir(join(neighbor, 'package'), { recursive: true })
  await writeFile(join(neighbor, 'package', 'package.json'), JSON.stringify({ name: 'dsh-plugin-neighbor-fixture', version: '0.0.0', main: 'index.js', dsh: { bundle: { patch: 'cordis.patch.yml' } } }))
  await writeFile(join(neighbor, 'package', 'index.js'), 'exports.apply = () => {}\n')
  await writeFile(join(neighbor, 'package', 'cordis.patch.yml'), "- insert:\n    - id: neighbor-fixture\n      name: dsh-plugin-neighbor-fixture\n")
  const neighborArchive = join(home, 'neighbor.tgz')
  execFileSync('tar', ['-czf', neighborArchive, '-C', neighbor, 'package'])
  add(neighborArchive)
  const neighborPath = join(profile, 'node_modules', 'dsh-plugin-neighbor-fixture', 'index.js')
  const neighborBytes = await readFile(neighborPath)
  const original = await readMeta(), patch = await readFile(join(profile, 'cordis.patch.yml'))
  add(archive); assert.ok(await count(1))
  const installed = join(profile, 'node_modules', meta.name)
  assert.equal(JSON.parse(await readFile(join(installed, 'package.json'))).version, meta.version)
  const installedRequire = createRequire(join(installed, 'package.json'))
  for (const name of ['@deepseek-ai/dsh-tools', '@deepseek-ai/dsh-llm']) {
    assert.equal(installedRequire.resolve(name), createRequire(import.meta.url).resolve(name), 'Plugin must use the same runtime instance as the test host')
  }
  const dump = dsh('--profile', 'web', '--dump-config')
  assert.equal((dump.match(/^\s*- id: magi$/gm) || []).length, 1)
  assert.deepEqual(await readFile(join(profile, 'cordis.patch.yml')), patch)
  context = new Context()
  context.provide('systemPrompt', { tools() {}, section() {}, getSectionOrder: () => 1000 })
  nativeTools(context)
  context.provide('settings', { documentPath: join(profile, 'cordis.patch.yml') })
  context.provide('llm', { stream() { throw new Error('Network model calls forbidden in package test') } })
  context.provide('agentDefaultModel', { currentSelection: () => ({ provider: 'fixture', model: 'stub' }) })
  context.provide('connection', { admit: () => ({rejection:401}) })
  const routes = new Map()
  context.provide('webServer', { register: r => { routes.set(r.path, r.handler); return () => routes.delete(r.path) } })
  const plugin = await import(pathToFileURL(join(installed, 'index.js')))
  const settings = join(profile, '.magi', 'settings', 'settings.json')
  await mkdir(dirname(settings), { recursive: true })
  await writeFile(settings, JSON.stringify({ version: 1, revision: 0, unitRoutes: {}, personas: {} }), { mode: 0o600 })
  await plugin.apply(context, { llmMode: 'stub', stubDelayMs: 0, ledgerDir: join(home, 'ledger') })
  assert.ok(routes.has('/magi/api/v3'))
  assert.ok(routes.has('/magi/api/events'))
  for (const name of ['magi_vote', 'magi_history', 'magi_review_proposal', 'magi_review_action', 'magi_policy_status']) assert.ok(context.tools.get(name))
  const vote = await context.tools.get('magi_vote').execute({ question: '合成测试数据是否适合离线验证？', criticality: 'critical' }, {})
  assert.equal(vote.opinions.length, 3)
  for (const [name, args] of [
    ['magi_vote', { question: 'Synthetic native JSON verification', voteId: 'magi-package-json' }],
    ['magi_history', {}], ['magi_personas', {}], ['magi_policy_status', {}],
  ]) {
    const native = (await context.tools.execute({calls:[{type:'tool-call',id:'package-json-' + name,name:name,arguments:JSON.stringify(args)}],signal: new AbortController().signal})).results[0].result
    assert.equal(native.isError, false, 'Actual native output validation: ' + name)
    assert.ok(native.value)
  }
  const policy = await context.tools.get('magi_policy_status').execute({})
  assert.equal(policy.policy.integrationEnabled, false)
  assert.equal(policy.policy.autoExecutePreapproved, false)
  const saved = await readFile(settings)
  await context.fiber.dispose(); context = null
  add(archive); assert.ok(await count(1))
  // Simulate an older installable artifact solely for exercising version rollback.
  const old = join(home, 'rollback-fixture'); await mkdir(old)
  execFileSync('tar', ['-xzf', archive, '-C', old])
  const oldMeta = JSON.parse(await readFile(join(old, 'package', 'package.json')))
  oldMeta.version = '0.0.0-rollback-fixture'
  await writeFile(join(old, 'package', 'package.json'), JSON.stringify(oldMeta))
  const oldArchive = join(home, 'rollback-fixture.tgz')
  execFileSync('tar', ['-czf', oldArchive, '-C', old, 'package'])
  const incompatible = structuredClone(oldMeta)
  incompatible.version = '0.0.0-incompatible-fixture'
  incompatible.engines.dsh = '99.0.0'
  incompatible.peerDependencies['@deepseek-ai/dsh'] = '99.0.0'
  await writeFile(join(old, 'package', 'package.json'), JSON.stringify(incompatible))
  const incompatibleArchive = join(home, 'incompatible-fixture.tgz')
  execFileSync('tar', ['-czf', incompatibleArchive, '-C', old, 'package'])
  assert.throws(() => add(incompatibleArchive), 'DSH must refuse an incompatible plugin')
  assert.equal(JSON.parse(await readFile(join(installed, 'package.json'))).version, meta.version)
  assert.ok(await count(1))
  assert.deepEqual(await readFile(settings), saved)
  add(oldArchive)
  assert.equal(JSON.parse(await readFile(join(installed, 'package.json'))).version, oldMeta.version)
  assert.deepEqual(await readFile(settings), saved)
  add(archive)
  assert.equal(JSON.parse(await readFile(join(installed, 'package.json'))).version, meta.version)
  assert.ok(await count(1))
  dsh('plugin', '--profile', 'web', 'remove', meta.name)
  assert.ok(await count(0))
  const after = await readMeta()
  assert.deepEqual(after.dependencies ?? {}, original.dependencies ?? {})
  assert.deepEqual(after.dsh.profile.bundles, original.dsh.profile.bundles)
  assert.deepEqual(await readFile(join(profile, 'cordis.patch.yml')), patch)
  assert.deepEqual(await readFile(settings), saved)
  assert.deepEqual(await readFile(neighborPath), neighborBytes)
  console.log(JSON.stringify({ version: meta.version, dsh: dsh('--version').trim(), isolatedInstall: true, hostRuntimeIdentity: true, incompatibleVersionRejected: true, composedLoaders: 1, runtimeLoad: true, stubOpinions: 3, webRoutesRegistered: true, repeatedInstall: true, rollbackFixture: true, reinstallUpdate: true, uninstall: true, localSettingsPreserved: true, otherBundlePreserved: true, modelNetworkCalls: 0 }))
} catch (error) {
  // Child output is kept in the local test log, never printed with authorization data.
  console.error(error.message)
  if (error.stderr) console.error(error.stderr.toString())
  throw error
} finally {
  await context?.fiber.dispose()
  await rm(home, { recursive: true, force: true })
}
