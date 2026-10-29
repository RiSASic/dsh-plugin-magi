import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const client = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
const locales = Object.fromEntries(await Promise.all(['zh-CN', 'en', 'ja'].map(async language => [language, JSON.parse(await readFile(new URL('../locale/' + language + '.json', import.meta.url), 'utf8'))])))

test('3.3 UI: one settings.section and no residual five-section ids', () => {
  assert.ok(client.includes("id:'magi-settings'"))
  for (const id of ['magi-settings-common', 'magi-settings-models', 'magi-settings-personas', 'magi-settings-automation', 'magi-settings-appearance']) {
    assert.ok(!client.includes(id), 'residual section id: ' + id)
  }
  assert.ok(client.includes('function MagiSettingsShell'))
  assert.ok(client.includes(".magi-settings-tabs"))
})

test('3.3 UI: terminal font is an OFL subset scoped to terminal mode only', () => {
  assert.ok(client.includes('@font-face{font-family:"MAGI Terminal Serif";src:url("/magi/api/font")'))
  assert.ok(client.includes('.magi-panel[data-mode="terminal"]'))
  assert.ok(client.includes('--magi-terminal-stack'))
  assert.ok(!/body\s*\{[^}]*MAGI Terminal Serif/.test(client))
  assert.ok(!/html\s*\{[^}]*MAGI Terminal Serif/.test(client))
  assert.ok(!/\.magi-native-settings\s*\{[^}]*MAGI Terminal Serif/.test(client))
  assert.ok(client.includes('data-terminal-font'))
  assert.ok(client.includes('data-terminal-size'))
  assert.ok(client.includes('@media(max-width:640px)'))
  assert.ok(pkg.files.includes('assets/fonts/MAGI-Terminal-Serif-Heavy.subset.woff2'))
  assert.ok(pkg.files.includes('assets/fonts/OFL.txt'))
  assert.ok(pkg.files.includes('THIRD_PARTY_NOTICES.md'))
  assert.ok(!pkg.files.some(path => /FC|SourceHanSerif|\.ttc$/i.test(path)))
})

test('3.3 UI: main header has no configuration toolbar or permanent authority banner', () => {
  assert.ok(!client.includes("const v3Nav="))
  assert.ok(!client.includes("t('main.authority')"))
  assert.ok(client.includes("h(MagiRecordsDrawer"))
  assert.ok(client.includes("h(MagiSessionOptions"))
  assert.ok(client.includes("t('main.recordDetails')"))
  assert.ok(client.includes("t('main.originalQuestion')"))
  assert.ok(client.includes("[terminalText('terminal.case'), code]"))
  assert.ok(client.includes("[terminalText('terminal.file'), 'MAGI_SYS']"))
  assert.ok(client.includes("[terminalText('terminal.protocol')"))
  assert.ok(client.includes("[terminalText('terminal.priority')"))
  assert.ok(client.includes("[terminalText('terminal.vote')"))
  assert.ok(!client.includes('EXTENTION'))
})

test('3.3 UI: the five settings pages contain no evaluation or raw diagnostic interface', () => {
  const start = client.indexOf('function CommonSettingsForm')
  const end = client.indexOf('function UnitSettings')
  assert.ok(start > 0 && end > start)
  const settingsSource = client.slice(start, end)
  for (const forbidden of ['NativeEvaluations', 'eval.mock', 'diagnostics', 'Schema', 'Hash 配置', 'Mock 测评', '测试题库']) {
    assert.ok(!settingsSource.includes(forbidden), 'ordinary settings must not expose ' + forbidden)
  }
  for (const group of ['MagiCommonSettingsPage', 'MagiModelSettingsPage', 'MagiPersonaSettingsPage', 'MagiAutomationSettingsPage', 'MagiAppearanceSettingsPage']) {
    assert.ok(client.includes('function ' + group), group)
  }
})

test('3.3 i18n: Chinese labels use the requested plain terms and no raw technical field names', () => {
  const zh = locales['zh-CN']
  assert.equal(zh['main.normal'], '普通')
  assert.equal(zh['main.critical'], '重要')
  assert.equal(zh['basic.criticality'], '默认审议级别')
  assert.equal(zh['models.provider'], '服务商')
  assert.equal(zh['models.model'], '模型')
  assert.equal(zh['models.custom'], '单独选择模型')
  assert.equal(zh['models.useDefault'], '使用默认模型')
  assert.equal(zh['protocol.short.independent'], '独立')
  assert.equal(zh['synthesis.on_demand'], '按需（用户点击才调用）')
  assert.equal(zh['synthesis.automatic'], '自动（审议结束后调用）')
  assert.equal(zh['cd.findings'], '代码问题')
  for (const key of ['settings.nav.common', 'settings.nav.models', 'settings.nav.personas', 'settings.nav.automation', 'settings.nav.appearance']) assert.ok(zh[key].startsWith('MAGI '), key)
  for (const key of ['models.provider', 'models.model', 'settings.common.title', 'settings.appearance.title']) assert.ok(!/\b(Provider|Model|Prompt|Enabled|On-demand|Automatic|Gateway)\b/.test(zh[key]), key)
})

test('3.3 i18n: en/ja dictionaries are complete and English has no accidental Chinese fallback', () => {
  const keys = Object.keys(locales['zh-CN']).sort()
  assert.deepEqual(Object.keys(locales.en).sort(), keys)
  assert.deepEqual(Object.keys(locales.ja).sort(), keys)
  for (const [key, value] of Object.entries(locales.en)) {
    if (typeof value === 'string' && !key.startsWith('language.')) assert.ok(!/[\u3400-\u9fff]/u.test(value), key)
  }
  for (const key of ['settings.nav.appearance', 'settings.nav.automation', 'automation.gatewayEnforce', 'appearance.scopeNote']) assert.ok(locales.ja[key] && locales.ja[key] !== locales.en[key], key)
})
