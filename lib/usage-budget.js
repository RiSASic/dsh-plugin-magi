/** Business usage is separate from EvalRunner. Counters contain no prompts or source text. */
import { DocumentStore } from './v3-state.js'
const blocked = message => Object.assign(new Error(message), { code: 'MAGI_BUDGET' })
const empty = () => ({ reservedCalls: 0, reservedTokens: 0, observedTokens: 0, unknownUsage: 0 })
export class UsageBudget {
  constructor({ dir, limits = () => ({}) }) {
    this.limits = limits
    this.doc = new DocumentStore(dir, 'business-usage.json', { schemaVersion: 1, revision: 0, buckets: {}, units: {} }, s => {
      if (s.schemaVersion !== 1 || !Number.isSafeInteger(s.revision)) throw new Error('用量记录版本无效')
      for (const value of [...Object.values(s.buckets), ...Object.values(s.units)]) for (const k of Object.keys(empty())) if (!Number.isSafeInteger(value[k]) || value[k] < 0) throw new Error('用量计数损坏')
    })
  }
  async init() { await this.doc.init(); return this }
  snapshot() { return { ...this.doc.snapshot(), timezone: 'UTC', cost: null, costStatus: 'trusted-pricing-unavailable', reservation: 'conservative UTF-8 byte estimate; excess retained; provider overhead may differ' } }
  async reserve(options, unit) {
    const limits = structuredClone(this.limits()), now = new Date().toISOString(), day = 'day:' + now.slice(0, 10), month = 'month:' + now.slice(0, 7)
    if (limits.dailyMaxCost !== null && limits.dailyMaxCost !== undefined || limits.monthlyMaxCost !== null && limits.monthlyMaxCost !== undefined) throw blocked('未配置可信价格，无法保证日/月费用上限，业务模型调用已拒绝')
    const tokens = Buffer.byteLength(JSON.stringify({ system: options.system, messages: options.messages }), 'utf8') * 4 + (options.maxTokens ?? 0)
    await this.doc.update(undefined, s => {
      const d = s.buckets[day] ?? empty(), m = s.buckets[month] ?? empty()
      for (const [prefix, bucket] of [['daily', d], ['monthly', m]]) {
        const calls = limits[prefix + 'MaxCalls'], maxTokens = limits[prefix + 'MaxTokens']
        if (calls != null && bucket.reservedCalls + 1 > calls || maxTokens != null && bucket.reservedTokens + tokens > maxTokens) throw blocked('MAGI ' + prefix + ' 业务调用/Token预算已用尽')
      }
      for (const key of [day, month]) { const bucket = s.buckets[key] ??= empty(); bucket.reservedCalls++; bucket.reservedTokens += tokens }
      const bucket = s.units[unit] ??= empty(); bucket.reservedCalls++; bucket.reservedTokens += tokens
    })
    return { day, month, unit, tokens }
  }
  async settle(reservation, usage) {
    const total = usage?.totalTokens, known = Number.isSafeInteger(total) && total >= 0
    await this.doc.update(undefined, s => {
      for (const bucket of [s.buckets[reservation.day], s.buckets[reservation.month], s.units[reservation.unit]]) {
        if (known) { bucket.observedTokens += total; bucket.reservedTokens += Math.max(0, total - reservation.tokens) }
        else bucket.unknownUsage++
      }
    })
  }
  context(ctx, unit) {
    const owner = this, llm = {
      async *stream(options) {
        if (options.signal?.aborted) throw new Error('aborted')
        const reservation = await owner.reserve(options, unit)
        let usage
        try {
          if (options.signal?.aborted) throw new Error('aborted')
          for await (const chunk of ctx.llm.stream(options)) {
            if (chunk.type === 'usage') usage = chunk.usage
            yield chunk
          }
        } finally { await owner.settle(reservation, usage) }
      },
    }
    for (const method of ['listProviders', 'listModels', 'resolveModelInfo']) if (typeof ctx.llm[method] === 'function') llm[method] = ctx.llm[method].bind(ctx.llm)
    return { llm }
  }
}
