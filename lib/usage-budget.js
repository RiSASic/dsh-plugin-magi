/** Business usage is separate from EvalRunner. Counters contain no prompts or source text. */
import { withModelStream } from './routes.js'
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
  async init() { try { await this.doc.init() } catch (error) { this.storageError = error }; return this }
  snapshot() { return { ...this.doc.snapshot(), timezone: 'UTC', accountingStatus: this.storageError || this.accountingDegraded ? 'degraded' : 'available', cost: null, costStatus: 'trusted-pricing-unavailable', reservation: 'conservative UTF-8 byte estimate; excess retained; provider overhead may differ' } }
  async reserve(options, unit) {
    if (this.storageError) throw this.storageError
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
  context(ctx, unit, onDegraded = () => {}) {
    const owner = this, llm = {
      async *stream(options) {
        if (options.signal?.aborted) throw new Error('aborted')
        let reservation
        try { reservation = await owner.reserve(options, unit) }
        catch (error) {
          if (error.code === 'MAGI_BUDGET') throw error
          // Constraints remain mandatory even when their durable counters fail.
          if (Object.values(owner.limits()).some(value => value !== null && value !== undefined)) throw blocked('预算记录不可用，不能可靠执行用户设定的硬上限')
          owner.accountingDegraded=true
          onDegraded(error)
        }
        let usage
        try {
          if (options.signal?.aborted) throw new Error('aborted')
          for await (const chunk of ctx.llm.stream(options)) {
            if (chunk.type === 'usage') usage = chunk.usage
            yield chunk
          }
        } finally {
          if (reservation) try { await owner.settle(reservation, usage) } catch (error) { owner.accountingDegraded=true; onDegraded(error) }
        }
      },
    }
    return withModelStream(ctx, llm.stream)
  }
}
