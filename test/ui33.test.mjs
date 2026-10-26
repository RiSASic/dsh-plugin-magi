import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { Settings31, defaultSettings31 } from '../lib/settings31.js'
import { normalizeConfig } from '../lib/config.js'
import { createApi, API_PATHS } from '../lib/api.js'

async function host(t, dir) {
  const config = normalizeConfig({ llmMode: 'stub' }).config
  const preferences = await new Settings31({ dir, config }).init()
  const ctx = { settings: { writable: true } }
  const api = createApi({ config, ctx, preferences, ledger: {}, authorize: req => req.headers.authorization === 'synthetic-operator' ? undefined : 401 })
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://127.0.0.1').pathname
    const key = Object.keys(API_PATHS).find(k => API_PATHS[k] === path)
    if (!key) { res.writeHead(404); res.end(); return }
    api[key](req, res)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const base = 'http://127.0.0.1:' + server.address().port
  const request = (path, options = {}) => fetch(base + path, {
    ...options,
    headers: { authorization: 'synthetic-operator', origin: base, ...(options.body ? { 'content-type': 'application/json' } : {}), ...(options.headers || {}) },
  })
  return { config, preferences, ctx, base, request, dir }
}

test('3.3 appearance: defaults, additive migration, validation and restart preservation', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'magi33-appearance-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const config = normalizeConfig({}).config
  assert.deepEqual(defaultSettings31(config).appearance, { mode: 'detail', terminalFont: 'auto', fontSize: 'medium', crtEffects: true })

  const old = defaultSettings31(config)
  delete old.appearance
  old.basic.enabled = false
  const fs = await import('node:fs/promises')
  await fs.writeFile(join(dir, 'preferences31.json'), JSON.stringify({ schemaVersion: 1, revision: 7, settings: old }))
  const migrated = await new Settings31({ dir, config }).init()
  assert.equal(migrated.snapshot().revision, 8)
  assert.equal(migrated.snapshot().settings.basic.enabled, false)
  assert.equal(migrated.snapshot().settings.appearance.mode, 'detail')
  assert.deepEqual((await new Settings31({ dir, config }).init()).snapshot(), migrated.snapshot())

  const invalid = structuredClone(migrated.snapshot().settings)
  invalid.appearance.mode = 'fullscreen'
  await assert.rejects(migrated.save({ revision: 8, settings: invalid }), /显示模式无效/)
  assert.equal((await new Settings31({ dir, config }).init()).snapshot().settings.appearance.mode, 'detail')
})

test('3.3 appearance HTTP: partial merge, revision conflict, presentation projection and font asset', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'magi33-appearance-http-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const { request, preferences } = await host(t, dir)
  let response = await request(API_PATHS.appearance)
  assert.equal(response.status, 200)
  const initial = await response.json()
  assert.equal(initial.appearance.mode, 'detail')
  const revision = preferences.snapshot().revision

  response = await request(API_PATHS.appearance, { method: 'PUT', body: JSON.stringify({ revision, appearance: { mode: 'terminal', fontSize: 'large' } }) })
  assert.equal(response.status, 200)
  const saved = await response.json()
  assert.equal(saved.appearance.mode, 'terminal')
  assert.equal(saved.appearance.fontSize, 'large')
  assert.equal(saved.appearance.terminalFont, 'auto')

  response = await request(API_PATHS.appearance, { method: 'PUT', body: JSON.stringify({ revision, appearance: { mode: 'detail' } }) })
  assert.equal(response.status, 409)

  response = await request(API_PATHS.settings + '?view=presentation')
  const presentation = await response.json()
  assert.equal(presentation.settings.appearance.mode, 'terminal')

  response = await request(API_PATHS.appearance, { method: 'PUT', body: JSON.stringify({ revision: saved.revision, appearance: { mode: 'invalid' } }) })
  assert.equal(response.status, 400)
  assert.equal(preferences.snapshot().settings.appearance.mode, 'terminal')

  response = await request(API_PATHS.appearance, { method: 'PUT', headers: { origin: 'https://invalid.example' }, body: JSON.stringify({ revision: saved.revision, appearance: { mode: 'detail' } }) })
  assert.equal(response.status, 403)

  response = await request(API_PATHS.font)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'font/woff2')
  const font = Buffer.from(await response.arrayBuffer())
  assert.equal(font.subarray(0, 4).toString('ascii'), 'wOF2')
  assert.ok(font.length > 100000)
})
