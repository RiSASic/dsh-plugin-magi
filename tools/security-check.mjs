/** Release gate: reachable history + tracked/untracked source; prints locations, never secrets. */
import { execFileSync } from 'node:child_process'
import { readFileSync, existsSync, lstatSync } from 'node:fs'
import { resolve } from 'node:path'
const git = (...args) => execFileSync('git', args, { maxBuffer: 64 * 1024 * 1024 })
const patterns = [
  ['github-token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/g],
  ['provider-key', /\b(?:sk-[A-Za-z0-9_-]{20,}|AIza[A-Za-z0-9_-]{30,}|AKIA[A-Z0-9]{16})\b/g],
  ['private-key', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g],
  ['credential-url', /https?:\/\/[^\s/:]+:[^\s/@]+@/g],
  ['assigned-secret', /(?:api[_-]?key|access[_-]?token|password|client[_-]?secret)\s*['"]?\s*[:=]\s*['"]([^'"\n]{8,})['"]/gi],
]
const fixtures = new Map([
  ['test/v3-review.test.mjs', 'sk-' + 'ABCDEF1234567890SECRETVALUE'],
  ['test/v3-gateway.test.mjs', 'sk-' + '1234567890SECRETSECRET'],
])
const findings = []
export function inspect(name, bytes, report = findings) {
  const data = bytes.toString('utf8')
  for (const [rule, regex] of patterns) {
    regex.lastIndex = 0
    for (const match of data.matchAll(regex)) {
      const path = name.includes(':') ? name.slice(name.indexOf(':') + 1) : name
      if (rule === 'assigned-secret' && match[1] === '<placeholder>') continue
      if (rule === 'provider-key' && fixtures.get(path) === match[0]) continue
      report.push({ file: name, rule, line: data.slice(0, match.index).split('\n').length })
    }
  }
  return report
}
if (process.argv[1] === resolve(import.meta.filename)) {
  const root = git('rev-parse', '--show-toplevel').toString().trim()
  process.chdir(root)
  const files = new Set(git('ls-files', '-z', '--cached', '--others').toString().split('\0').filter(Boolean))
  const localOnly = /^(?:node_modules\/|\.git\/|dist\/|release-artifacts\/|docs\/(?:evidence\/|archive-v2\/|TEST_REPORT\.md$|DEPLOYMENT\.md$|ROLLBACK\.md$)|magi3-(?:agent-brief\.md|profile-kit\.zip))|(?:\.tgz|\.log|:Zone\.Identifier)$/
  let checked = 0
  for (const file of files) {
    if (!existsSync(file) || !lstatSync(file).isFile()) continue
    // Local private evidence is scanned too, but never selected for staging/packaging.
    if (/^(?:node_modules|\.git|dist|release-artifacts)\//.test(file) || /\.tgz$/.test(file)) continue
    inspect(file, readFileSync(file)); checked++
    if (!localOnly.test(file) && /(?:^|\/)(?:\.env(?:\..+)?|\.credentials\.ya?ml|credentials\.json)$/.test(file) && !/\.(?:example|sample)$/.test(file)) findings.push({ file, rule: 'credential-file' })
  }
  const objects = git('rev-list', '--objects', '--all').toString().trim().split('\n')
  let blobs = 0
  for (const object of objects) {
    const split = object.indexOf(' '), oid = split < 0 ? object : object.slice(0, split), name = split < 0 ? '' : object.slice(split + 1)
    if (git('cat-file', '-t', oid).toString().trim() !== 'blob') continue
    inspect(`${oid}:${name}`, git('cat-file', 'blob', oid)); blobs++
  }
  inspect('commit-messages', git('log', '--all', '--format=%B'))
  console.log(JSON.stringify({ worktreeFiles: checked, historyBlobs: blobs, findings, fixtureExceptions: [...fixtures.keys()], limitation: 'Heuristic scan; manual privacy and archive review is also required.' }, null, 2))
  if (findings.length) process.exitCode = 1
}
