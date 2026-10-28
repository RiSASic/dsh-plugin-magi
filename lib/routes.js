/** Only public DSH LLM APIs. Catalog is advisory; empty/unavailable catalogs allow manual IDs. */
export const UNIT_KEYS = Object.freeze(['melchior', 'balthasar', 'casper'])
export const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
export function fields(value, allowed, label) {
  if (!plain(value) || Object.keys(value).some((k) => !allowed.includes(k))) throw new Error(`${label} 包含非法字段或不是对象`)
}
export function id(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.length > 256 || /[\s\x00-\x1f\x7f]/.test(value)) throw new Error(`${label} 必须是 1–256 字符的有效 ID`)
  return value
}
export function validateRoute(route) {
  fields(route, ['mode', 'provider', 'model', 'reasoningEffort', 'maxTokens'], 'route')
  if (!['legacy', 'default', 'fixed'].includes(route.mode)) throw new Error('mode 必须是 legacy、default 或 fixed')
  const out = { mode: route.mode }
  if (route.mode === 'fixed') {
    out.provider = id(route.provider, 'Provider'); out.model = id(route.model, 'Model')
  } else if (route.provider !== undefined || route.model !== undefined) throw new Error('继承模式不能指定 Provider/Model；请切换 fixed')
  if (route.reasoningEffort !== undefined) out.reasoningEffort = id(route.reasoningEffort, 'reasoningEffort')
  // 可选：该模型单次调用的输出上限（不同 Provider 各自支持的 maxTokens 参数）；不填用全局 config.maxTokens。
  if (route.maxTokens !== undefined) {
    if (!Number.isSafeInteger(route.maxTokens) || route.maxTokens < 64 || route.maxTokens > 32_000) throw new Error('maxTokens 必须是 64–32000 的整数')
    out.maxTokens = route.maxTokens
  }
  return out
}
export function validateRoutes(routes) {
  fields(routes, UNIT_KEYS, 'unitRoutes')
  return Object.fromEntries(Object.entries(routes).map(([key, route]) => [key, validateRoute(route)]))
}
export function defaultRoute(ctx) {
  let selection
  try { selection = ctx?.agentDefaultModel?.currentSelection?.() ?? ctx?.get?.('agentDefaultModel')?.currentSelection?.() } catch { /* unresolved below */ }
  return selection?.provider && selection?.model
    ? { provider: id(selection.provider, '默认 Provider'), model: id(selection.model, '默认 Model'), source: 'session-default', ...(selection.reasoningEffort ? { reasoningEffort: selection.reasoningEffort } : {}) }
    : { source: 'unresolved' }
}
export function routeFor(config, key, fallback) {
  const setting = validateRoute(config.unitRoutes?.[key] ?? { mode: 'legacy' })
  let route
  if (setting.mode === 'fixed') route = { provider: setting.provider, model: setting.model, source: 'unit-fixed' }
  else if (setting.mode === 'legacy' && (config.provider || config.model)) {
    if (!config.provider || !config.model) throw new Error('旧全局 Provider/Model 必须成对填写')
    route = { provider: id(config.provider, '全局 Provider'), model: id(config.model, '全局 Model'), source: 'config' }
  } else route = { ...fallback }
  if (setting.reasoningEffort) route.reasoningEffort = setting.reasoningEffort
  if (setting.maxTokens) route.maxTokens = setting.maxTokens
  return route
}
export async function checkRoute(ctx, route) {
  if (!route.provider || !route.model) throw new Error('无法确定 provider/model，请选择 DSH 默认模型或完整填写固定路由')
  const llm = ctx?.llm
  if (typeof llm?.listProviders === 'function') {
    if (!(await llm.listProviders()).some((p) => p.id === route.provider)) throw new Error(`Provider 未注册：${route.provider}`)
  }
  if (typeof llm?.listModels === 'function') {
    let models
    try { models = await llm.listModels(route.provider) } catch { /* manual fallback; exact resolver/stream still validates */ }
    if (models?.length && !models.some((m) => m.id === route.model)) throw new Error(`Model 不在 Provider 的可用目录中：${route.provider}/${route.model}`)
  }
  let info
  if (typeof llm?.resolveModelInfo === 'function') info = await llm.resolveModelInfo(route.provider, route.model)
  if (route.reasoningEffort && !info?.reasoning?.efforts?.some((e) => e.id === route.reasoningEffort)) throw Object.assign(new Error(`目标模型不支持推理参数：${route.reasoningEffort}`),{code:'UNSUPPORTED_CAPABILITY',modelStatus:'unsupported_capability'})
  return route
}
export async function modelCatalog(ctx) {
  if (typeof ctx?.llm?.listProviders !== 'function') return { providers: [], manual: true, warning: '宿主没有可靠模型目录，请手动填写 ID' }
  const providers = await Promise.all((await ctx.llm.listProviders()).map(async (p) => {
    try {
      const models = await ctx.llm.listModels(p.id)
      return { id: p.id, name: p.name ?? p.id, models: await Promise.all(models.map(async (m) => {
        let info
        try { info = await ctx.llm.resolveModelInfo?.(p.id, m.id) } catch { /* optional metadata */ }
        return { id: m.id, name: m.name, efforts: (info?.reasoning?.efforts ?? []).map((e) => ({ id: e.id, name: e.name })) }
      })) }
    } catch { return { id: p.id, name: p.name ?? p.id, models: [], warning: '目录不可用，可手动填写 Model ID' } }
  }))
  return { providers, manual: providers.length === 0, ...(providers.length === 0 ? { warning: '宿主未注册任何 Provider，请先检查 DSH 模型设置' } : {}) }
}

/** Preserve public model-directory methods while wrapping only transport. */
export function withModelStream(ctx, stream) {
  const llm={stream}
  for(const method of ['listProviders','listModels','resolveModelInfo']) if(typeof ctx.llm[method]==='function') llm[method]=ctx.llm[method].bind(ctx.llm)
  return {llm}
}
/** Provider-disclosed caps can only tighten a configured output ceiling. Missing metadata is unknown. */
export async function modelOutputLimit(ctx,route,requested) {
  try {
    const model=(await ctx.llm.listModels?.(route.provider))?.find(m=>m.id===route.model)
    if(Number.isSafeInteger(model?.maxTokens)&&model.maxTokens>0)return Math.min(requested,model.maxTokens)
  } catch { /* Optional catalog must not replace a usable transport. */ }
  return requested
}
