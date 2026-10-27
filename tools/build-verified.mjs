/** Package only a recorded source commit; inject provenance in the staging copy. */
import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const output = resolve(process.argv[2] || 'dist')
execFileSync('git', ['diff', '--quiet'])
execFileSync('git', ['diff', '--cached', '--quiet'])
const sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const stage = await mkdtemp(join(tmpdir(), 'magi-build-'))
try {
  execFileSync('tar', ['-x', '-C', stage], { input: execFileSync('git', ['archive', sourceCommit], { maxBuffer: 32 * 1024 * 1024 }) })
  const path = join(stage, 'package.json'), meta = JSON.parse(await readFile(path, 'utf8'))
  meta.gitHead = sourceCommit
  await writeFile(path, JSON.stringify(meta, null, 2) + '\n')
  const client = join(stage, 'lib/client.js'), source = await readFile(client, 'utf8')
  assert.ok(source.includes("const MAGI_CLIENT_SOURCE_COMMIT = 'development'"))
  await writeFile(client, source.replace("const MAGI_CLIENT_SOURCE_COMMIT = 'development'", `const MAGI_CLIENT_SOURCE_COMMIT = '${sourceCommit}'`))
  await mkdir(output, { recursive: true })
  execFileSync('npm', ['pack', '--ignore-scripts', '--pack-destination', output], { cwd: stage, stdio: 'pipe' })
  const archive = join(output, `${meta.name}-${meta.version}.tgz`)
  const sha256 = createHash('sha256').update(await readFile(archive)).digest('hex')
  await writeFile(join(output, 'BUILD.json'), JSON.stringify({ version: meta.version, sourceCommit, archive, sha256, generatedChanges: ['package.json gitHead', 'Client source commit marker'] }, null, 2) + '\n')
  console.log(JSON.stringify({ archive, version: meta.version, sourceCommit, sha256 }))
} finally { await rm(stage, { recursive: true, force: true }) }
