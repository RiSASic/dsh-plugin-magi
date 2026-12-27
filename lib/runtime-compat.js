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

export function connectionRejection(connection, req) {
  if (!connection?.admit) return 503
  const admission = connection.admit(req)
  return admission?.peer ? undefined : admission?.rejection ?? 403
}

export async function executeSingleTool(tools, { name, arguments: args, agent, signal, callId }) {
  const { results } = await tools.execute({
    calls: [{ type: 'tool-call', id: callId, name, arguments: JSON.stringify(args ?? {}) }],
    agent, signal,
  })
  const entry = results.find(item => item.callId === callId)
  if (!entry?.result) throw new Error('宿主工具未返回对应结果：' + name)
  return entry.result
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
  const hasConnectionAuth = typeof connection?.admit === 'function'
  const required = [
    ['tools.register', tools?.register], ['tools.get', tools?.get],
    ['llm.stream', llm?.stream],
    ...(web?[['webServer.register', webServer?.register],['connection.admit', hasConnectionAuth ? () => {} : undefined]]:[]),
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
