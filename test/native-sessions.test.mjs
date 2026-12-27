import test from 'node:test'
import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import { LlmAdapter } from '@deepseek-ai/dsh-llm'
import {
  mountAgentLoopTestDependencies,
  mountAgentLoopTestHarness,
} from '@deepseek-ai/dsh-agent-loop-testkit'
import { SubagentRuntime } from '@deepseek-ai/dsh-subagent'
import * as spawn from '@deepseek-ai/dsh-subagent-spawn-in-process'
import { openSessions } from '../lib/child-sessions.js'

test('DSH 0.4 owns the parent and six in-process child sessions', { timeout: 15000 }, async (t) => {
  const ctx = new Context()
  t.after(() => ctx.fiber.dispose())
  await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
  await mountAgentLoopTestHarness(ctx)
  await ctx.plugin(SubagentRuntime)
  await ctx.plugin(spawn)
  const route = { provider: 'fixture', model: 'offline' }
  class Adapter extends LlmAdapter {
    async listModels() {
      return [{ id: 'offline', name: 'offline' }]
    }
    async *stream() {
      yield { type: 'text-delta', index: 0, text: '{"ok":true}' }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }
  ctx.llm.registerAdapter(['fixture'], new Adapter())
  const signal = AbortSignal.any([ctx.fiber.signal, AbortSignal.timeout(10000)])
  const sessions = await openSessions(ctx, { key: 'fixture', routes: [route] }, { signal }, true)
  try {
    assert.ok(sessions.parentSessionId)
    for (const phase of ['independent', 'peerReview']) {
      await Promise.all(
        ['a', 'b', 'c'].map(async (unit) => {
          const child = sessions.wrap(ctx, unit, phase)
          const chunks = await Array.fromAsync(
            child.llm.stream({
              ...route,
              signal,
              messages: [{ role: 'user', content: 'offline' }],
            }),
          )
          assert.deepEqual(JSON.parse(chunks[0].text), { ok: true })
        }),
      )
    }
    assert.equal(new Set(Object.values(sessions.ids).flatMap(Object.values)).size, 6)
  } finally {
    await sessions.close()
  }
  assert.equal(ctx.agents.get(sessions.parentSessionId), undefined)
})
