/** Structural checks complement the bounded version policy; they cannot prove future hook semantics. */
const toolExecuteModes = new WeakMap()

/**
 * Read a host service without requiring it in the plugin's Cordis `inject`.
 *
 * Cordis 4.2 proxies the context and throws
 * `cannot get property "<name>" without inject` for an undeclared service, so
 * optional/defensive reads must go through `ctx.get(name)` (which never
 * triggers that check). Plain test contexts without `get` keep working through
 * a guarded property read.
 */
export function hostService(ctx, name) {
  try {
    const value = ctx?.[name]
    if (value !== undefined) return value
  } catch { /* Cordis strict access: fall through to ctx.get */ }
  if (typeof ctx?.get === 'function') {
    try { return ctx.get(name) } catch { /* optional service unavailable */ }
  }
  return undefined
}

/**
 * Cordis wraps service values in a tracking proxy that resolves nested service
 * reads against the *calling* fiber. `connection.admit()` reads its
 * `connection.authentication` sub-service, which DSH 0.3.0 provides but 0.2.x
 * does not; declaring it required would make the 0.2.x build wait forever.
 * Call the underlying service instance (the same symbol DSH itself uses)
 * so authentication runs under the connection plugin's own inject scope.
 */
const CORDIS_ORIGINAL = Symbol.for('cordis.original')
function serviceTarget(value) {
  try { return value?.[CORDIS_ORIGINAL] ?? value } catch { return value }
}

export function connectionRejection(connection, req) {
  const target = serviceTarget(connection)
  if (typeof target?.admit === 'function') {
    const admission = target.admit(req)
    if (!admission) return 403
    if (Object.hasOwn(admission, 'rejection') && admission.rejection !== undefined) {
      if (typeof admission.rejection === 'number') return admission.rejection
      if (typeof admission.rejection?.status === 'number') return admission.rejection.status
      return 403
    }
    return undefined
  }
  if (typeof target?.requestRejection === 'function') return target.requestRejection(req)
  return 503
}

function unwrapBatchResult(batch, callId, name) {
  const entry = batch.results.find((item) => item?.callId === callId) ?? batch.results[0]
  if (!entry || !entry.result) throw new Error(`宿主工具 ${name} 批量执行未返回结果`)
  return entry.result
}

function isBatchResult(value) {
  return value !== null && typeof value === 'object' && Array.isArray(value.results)
}

export async function executeSingleTool(tools, { name, arguments: args, agent, signal, callId }) {
  if (typeof tools?.execute !== 'function') throw new Error('宿主 tools.execute 不可用')
  const runBatch = async () => {
    const serializedArgs = typeof args === 'string' ? args : JSON.stringify(args ?? {})
    const batch = await tools.execute({
      calls: [{ type: 'tool-call', id: callId, name, arguments: serializedArgs }],
      agent,
      signal,
    })
    return batch
  }
  const runSingle = () => tools.execute({ name, arguments: args, agent, signal, callId })

  // Public scheduling API in 0.2. Probe only unknown tool registries.
  const cached = toolExecuteModes.get(tools) ?? (typeof tools.executionMode === 'function' && typeof tools.checkGuards !== 'function' ? 'single' : undefined)
  if (cached === 'batch') {
    const batch = await runBatch()
    return isBatchResult(batch) ? unwrapBatchResult(batch, callId, name) : batch
  }
  if (cached === 'single') return await runSingle()

  try {
    const batch = await runBatch()
    if (isBatchResult(batch)) {
      toolExecuteModes.set(tools, 'batch')
      return unwrapBatchResult(batch, callId, name)
    }
    if (batch && typeof batch === 'object' && typeof batch.isError === 'boolean' && !batch.isError) {
      toolExecuteModes.set(tools, 'single')
      return batch
    }
  } catch (error) {
    // Only fall back on signature/contract mismatch; propagate cancellation immediately.
    if (signal?.aborted || !(error instanceof TypeError) || !/missing name|name is required|undefined.*name/i.test(error.message)) throw error
  }
  const single = await runSingle()
  if (isBatchResult(single)) {
    toolExecuteModes.set(tools, 'batch')
    return unwrapBatchResult(single, callId, name)
  }
  toolExecuteModes.set(tools, 'single')
  return single
}

export function safeEmit(ctx, event, ...args) {
  try {
    ctx?.emit?.(event, ...args)
  } catch (error) {
    ctx?.logger?.warn?.(`[magi] emit ${event} failed:`, error)
  }
}

export function assertHostCapabilities(ctx,{web=true}={}) {
  const tools = hostService(ctx, 'tools')
  const llm = hostService(ctx, 'llm')
  const connection = web ? hostService(ctx, 'connection') : undefined
  const webServer = web ? hostService(ctx, 'webServer') : undefined
  const hasConnectionAuth = typeof connection?.admit === 'function' || typeof connection?.requestRejection === 'function'
  const required = [
    ['tools.register', tools?.register], ['tools.get', tools?.get],
    ['llm.stream', llm?.stream],
    ...(web?[['webServer.register', webServer?.register],['connection.admit|requestRejection', hasConnectionAuth ? () => {} : undefined]]:[]),
    ['context.on', ctx?.on], ['context.effect', ctx?.effect],
  ]
  const missing = required.filter(([, value]) => typeof value !== 'function').map(([name]) => name)
  if (missing.length) throw new Error('MAGI 宿主接口不兼容，缺少：' + missing.join(', ') + '。请保留本地数据并运行隔离兼容性检查。')
}
export function gatewayCapabilities(ctx) {
  const approval = hostService(ctx, 'approval')
  const tools = hostService(ctx, 'tools')
  const missing = [
    ['tools.get', tools?.get], ['tools.guard', tools?.guard],
    ['context.on', ctx?.on], ['approval.request', approval?.request],
  ].filter(([, value]) => typeof value !== 'function').map(([name]) => name)
  return { supported: missing.length === 0, missing }
}
