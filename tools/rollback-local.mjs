/** Restore this deployment only; keep runtime settings, personalities and ledger. */
import { readFile, rename, unlink, writeFile, lstat, readlink } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
const backup = resolve(process.argv[2] || '')
const deployment = JSON.parse(await readFile(join(backup, 'deployment.json'), 'utf8'))
for (const [path, expected] of Object.entries(deployment.afterFiles)) {
  const actual = createHash('sha256').update(await readFile(join(deployment.profile, path))).digest('hex')
  assert.equal(actual, expected, `${path} changed after deployment; merge manually to preserve new edits`)
}
const installed = join(deployment.profile, 'node_modules', 'dsh-plugin-magi')
assert.ok((await lstat(installed)).isSymbolicLink())
assert.equal(await readlink(installed), deployment.source)
const temporary = installed + '.rollback-link'
await rename(installed, temporary)
try { await rename(join(backup, 'installed-magi'), installed) } catch (e) { await rename(temporary, installed); throw e }
for (const path of ['package.json', 'pnpm-lock.yaml']) await writeFile(join(deployment.profile, path), await readFile(join(backup, path)))
await unlink(temporary)
console.log('Restored original MAGI installation and manifest/lock; profile overrides and runtime data preserved.')
