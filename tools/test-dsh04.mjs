/** Offline composition smoke test. Pass a built Yinkai checkout as the first argument. */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import {
  mountAgentLoopTestDependencies,
  mountAgentLoopTestHarness,
} from '@deepseek-ai/dsh-agent-loop-testkit'
import { LlmAdapter } from '@deepseek-ai/dsh-llm'
import { SubagentRuntime } from '@deepseek-ai/dsh-subagent'
import * as spawn from '@deepseek-ai/dsh-subagent-spawn-in-process'
import * as core from '../core-entry.js'

const yinkai = pathToFileURL(resolve(process.argv[2], 'dist/index.js'))
const plugin = await import(yinkai)
const { magiBridge } = await import(new URL('./adapters/dsh/magi-bridge.js', yinkai))
for (const mode of ['magi', 'yinkai', 'both']) {
  const dir = await mkdtemp(join(tmpdir(), 'dsh04-'))
  const ctx = new Context()
  try {
    await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
    await mountAgentLoopTestHarness(ctx)
    await ctx.plugin(SubagentRuntime)
    await ctx.plugin(spawn)
    const routes = new Set()
    ctx.provide('settings', { documentPath: join(dir, 'patch.yml'), writable: true })
    ctx.provide('webServer', {
      register({ path }) {
        routes.add(path)
        return () => routes.delete(path)
      },
    })
    ctx.provide('connection', { admit: () => ({ rejection: 401 }) })
    ctx.provide('connection:authentication', {})
    const route = { provider: 'fixture', model: 'offline' }
    ctx.provide('agentDefaultModel', { currentSelection: () => route })
    const started = Promise.withResolvers()
    let pending = 0
    let block = false
    class Adapter extends LlmAdapter {
      async listModels() {
        return [{ id: 'offline', name: 'offline' }]
      }
      async *stream({ messages, signal }) {
        if (block && (mode === 'magi' || JSON.stringify(messages).includes('匿名评审'))) {
          if (++pending === 3) started.resolve()
          try {
            signal.throwIfAborted()
            await new Promise((resolve) =>
              signal.addEventListener('abort', resolve, { once: true }),
            )
          } finally {
            --pending
          }
          signal.throwIfAborted()
        }
        yield {
          type: 'text-delta',
          index: 0,
          text: JSON.stringify({
            stance: 'approve',
            confidence: 0.9,
            reason: '公开测试',
            key_factors: [],
            risks: [],
            caveats: '',
          }),
        }
        yield { type: 'finish', reason: { kind: 'stop' } }
      }
    }
    ctx.llm.registerAdapter(['fixture'], new Adapter())
    if (mode !== 'magi') {
      await ctx.plugin(plugin, { dataDir: join(dir, 'yinkai') })
      assert.ok(routes.has('/yinkai/api'))
      assert.ok(ctx.tools.get('yinkai_workbench_info'))
    }
    const bridge = magiBridge(ctx, () => ({ enabled: true }))
    assert.equal(bridge.detect().available, false)
    if (mode !== 'yinkai') {
      const fiber = await ctx.plugin(core, {
        dataDir: join(dir, 'settings'),
        ledgerDir: join(dir, 'ledger'),
        llmMode: 'live',
        ...route,
      })
      assert.ok(ctx.tools.get('magi_vote'))
      for (const name of ['bridge', 'synthesis', 'code-review', 'ui']) {
        await ctx.plugin(await import('../components/' + name + '/index.js'))
      }
      assert.equal(ctx.magiCore.components().length, 5)
      assert.ok(bridge.detect().available)
      const vote = await bridge.vote('公开测试议案', 'demo', AbortSignal.timeout(10000))
      assert.equal(vote?.opinions.length, 3)
      assert.equal(Object.keys(vote.childSessionIds.independent).length, 3)
      {
        block = true
        const user = new AbortController()
        const cancel = AbortSignal.timeout(10000)
        const decision = ctx.magi.decide(
          { question: '离线互评取消测试', mode: 'peer-review' },
          { signal: AbortSignal.any([user.signal, cancel]) },
        )
        const rejected = assert.rejects(decision)
        await Promise.race([started.promise, decision])
        if (mode === 'both') await fiber.dispose()
        else user.abort()
        await rejected
        assert.equal(cancel.aborted, false)
        assert.equal(pending, 0)
        assert.equal(ctx.agents.list().length, 0)
        assert.equal(bridge.detect().available, mode === 'magi')
      }
    }
    console.log(mode, 'OK')
  } finally {
    await ctx.fiber.dispose()
    await rm(dir, { recursive: true, force: true })
  }
}
