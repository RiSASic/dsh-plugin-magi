/** Never install through this repository's shared host node_modules link. */
import { mkdtemp, mkdir, cp, rm, writeFile, readFile, symlink, realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
const source = fileURLToPath(new URL('..', import.meta.url))
const isolated = await mkdtemp(join(tmpdir(), 'magi32-verify-'))
const artifacts = resolve(process.env.MAGI_ARTIFACT_DIR || join(source, 'release-artifacts', 'magi32-verification'))
await mkdir(artifacts, { recursive: true })
async function run(command, args, label, cwd = isolated) {
  const child = spawn(command, args, { cwd, env: { ...process.env, MAGI_ARTIFACT_DIR: artifacts }, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.on('data', d => { output += d }); child.stderr.on('data', d => { output += d })
  const status = await new Promise((resolve, reject) => { child.on('error', reject); child.on('exit', resolve) })
  await writeFile(join(artifacts, label + '.log'), output)
  if (status !== 0) throw new Error(label + ' failed; see ' + join(artifacts, label + '.log'))
  console.log(label + ': PASS')
}
try {
  for (const name of ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'index.js', 'cordis.patch.yml', 'icon.svg', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'README.md', 'lib', 'locale', 'profiles', 'evals', 'test', 'tools', 'docs', 'assets']) await cp(join(source, name), join(isolated, name), { recursive: true })
  if (process.env.MAGI_DEV_MODULES) {
    const modules = await realpath(process.env.MAGI_DEV_MODULES)
    const metadata = JSON.parse(await readFile(join(source, 'package.json'), 'utf8'))
    for (const [name, version] of Object.entries(metadata.devDependencies)) {
      const installed = JSON.parse(await readFile(join(modules, name, 'package.json'), 'utf8'))
      if (installed.version !== version) throw new Error('Cached dev dependency mismatch: ' + name)
    }
    await symlink(modules, join(isolated, 'node_modules'), 'dir')
    await writeFile(join(artifacts, 'dependencies.log'), 'Reused verified exact-version dev dependencies; no host dependency writes.\n')
    console.log('dependencies: PASS (verified local cache)')
  } else {
    await run('pnpm', ['install', '--frozen-lockfile', '--ignore-scripts'], 'dependencies')
  }
  await run(process.execPath, ['tools/sync-client-locales.mjs', '--check'], 'locales')
  await run('npm', ['test'], 'regression')
  await mkdir(join(isolated, 'dist'))
  await run('npm', ['pack', '--pack-destination', 'dist', '--ignore-scripts'], 'pack')
  await run('npm', ['run', 'package:check'], 'package-content')
  await run('npm', ['run', 'test:package'], 'package-lifecycle')
  await run('npm', ['run', 'test:web'], 'web-browser')
  await cp(join(isolated, 'dist'), join(artifacts, 'dist'), { recursive: true })
  console.log('Artifacts: ' + artifacts)
} finally { await rm(isolated, { recursive: true, force: true }) }
