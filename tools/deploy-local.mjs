/** Conservative local link deployment: DSH reconciles manifest/lock, then only MAGI is swapped. */
import { readFile, writeFile, mkdir, rename, symlink, lstat, readdir, readlink, unlink, realpath } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const source = resolve(fileURLToPath(new URL('..', import.meta.url)))
const home = resolve(process.env.DSH_HOME || join(homedir(), '.dsh'))
const profile = join(home, 'profiles', 'web')
const cli = join(home, 'profiles', 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
const installed = join(profile, 'node_modules', 'dsh-plugin-magi')
const backup = join(home, 'backups', 'magi-link-' + new Date().toISOString().replace(/[:.]/g, '-'))
const hash = value => createHash('sha256').update(value).digest('hex')
const run = (args, log) => new Promise((done, reject) => {
  const proc = spawn(process.execPath, [cli, ...args], { cwd: source, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] })
  const output = []; proc.stdout.on('data', d => output.push(d)); proc.stderr.on('data', d => output.push(d))
  proc.on('error', reject); proc.on('close', async code => {
    await writeFile(log, Buffer.concat(output), { mode: 0o600 })
    code === 0 ? done() : reject(new Error(`DSH exited ${code}; see ${log}`))
  })
})
async function fingerprint(root, prefix = '') {
  const out = {}
  for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
    const rel = join(prefix, entry.name)
    if (!prefix && ['dsh-plugin-magi', '.magi-link-next'].includes(entry.name)) continue
    if (entry.isSymbolicLink()) out[rel] = 'link:' + await readlink(join(root, rel))
    else if (entry.isDirectory()) Object.assign(out, await fingerprint(root, rel))
    else out[rel] = hash(await readFile(join(root, rel)))
  }
  return out
}
const original = Object.fromEntries(await Promise.all(['package.json', 'pnpm-lock.yaml', 'cordis.patch.yml'].map(async p => [p, await readFile(join(profile, p))])))
const before = await fingerprint(join(profile, 'node_modules'))
const metadata = JSON.parse(original['package.json'])
assert.ok(metadata.dsh.profile.bundles.filter(b => b === 'dsh-plugin-magi').length === 1, 'Expected exactly one MAGI bundle')
const originalInstallation = await lstat(installed)
assert.ok(originalInstallation.isDirectory() || originalInstallation.isSymbolicLink(), 'Expected a plugin directory or local link')
if (originalInstallation.isSymbolicLink()) assert.notEqual(await realpath(installed), await realpath(source), 'Already linked to this source; no deployment needed')
await mkdir(backup, { recursive: true, mode: 0o700 })
for (const [path, content] of Object.entries(original)) await writeFile(join(backup, path), content, { mode: 0o600 })
let swapped = false, moved = false
try {
  await run(['plugin', '--profile', 'web', 'add', 'link:' + source, '--offline', '--lockfile-only', '--ignore-scripts'], join(backup, 'install.log'))
  const updated = JSON.parse(await readFile(join(profile, 'package.json'), 'utf8'))
  const expected = structuredClone(metadata); expected.dependencies['dsh-plugin-magi'] = 'link:' + source
  assert.deepEqual(updated, expected, 'Unexpected manifest changes')
  assert.equal(hash(await readFile(join(profile, 'cordis.patch.yml'))), hash(original['cordis.patch.yml']), 'Profile patch changed')
  assert.deepEqual(await fingerprint(join(profile, 'node_modules')), before, 'Another installed dependency changed')
  await symlink(source, join(profile, 'node_modules', '.magi-link-next'), 'dir')
  await rename(installed, join(backup, 'installed-magi')); moved = true
  await rename(join(profile, 'node_modules', '.magi-link-next'), installed); swapped = true
  await run(['--profile', 'web', '--dump-config'], join(backup, 'composed.yml'))
  const text = await readFile(join(backup, 'composed.yml'), 'utf8')
  assert.equal((text.match(/^\s*- id: magi$/gm) ?? []).length, 1, 'Duplicate/missing MAGI loader')
  const afterFiles = Object.fromEntries(await Promise.all(Object.keys(original).map(async p => [p, hash(await readFile(join(profile, p)))])))
  await writeFile(join(backup, 'deployment.json'), JSON.stringify({ source, profile, backup, previous: metadata.dependencies['dsh-plugin-magi'], afterFiles, installedVersion: JSON.parse(await readFile(join(source, 'package.json'))).version, otherInstalledFilesUnchanged: true, magiLoaders: 1 }, null, 2) + '\n', { mode: 0o600 })
  console.log(JSON.stringify({ backup, source, installedVersion: JSON.parse(await readFile(join(source, 'package.json'))).version, otherInstalledFilesUnchanged: true, profilePatchUnchanged: true, magiLoaders: 1 }, null, 2))
} catch (error) {
  if (swapped) await unlink(installed)
  if (moved) await rename(join(backup, 'installed-magi'), installed)
  await unlink(join(profile, 'node_modules', '.magi-link-next')).catch(() => {})
  for (const [path, content] of Object.entries(original)) await writeFile(join(profile, path), content)
  throw error
}
