/** Structural checks complement the bounded version policy; they cannot prove future hook semantics. */
const toolExecuteModes = new WeakMap()

export function connectionRejection(connection, req) {
  if (typeof connection?.admit === 'function') {
    const admission = connection.admit(req)
    if (!admission) return 403
    if (Object.hasOwn(admission, 'rejection') && admission.rejection !== undefined) {
      if (typeof admission.rejection === 'number') return admission.rejection
      if (typeof admission.rejection?.status === 'number') return admission.rejection.status
      return 403
    }
    return undefined
  }
  if (typeof connection?.requestRejection === 'function') return connection.requestRejection(req)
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

  const cached = toolExecuteModes.get(tools)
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
    if (signal?.aborted) throw error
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
  const hasConnectionAuth = typeof ctx?.connection?.admit === 'function' || typeof ctx?.connection?.requestRejection === 'function'
  const required = [
    ['tools.register', ctx?.tools?.register], ['tools.get', ctx?.tools?.get],
    ['llm.stream', ctx?.llm?.stream],
    ...(web?[['webServer.register',ctx?.webServer?.register],['connection.admit|requestRejection', hasConnectionAuth ? () => {} : undefined]]:[]),
    ['context.on', ctx?.on], ['context.effect', ctx?.effect],
  ]
  const missing = required.filter(([, value]) => typeof value !== 'function').map(([name]) => name)
  if (missing.length) throw new Error('MAGI 宿主接口不兼容，缺少：' + missing.join(', ') + '。请保留本地数据并运行隔离兼容性检查。')
}
export function gatewayCapabilities(ctx) {
  let approval
  try { approval = ctx?.get?.('approval') } catch { /* optional until enforcement is requested */ }
  const missing = [
    ['tools.get', ctx?.tools?.get], ['tools.guard', ctx?.tools?.guard],
    ['context.on', ctx?.on], ['approval.request', approval?.request],
  ].filter(([, value]) => typeof value !== 'function').map(([name]) => name)
  return { supported: missing.length === 0, missing }
}
