/** Explicit private-only publication. Run after committing reviewed source. Never force pushes. */
import { execFileSync } from 'node:child_process'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const run = (cmd, args, options = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024, ...options })
const gh = process.env.GH_BIN || 'gh', repo = 'Ritacuk/dsh-plugin-magi-private'
const root = run('git', ['rev-parse', '--show-toplevel']).trim(); process.chdir(root)
const pkg = JSON.parse(readFileSync('package.json')), tag = `v${pkg.version}`
// A source checkout can be linked to an old shared host. Never publish on that test evidence.
const { getDshRuntimeVersion } = await import('@deepseek-ai/dsh-app-boot')
assert.equal(getDshRuntimeVersion(), pkg.devDependencies['@deepseek-ai/dsh'], 'Use an isolated checkout with matching locked dev dependencies; do not install into a shared host link')
assert.equal(pkg.private, true)
assert.ok(pkg.version.includes('-'), 'This workflow currently publishes prereleases only')
run(gh, ['auth', 'status'])
const checkPrivate = () => {
  const info = JSON.parse(run(gh, ['repo', 'view', repo, '--json', 'nameWithOwner,visibility']))
  assert.equal(info.nameWithOwner, repo); assert.equal(info.visibility, 'PRIVATE')
  assert.equal(run(gh, ['api', `repos/${repo}`, '--jq', '.private']).trim(), 'true')
}
checkPrivate()
assert.equal(run('git', ['remote', 'get-url', 'origin']).trim(), `https://github.com/${repo}.git`)
assert.equal(run('git', ['remote', 'get-url', '--push', 'origin']).trim(), `https://github.com/${repo}.git`)
assert.equal(run('git', ['branch', '--show-current']).trim(), 'magi3-local')
assert.equal(run('git', ['status', '--porcelain']).trim(), '', 'Commit reviewed changes before publishing')
for (const args of [['tools/security-check.mjs'], ['--test', ...run('git', ['ls-files', 'test/*.test.mjs']).trim().split('\n')]]) process.stdout.write(run(process.execPath, args))
mkdirSync('dist', { recursive: true })
process.stdout.write(run('pnpm', ['pack', '--pack-destination', 'dist'], { env: { ...process.env, npm_config_verify_deps_before_run: 'false' } }))
const archive = `dist/${pkg.name}-${pkg.version}.tgz`
process.stdout.write(run(process.execPath, ['tools/check-package.mjs', archive]))
process.stdout.write(run(process.execPath, ['tools/test-package.mjs', archive]))
process.stdout.write(run(process.execPath, ['tools/test-web-runtime.mjs', archive]))
writeFileSync('dist/SHA256SUMS', `${createHash('sha256').update(readFileSync(archive)).digest('hex')}  ${archive.slice(5)}\n`)
const sha = run('git', ['rev-parse', 'HEAD']).trim()
writeFileSync('dist/RELEASE_NOTES.md', `MAGI ${tag} 私有预发布\n\nCommit: ${sha}\n\n` + readFileSync('docs/PRIVATE_RELEASE.md', 'utf8'))
// Verify again immediately before any remote write.
checkPrivate()
run('git', ['push', '--set-upstream', 'origin', 'HEAD:refs/heads/magi3-local'])
assert.equal(run('git', ['ls-remote', 'origin', 'refs/heads/magi3-local']).split(/\s/)[0], sha)
let existing
try { existing = run('git', ['rev-parse', `${tag}^{commit}`]).trim() } catch {}
if (existing) assert.equal(existing, sha, 'Existing tag points to a different commit')
else run('git', ['tag', '-a', tag, '-m', `MAGI ${pkg.version} private beta`])
run('git', ['push', 'origin', `refs/tags/${tag}`])
checkPrivate()
// Do not overwrite an existing release or assets.
let release
try { release = JSON.parse(run(gh, ['release', 'view', tag, '--repo', repo, '--json', 'url,isPrerelease'])) } catch {}
assert.ok(!release, `Release already exists; inspect it before any update: ${release?.url}`)
process.stdout.write(run(gh, ['release', 'create', tag, '--repo', repo, '--verify-tag', '--prerelease', '--title', `MAGI ${tag}`, '--notes-file', 'dist/RELEASE_NOTES.md', archive, 'dist/SHA256SUMS']))
console.log(JSON.stringify({ repo, branch: 'magi3-local', commit: sha, tag, remoteVerified: true }))
