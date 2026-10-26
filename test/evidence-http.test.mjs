import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { EvidenceBroker } from '../lib/evidence-broker.js'
import { createApi } from '../lib/api.js'

test('证据HTTP：缺失404、非法ID400、认证拒绝、只读能力、导出已保存包', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'magi-evidence-http-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const settings = { enabled: true, allowedSourceTypes: ['user_text'], ttlMs: 86400000 }
  const broker = await new EvidenceBroker({ dir, settings: () => settings }).init()
  const api = createApi({ evidenceBroker: broker, preferences: { snapshot: () => ({ settings: { evidence: settings } }) }, ctx: { settings: { writable: false } }, authorize: req => req.headers.authorization === 'synthetic-test' ? undefined : 401 })
  const server = createServer(api.evidence)
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  t.after(() => new Promise(r => server.close(r)))
  const base = 'http://127.0.0.1:' + server.address().port
  const get = query => fetch(base + '/magi/api/evidence' + query, { headers: { authorization: 'synthetic-test' } })
  assert.equal((await fetch(base + '/magi/api/evidence')).status, 401)
  const missing = await get('?id=ev-00000000-0000-0000-0000-000000000000')
  assert.equal(missing.status, 404)
  assert.deepEqual(await missing.json(), { error: '证据包不存在' })
  const malformed = await get('?id=../../secret')
  assert.equal(malformed.status, 400)
  assert.ok(!(await malformed.text()).includes(dir))
  const capabilities = await get('')
  assert.equal(capabilities.status, 200)
  assert.equal((await capabilities.json()).autonomousRetrieval, false)
  const packet = await broker.createEvidencePacket({ sources: [{ content: 'Synthetic user material' }] })
  const exported = await get('?id=' + packet.packetId)
  assert.equal(exported.status, 200)
  assert.equal((await exported.json()).sha256, packet.sha256)
  const write = await fetch(base + '/magi/api/evidence', { method: 'POST', headers: { authorization: 'synthetic-test', origin: base, 'content-type': 'application/json' }, body: '{}' })
  assert.equal(write.status, 403)
})
