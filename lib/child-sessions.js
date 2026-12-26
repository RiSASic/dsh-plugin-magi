import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { hostService } from './runtime-compat.js'
import { withModelStream } from './routes.js'

// Only an explicitly trusted host path may change provider routing.
export async function projectSettings(path) {
  if (!path) return {}
  const raw = await readFile(path, 'utf8')
  if (raw.length > 8192) throw Error('MAGI project settings too large')
  const data = JSON.parse(raw)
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

export async function openSessions(ctx, job, options, enabled) {
  const ids = { independent: { ...job.decision?.childSessionIds?.independent }, peerReview: {} }
  const runtime = enabled && hostService(ctx, 'subagents')
  const tools = hostService(ctx, 'tools')
  const agents = hostService(ctx, 'agents')
  let parent = options.parent,
    owner
  const fallback = { ids, wrap: (base) => base, close: async () => {} }
  if (!runtime?.startActivation || !tools?.guard) return fallback
  if (!parent && job.sessionId) parent = agents?.get?.(job.sessionId)
  if (!parent && agents?.create) {
    const route = job.routes.find((r) => r.provider && r.model)
    if (!route) return fallback
    owner = await agents.create({
      sessionId: randomUUID(),
      agentOptions: { provider: route.provider, model: route.model },
      signal: options.signal,
    })
    parent = owner.agent
  }
  if (!parent) return fallback
  const active = new Set(),
    pending = new Set()
  let release
  try {
    release = tools.guard((exec) =>
      active.has(exec.agent?.session?.id) ? 'MAGI review is text-only' : undefined,
    )
  } catch (error) {
    await owner?.dispose()
    throw error
  }
  async function call(o, unit, phase) {
    const childId = randomUUID()
    active.add(childId)
    let activation, stopping
    const stop = () => {
      if (activation)
        stopping ??= Promise.resolve()
          .then(() => activation.dispose())
          .catch(() => {})
    }
    try {
      o.signal?.throwIfAborted()
      const text = o.messages
        .flatMap((m) =>
          typeof m.content === 'string' ? [m.content] : m.content.map((b) => b.text ?? ''),
        )
        .join('\n')
      // 0.2 nests the request, rc.4 reads flat fields. Both ignore extra
      // properties. Send one activation so a failed call can never be replayed.
      const request = {
        parent,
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
      }
      activation = await runtime.startActivation({
        provider: 'spawn',
        childId,
        delivery: 'caller',
        label: 'MAGI ' + job.key + ' ' + phase,
        signal: o.signal ?? new AbortController().signal,
        request,
        ...request,
      })
      ids[phase][unit] = activation.childId
      active.add(activation.childId)
      o.signal?.addEventListener('abort', stop, { once: true })
      o.signal?.throwIfAborted()
      const r = await activation.result
      if (r.stopReason !== 'completed') throw Error('MAGI child did not complete')
      return r.output
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('')
    } finally {
      o.signal?.removeEventListener('abort', stop)
      stop()
      await stopping
      active.delete(childId)
      active.delete(activation?.childId)
    }
  }
  return {
    ids,
    parentSessionId: parent.session.id,
    wrap: (base, unit, phase) =>
      withModelStream(base, async function* (o) {
        const task = call(o, unit, phase)
        pending.add(task)
        try {
          yield { type: 'text-delta', text: await task }
          yield { type: 'finish', reason: 'stop' }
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
