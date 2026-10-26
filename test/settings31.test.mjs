import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { Settings31 } from '../lib/settings31.js'
import { SettingsStore } from '../lib/settings-store.js'
import { normalizeConfig } from '../lib/config.js'
import { createApi, API_PATHS } from '../lib/api.js'

test('Settings31: revision, invalid schema, atomic failure, restart and legacy preservation', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'magi31-settings-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const config = normalizeConfig({ weights: { melchior: 2 }, historyLimit: 12 }).config
  const store = await new SettingsStore({ dir, config, ctx: {} }).init()
  await store.save({ unit: 'melchior', prompt: 'user owned core', revision: 0 })
  const old = await readFile(store.path)
  const p = await new Settings31({ dir, config }).init(); store.preferences31 = p
  assert.equal(p.snapshot().settings.basic.weights.melchior, 2)
  const s = p.snapshot().settings; s.basic.enabled = false
  await p.save({ revision: 0, settings: s })
  assert.equal(store.config().enabled, false)
  await assert.rejects(p.save({ revision: 0, settings: s }), e => e.status === 409)
  await assert.rejects(p.save({ revision: 1, settings: { ...s, basic: { ...s.basic, enabled: 'false' } } }), /boolean/)
  const path = p.doc.path; p.doc.path = join(dir, 'missing-dir', 'preferences.json')
  await assert.rejects(p.save({ revision: 1, settings: { ...s, basic: { ...s.basic, enabled: true } } }))
  assert.equal(p.snapshot().revision, 1); assert.equal(store.config().enabled, false)
  p.doc.path = path
  const restarted = await new Settings31({ dir, config }).init()
  assert.deepEqual(restarted.snapshot(), p.snapshot())
  assert.deepEqual(await readFile(store.path), old)
})

test('Settings31 HTTP: native host capability, authentication, CSRF and stale multi-browser writes', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'magi31-http-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const config = normalizeConfig({}).config, preferences = await new Settings31({ dir, config }).init()
  const ctx = { settings: { writable: true } }
  const api = createApi({ config, ctx, preferences, ledger: {}, authorize: req => req.headers.authorization === 'synthetic-operator' ? undefined : 401 })
  const server = createServer((req, res) => (api[Object.keys(API_PATHS).find(k => API_PATHS[k] === req.url)] ?? (() => { res.writeHead(404); res.end() }))(req, res))
  await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(() => new Promise(r => server.close(r)))
  const base = 'http://127.0.0.1:' + server.address().port
  const save = (body, headers = {}) => fetch(base + API_PATHS.settings, { method: 'PUT', headers: { authorization: 'synthetic-operator', origin: base, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
  assert.equal((await fetch(base + API_PATHS.settings)).status, 401)
  const body = { revision: 0, settings: preferences.snapshot().settings }
  assert.equal((await save(body, { origin: 'https://invalid.example' })).status, 403)
  assert.equal((await save(body, { 'content-type': 'text/plain' })).status, 415)
  ctx.settings.writable = false
  assert.equal((await save(body)).status, 403)
  ctx.settings.writable = true
  assert.equal((await save(body)).status, 200)
  assert.equal((await save(body)).status, 409)
})
