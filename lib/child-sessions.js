// @ts-check
import { randomUUID } from 'node:crypto'
import { isAbsolute } from 'node:path'
import { hostService } from './runtime-compat.js'
import { withModelStream } from './routes.js'

/**
 * @typedef {import('@deepseek-ai/cordis').Context} Context
 * @typedef {import('@deepseek-ai/dsh-session').SessionId} SessionId
 * @typedef {import('@deepseek-ai/dsh-agent').Agent} Agent
 * @typedef {import('@deepseek-ai/dsh-agent').AgentOptions} Route
 * @typedef {import('@deepseek-ai/dsh-subagent').SubagentActivation} Activation
 * @typedef {import('./decision-contract.js').DecisionResult['childSessionIds']} ChildIds
 * @typedef {{parent?:Agent,sessionId?:SessionId,signal?:AbortSignal}} Options
 * @typedef {import('@deepseek-ai/dsh-workspace').WorkspaceRegistry} Registry
 */

/**
 * Only an explicitly trusted host path may change provider routing.
 * @param {string | undefined} path
 * @param {Context} ctx
 * @param {Options} [options]
 */
export async function projectSettings(path, ctx, { parent, sessionId, signal } = {}) {
  if (!path) return {}
  const scope = parent?.ctx ?? ctx
  const fs = hostService(scope, 'fs')
  if (!fs) throw Error('MAGI project settings require the host filesystem')
  let cwd
  if (!isAbsolute(path)) {
    /** @type {Registry | undefined} */
    const registry = hostService(ctx, 'workspaceRegistry')
    const id = parent?.session?.id ?? sessionId
    const workspace = id && registry?.resolveBySession(id)
    if (!registry || !workspace) throw Error('MAGI relative project settings require a workspace')
    cwd = registry.environments.mainDirectory(workspace.defaultEnvironmentId)
  }
  const target = await fs.resolve(path, { cwd, signal })
  const raw = await fs.readText(target, signal)
  if (raw.length > 8192) throw Error('MAGI project settings too large')
  const data = JSON.parse(raw)
  /** @param {unknown} v */
  const valid = (v) => v && typeof v === 'object' && !Array.isArray(v)
  if (
    !valid(data) ||
    Object.keys(data).some((k) => !['mode', 'models'].includes(k)) ||
    (data.mode !== undefined && !['fast', 'peer-review'].includes(data.mode)) ||
    (data.models !== undefined && !valid(data.models))
  )
    throw Error('Invalid MAGI project settings')
  for (const [k, r] of Object.entries(data.models ?? {})) {
    if (
      !['melchior', 'balthasar', 'casper'].includes(k) ||
      !valid(r) ||
      Object.keys(r).some((key) => !['provider', 'model'].includes(key)) ||
      ![r.provider, r.model].every((v) => typeof v === 'string' && /^[^\s]{1,200}$/.test(v))
    )
      throw Error('Invalid MAGI project route')
  }
  return data
}

/**
 * @param {Context} ctx
 * @param {{key:string,sessionId?:SessionId,routes:Route[],decision?:{childSessionIds?:ChildIds}}} job
 * @param {Options} options
 * @param {boolean} enabled
 */
export async function openSessions(ctx, job, options, enabled) {
  /** @type {ChildIds} */
  const ids = { independent: { ...job.decision?.childSessionIds?.independent }, peerReview: {} }
  /** @type {Context['subagents'] | undefined} */
  const runtime = enabled ? hostService(ctx, 'subagents') : undefined
  /** @type {import('@deepseek-ai/dsh-tools').ToolRuntime | undefined} */
  const tools = hostService(ctx, 'tools')
  /** @type {Context['agents'] | undefined} */
  const agents = hostService(ctx, 'agents')
  let parent = options.parent
  /** @type {import('@deepseek-ai/dsh-agent').AgentHandle | undefined} */
  let owner
  const fallback = { ids, wrap: /** @param {unknown} base */ (base) => base, close: async () => {} }
  if (!runtime?.startActivation || !tools?.guard) return fallback
  if (!parent && job.sessionId) parent = agents?.get?.(job.sessionId)
  if (!parent && agents?.create) {
    const route = job.routes.find((r) => r.provider && r.model)
    if (!route) return fallback
    owner = await agents.create({
      agentOptions: { provider: route.provider, model: route.model },
      signal: options.signal,
    })
    parent = owner.agent
  }
  if (!parent) return fallback
  const start = runtime.startActivation.bind(runtime)
  const caller = parent
  const active = new Set()
  /** @type {Set<Promise<string>>} */
  const pending = new Set()
  let release
  try {
    release = tools.guard((exec) =>
      active.has(exec.agent?.session?.id) ? 'MAGI review is text-only' : undefined,
    )
  } catch (error) {
    await owner?.dispose()
    throw error
  }
  /**
   * @typedef {Route & {signal?:AbortSignal,system?:string,messages:{content:string|{text?:string}[]}[]}} Input
   * @typedef {import('./decision-contract.js').Unit} Unit
   * @param {Input} o
   * @param {Unit} unit
   * @param {keyof ChildIds} phase
   */
  async function call(o, unit, phase) {
    const childId = /** @type {SessionId} */ (randomUUID())
    active.add(childId)
    const signal = AbortSignal.any([options.signal, o.signal].filter((s) => s !== undefined))
    /** @type {Activation | undefined} */
    let activation
    /** @type {Promise<void> | undefined} */
    let stopping
    const stop = () => {
      const current = activation
      if (current)
        stopping ??= Promise.resolve()
          .then(() => current.dispose())
          .catch((error) => ctx.logger?.warn?.('MAGI child disposal failed', error))
    }
    try {
      signal.throwIfAborted()
      const text = o.messages
        .flatMap((m) =>
          typeof m.content === 'string' ? [m.content] : m.content.map((b) => b.text ?? ''),
        )
        .join('\n')
      activation = await start({
        provider: 'spawn',
        childId,
        delivery: 'caller',
        label: 'MAGI ' + job.key + ' ' + phase,
        signal,
        parent: caller,
        agentOptions: {
          provider: o.provider,
          model: o.model,
          ...(o.reasoningEffort ? { reasoningEffort: o.reasoningEffort } : {}),
        },
        prompt: [
          {
            type: 'text',
            text: [o.system, '只输出要求的 JSON。禁止工具调用、委派和身份披露。', text].join('\n'),
          },
        ],
      })
      ids[phase][unit] = activation.childId
      active.add(activation.childId)
      signal.addEventListener('abort', stop, { once: true })
      // Attach the result handler even when cancellation raced publication.
      if (signal.aborted) stop()
      const r = await activation.result
      signal.throwIfAborted()
      if (r.stopReason !== 'completed') throw Error('MAGI child did not complete')
      return r.output
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('')
    } finally {
      signal.removeEventListener('abort', stop)
      stop()
      await stopping
      active.delete(childId)
      active.delete(activation?.childId)
    }
  }
  return {
    ids,
    parentSessionId: parent.session.id,
    /** @param {unknown} base @param {Unit} unit @param {keyof ChildIds} phase */
    wrap: (base, unit, phase) =>
      withModelStream(base, async function* (/** @type {Input} */ o) {
        const task = call(o, unit, phase)
        pending.add(task)
        try {
          yield { type: 'text-delta', index: 0, text: await task }
          yield { type: 'finish', reason: { kind: 'stop' } }
        } finally {
          pending.delete(task)
        }
      }),
    async close() {
      await Promise.allSettled([...pending])
      try {
        release()
      } finally {
        await owner?.dispose()
      }
    },
  }
}
