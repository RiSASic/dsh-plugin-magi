import { nativeTools } from './native-tools.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { hostEvidenceCollectors } from '../lib/evidence-host.js'

test('Host evidence: original Agent, native tool guards and real read location metadata are preserved', async t => {
  const ctx = new Context(); t.after(() => ctx.fiber.dispose())
  ctx.provide('systemPrompt', { tools() {}, section() {}, getSectionOrder: () => 1000 })
  const tools = nativeTools(ctx), agent = { ctx }, seen = []
  tools.register(defineTool({ name: 'read', parameters: { file_path: { type: 'string', required: true }, offset: { type: 'number' }, limit: { type: 'number' } },
    output: { schema: { type: 'json' }, render: () => [{ type: 'text', text: 'original material' }], presentationMeta: () => ({ path: '/synthetic/work/file.js', totalLines: 3, lines: [{ number: 2, text: 'original material' }] }) },
    execute: (_args, exec) => { seen.push(exec); return {} },
  }))
  const collector = hostEvidenceCollectors(ctx).workspace, request = { sourceType: 'workspace', filePath: 'file.js', offset: 2, limit: 1 }, signal = new AbortController().signal
  await assert.rejects(collector(request, { signal }), /没有已授权/)
  const sources = await collector(request, { exec: { agent, signal }, signal })
  assert.equal(seen.length, 1); assert.equal(seen[0].agent, agent)
  assert.equal(sources[0].content, 'original material'); assert.equal(sources[0].locator, '/synthetic/work/file.js#L2-L2')
  const off = ctx.on('tools/pre-execute', exec => exec.name === 'read' ? { kind: 'deny', reason: 'native read denied' } : undefined)
  await assert.rejects(collector(request, { exec: { agent, signal }, signal }), /宿主拒绝/)
  assert.equal(seen.length, 1, 'native denial must prevent underlying reader execution'); off()
  await assert.rejects(collector({ ...request, shell: 'cat secret' }, { exec: { agent }, signal }), /未知|不允许|字段/)
})
