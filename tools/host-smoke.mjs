/** HTTP/SSE validation against an ISOLATED DSH profile. May change that profile's MAGI settings. */
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const args = process.argv.slice(2)
const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback
const base = option('--base', 'http://127.0.0.1:18870')
if (!args.includes('--log')) throw new Error('Supply --log <private-host-startup.log> from an isolated validation profile')
const log = await readFile(option('--log'), 'utf8')
const loginUrl = log.match(/http:\/\/[^\s]+\?token=[^\s]+/)?.[0]
assert.ok(loginUrl && new URL(loginUrl).origin === base)
const login = await fetch(loginUrl, { redirect: 'manual' })
const cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')
const request = async (path, method = 'GET', body) => {
  const response = await fetch(base + '/magi/api/' + path, { method, headers: { cookie, origin: base, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })
  const data = await response.json()
  if (!response.ok) throw new Error(response.status + ' ' + JSON.stringify(data))
  return data
}
const config = await request('config')
if (config.config.llmMode === 'live' && !args.includes('--allow-live')) throw new Error('Live calls require --allow-live; use an isolated stub profile first')
if (args.includes('--routes')) {
  const routes = JSON.parse(await readFile(option('--routes'), 'utf8'))
  let revision = config.revision
  for (const unit of ['melchior', 'balthasar', 'casper']) {
    if (routes[unit]) revision = (await request('config', 'PUT', { unit, route: routes[unit], revision })).revision
  }
}
const events = await fetch(base + '/magi/api/events', { headers: { cookie } })
const reader = events.body.getReader()
let handle
try {
  handle = await request('vote', 'POST', { question: '给示例项目的函数补充准确的中文注释是否合适？只需给出简短理由。', criticality: 'normal', label: 'MAGI 实机最小验收' })
  let data = '', result, error; const opinions = []
  while (!result && !error) {
    const frame = await reader.read(); if (frame.done) break
    data += new TextDecoder().decode(frame.value)
    let cut
    while ((cut = data.indexOf('\n\n')) >= 0) {
      const part = data.slice(0, cut); data = data.slice(cut + 2)
      if (!part.startsWith('data: ')) continue
      const event = JSON.parse(part.slice(6))
      if (event.id !== handle.id) continue
      if (event.type === 'unit-done') opinions.push(event.opinion)
      if (event.type === 'verdict') result = event.result
      if (event.type === 'error') error = event.message
    }
  }
  const recordResponse = await fetch(base + '/magi/api/result?id=' + handle.id, { headers: { cookie } })
  if (result) assert.equal((await recordResponse.json()).key, result.key)
  else assert.equal(recordResponse.status, 404)
  const report = {
    mode: config.config.llmMode, id: handle.id, verdict: result?.verdict, error, elapsedMs: result?.elapsedMs,
    settingsRevision: result?.settingsRevision, opinions: (result?.opinions ?? opinions).map(o => ({ unit: o.unit, provider: o.provider, model: o.model, route: o.route, attempts: o.attempts, degraded: o.degraded ?? false, error: o.error, tokens: o.tokens, stance: o.stance, personaSha256: o.personaSha256 })),
    historyVerified: !!result, resultStatus: recordResponse.status, sseVerified: true,
  }
  console.log(JSON.stringify(report, null, 2))
  if (args.includes('--out')) await writeFile(option('--out'), JSON.stringify(report, null, 2) + '\n')
  if (error || !result) process.exitCode = 1
} finally { await reader.cancel() }
