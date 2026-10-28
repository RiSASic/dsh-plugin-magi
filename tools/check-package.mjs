import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { inspect } from './security-check.mjs'
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
const file = process.argv[2] || `dist/${pkg.name}-${pkg.version}.tgz`
const names = execFileSync('tar', ['-tzf', file]).toString().trim().split('\n').filter(n => !n.endsWith('/'))
const permitted = /^(?:package\/(?:package\.json|index\.js|README\.md|CHANGELOG\.md|LICENSE|icon\.svg|cordis\.patch\.yml)|package\/lib\/[^/]+\.js|package\/components\/(?:ui|bridge|synthesis|code-review|suite|core)\/(?:[^/]+\.js|cordis\.patch\.yml)|package\/locale\/[^/]+\.json|package\/evals\/cases\.json|package\/assets\/(?:[^/]+\.png|fonts\/[^/]+\.(?:woff2|txt))|package\/THIRD_PARTY_NOTICES\.md|package\/docs\/(?:MAGI_1\.0_(?:USER_GUIDE|ARCHITECTURE|MIGRATION|TEST_REPORT|DEPLOYMENT|ROLLBACK)|MAGI34_ARCHITECTURE|MODEL_ADAPTER_REPORT|AGENT_TRIGGER_REPORT|COMPONENTIZATION_REPORT|MAGI34_TEST_REPORT|MAGI34_DEPLOYMENT|MAGI34_SUMMARY_ZH|CORE_DEPENDENCY_AUDIT|CORE_ARCHITECTURE|DEGRADATION_POLICY|FAULT_INJECTION_REPORT|REGRESSION_REPORT|STAGE_F_DELIBERATOR|STAGE_F_I18N|MAGI_33_TEST_REPORT|MAGI_33_MIGRATION|MAGI_33_DEPLOYMENT|MAGI_33_ROLLBACK|MAGI_33_USER_GUIDE|MAGI_33_UI_UX|MAGI_33_AUTO_REVIEW_COEXISTENCE|STAGE_C_DELIBERATION|CRITIQUE_PROTOCOL|STAGE_D_FINDINGS|FINDING_SCHEMA|SARIF_EXPORT|MAGI_32_EVALUATION|MAGI_32_TEST_REPORT|MAGI_32_MIGRATION|MAGI_32_ROLLBACK|MAGI_31_ARCHITECTURE|EVIDENCE_BROKER|EVALUATION_PROTOCOL|DSH_SETTINGS_INTEGRATION|PROFILE_MIGRATION|STAGE_F_DESIGN|TEST_REPORT|DEPLOYMENT|ROLLBACK|MAGI_LANDSCAPE|DSH_COMPATIBILITY|API_CONTRACT|CONFIGURATION|MAGI_GATEWAY_DESIGN|POLICY_MATRIX|PROFILES|PRIVATE_RELEASE|CROSS_DEVICE_INSTALL|UPDATE_AND_ROLLBACK|SECURITY_CHECK)\.md|package\/profiles\/(?:_base\/(?:melchior|balthasar|casper)\.md|(?:general|research|code|life|operations)\/(?:profile\.json|(?:melchior|balthasar|casper)\.md)))$/
const findings = []
for (const name of names) {
  assert.ok(permitted.test(name), `Unexpected package member: ${name}`)
  const data = execFileSync('tar', ['-xOzf', file, name], { maxBuffer: 16 * 1024 * 1024 })
  if (!/\.(?:png|woff2)$/.test(name) && !/\/assets\/fonts\/OFL\.txt$/.test(name)) {
    inspect(name, data, findings)
    assert.ok(!/\/home\/ritacuk\//.test(data.toString()), `Device-specific path: ${name}`)
  }
}
for (const name of ['package.json', 'index.js', 'lib/client.js', 'lib/gateway.js', 'lib/policy.js', 'lib/review.js', 'cordis.patch.yml', 'icon.svg', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'assets/fonts/MAGI-Terminal-Serif-Heavy.subset.woff2', 'assets/fonts/OFL.txt']) assert.ok(names.includes('package/' + name), `Missing ${name}`)
for (const id of ['general', 'research', 'code', 'life', 'operations']) for (const name of ['profile.json', 'melchior.md', 'balthasar.md', 'casper.md']) assert.ok(names.includes(`package/profiles/${id}/${name}`))
assert.equal(names.filter(n => n.startsWith('package/profiles/')).length, 23)
const packed = JSON.parse(execFileSync('tar', ['-xOzf', file, 'package/package.json']))
assert.equal(packed.version, pkg.version); assert.equal(packed.private, true)
assert.deepEqual(packed.dependencies ?? {}, {}, 'DSH runtime must be supplied by the host')
assert.deepEqual(packed.optionalDependencies ?? {}, {})
assert.equal(packed.bundledDependencies, undefined)
assert.equal(packed.bundleDependencies, undefined)
assert.equal(packed.engines.dsh, pkg.engines.dsh)
assert.deepEqual(packed.peerDependencies, pkg.peerDependencies)
assert.deepEqual(findings, [], 'Potential credentials in package (locations only): ' + JSON.stringify(findings))
console.log(JSON.stringify({ package: file, version: packed.version, members: names.length, templates: 23, secretFindings: 0 }))
