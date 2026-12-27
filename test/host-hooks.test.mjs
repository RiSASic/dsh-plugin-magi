import { executeSingleTool } from '../lib/runtime-compat.js'
import { nativeTools } from './native-tools.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
export function hostTools() {
  const ctx = new Context()
  ctx.provide('systemPrompt', { tools() {}, section() {}, getSectionOrder: () => 9000 })
  const tools = nativeTools(ctx)
  let executed = 0
  tools.register(defineTool({ name: 'sentinel_write', description: 'Test sentinel', parameters: { path: { type: 'string' } }, output: { schema: { type: 'json' } }, execute: () => ({ count: ++executed }) }))
  const execute = (name = 'sentinel_write', arguments_ = { path: '/sandbox/test' }, extra = {}) => executeSingleTool(tools, { name, arguments: arguments_, callId: 'test-' + Math.random(), signal: new AbortController().signal, ...extra })
  return { ctx, tools, execute, count: () => executed }
}
test('Stage A: actual DSH pre-execute denies real registered tool body', async () => {
  const f = hostTools()
  f.ctx.on('tools/pre-execute', async () => ({ kind: 'deny', reason: 'MAGI sentinel denial' }))
  const result = await f.execute()
  assert.equal(result.isError, true); assert.equal(f.count(), 0)
})
test('Stage A: monotonic guard survives a later waterfall force-allow', async () => {
  const f = hostTools()
  f.ctx.on('tools/pre-execute', async () => ({ kind: 'allow' }))
  f.tools.guard(() => 'MAGI final denial')
  const result = await f.execute()
  assert.equal(result.isError, true); assert.equal(f.count(), 0)
})
test('Stage A: native ask without approval/agent fails closed', async () => {
  const f = hostTools()
  f.ctx.on('tools/pre-execute', async () => ({ kind: 'ask', reason: 'requires operator' }))
  const result = await f.execute()
  assert.equal(result.isError, true); assert.equal(f.count(), 0)
})
