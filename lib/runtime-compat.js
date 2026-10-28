/** Structural checks complement the bounded version policy; they cannot prove future hook semantics. */
export function assertHostCapabilities(ctx,{web=true}={}) {
  const required = [
    ['tools.register', ctx?.tools?.register], ['tools.get', ctx?.tools?.get],
    ['llm.stream', ctx?.llm?.stream],
    ...(web?[['webServer.register',ctx?.webServer?.register],['connection.requestRejection',ctx?.connection?.requestRejection]]:[]),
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
