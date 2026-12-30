import { Readable } from 'node:stream'
import assert from 'node:assert/strict'
import { boot } from '@deepseek-ai/dsh-app-boot'
import { LlmAdapter } from '@deepseek-ai/dsh-llm'
import { parse } from 'yaml'
import { readFileSync, writeFileSync } from 'node:fs'
// Run in a disposable folder with the packaged plugins and host peers linked.
assert.equal(process.env.HOME, process.cwd() + '/home')
assert.equal(process.env.DSH_HOME, process.cwd() + '/home/.dsh')
const mode = process.argv[2] || 'a'
const rows = (name) =>
  parse(
    readFileSync('node_modules/' + name + '/cordis.patch.yml', 'utf8').replace(/!!js .*/g, 'false'),
  ).flatMap((x) => x.insert ?? [])
const include =
  'timer llm session typert typert-loader agent session-persistence-jsonl session-data-persisted working-directory session-projection storage storage-json storage-domain subagent subagent-spawn-in-process tools tool-registry-native system-prompt agent-loop'.split(
    ' ',
  )
const list = rows('@deepseek-ai/dsh-base').filter((x) => include.includes(x.id))
if (mode.includes('a')) list.push(...rows('dsh-plugin-magi-suite'))
if (mode.includes('b')) list.push(...rows('dsh-yinkai-decision'))
list.unshift({ id: 'connection', name: '@deepseek-ai/dsh-client-connection' })
list.push({ id: 'fs', name: '@deepseek-ai/dsh-fs-local' })
for (const r of list) if (r.config?.root === false) r.config.root = process.cwd() + '/home/' + r.id
const path = process.cwd() + '/cordis.yml'
writeFileSync(path, JSON.stringify(list))
const routes = []
const ctx = await boot('sandbox', path, [], (c) => {
  c.provide('settings', { documentPath: path, writable: true })
  c.provide('webServer', {
    host: '127.0.0.1',
    register: (r) => {
      routes.push(r)
      return () => {}
    },
  })
  c.provide('agentDefaultModel', { currentSelection: () => ({ provider: 'fixture', model: 'test' }) })
})
try {
  assert.equal(!!ctx.get('magi'), mode.includes('a'))
  assert.equal(!!ctx.get('tools').get('yinkai_create_session'), mode.includes('b'))
  if (mode.includes('a')) assert.equal(new Set(ctx.get('magiCore').components().map(x => x.name)).size, 4)
  console.log(
    'SERVICES',
    ...['llm', 'tools', 'magi', 'subagents', 'agents'].map((k) => k + ':' + !!ctx.get(k)),
    routes.length,
  )
  class Local extends LlmAdapter {
    async listModels() {
      return [{ id: 'test', name: 'test' }]
    }
    async *stream(o) {
      assert.ok(!JSON.stringify(o.messages).includes('private-test'))
      const review = JSON.stringify(o.messages).includes('匿名评审')
      const value =
        !o.sessionId && !o.purpose?.startsWith('magi')
          ? {
              standardizedText: '设备试用',
              diffNotes: '金额',
              tier: 'L1',
              nominees: ['systemic', 'historical'],
              goal: '设备选择',
              constraints: '控制成本',
              type: 'SINGLE',
              candidates: ['试用'],
              research: [],
              needsResearch: false,
              angle: '成本',
              keyDoubt: '质量',
              openQuestion: '价格',
            }
          : review
            ? {
                reviews: ['A', 'B'].map((id) => ({ id, score: 0.9, critique: '来源' })),
                blindSpots: ['时间'],
              }
            : { stance: 'approve', confidence: 0.9, reason: '可行' }
      const text = JSON.stringify(value)
      yield { type: 'text-delta', index: 0, text }
      yield { type: 'block-end', index: 0, block: { type: 'text', text } }
      yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 20, totalTokens: 30 } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }
  ctx.get('llm').registerAdapter(['fixture'], new Local())
  if (mode.includes('a')) {
    const card = await ctx.get('magi').decide({ question: '是否测试', mode: 'peer-review' })
    assert.equal(card.status, 'completed')
    assert.equal(new Set(Object.values(card.childSessionIds).flatMap((m) => Object.values(m))).size, 6)
    assert.equal(card.rankings.length, 3)
    console.log('NATIVE', card.status, card.rankings.length, JSON.stringify(card.childSessionIds))
  }
  if (mode.includes('b')) {
    const route = routes.find((x) => x.path === '/yinkai/api')
    async function api(path, body) {
      const req = Object.assign(Readable.from(body ? [JSON.stringify(body)] : []), {
        headers: { host: '127.0.0.1', 'content-type': 'application/json' },
        method: body ? 'POST' : 'GET',
        url: '/yinkai/api/' + path,
      })
      let value, status
      await route.handler(req, {
        setHeader() {},
        writeHead(code) {
          status = code
        },
        end(s) {
          value = JSON.parse(s)
        },
      })
      if (status >= 400) throw Error(path + ' ' + JSON.stringify(value))
      return value
    }
    await assert.rejects(api('settings'), /未获宿主授权/)
    console.log('UNAUTH denied')
    ctx.get('connection:authentication').register({
      authenticate: () => ({ signal: new AbortController().signal }),
    })
    const settings = await api('settings')
    console.log('DETECTED', settings.magi)
    assert.equal(settings.magi.available, mode.includes('a'))
    const { id } = await api('sessions', {
      tier: 'L1',
      fastTrack: false,
      skipClarify: true,
      objectiveFacts: '设备',
      valueConstraints: '预算',
      chairpersonSeal: 'private-test',
      useMock: false,
      researchMode: 'off',
    })
    const path = 'sessions/' + id
    console.log('CREATED', (await api(path)).status)
    await api(path + '/confirm', { action: 'approve' })
    const state = await api(path)
    console.log('ENTRY', state.status, state.canConsult)
    assert.equal(state.status, 'ENTRY')
    assert.equal(state.canConsult, mode.includes('a'))
    if (mode.includes('a')) {
      await api(path + '/magi', { question: '是否试用' })
      const saved = (await api(path)).magi[0]
      console.log('LINKED', saved.status, saved.key, saved.childSessionIds)
      assert.equal(saved.status, 'completed')
      assert.equal(saved.reference, id)
      assert.equal(Object.keys(saved.childSessionIds.independent).length, 3)
    }
  }
} finally {
  await ctx.fiber.dispose()
}
