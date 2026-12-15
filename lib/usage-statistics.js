/** Historical business-usage counters are diagnostics only. Never gate transport. */
import { withModelStream } from './routes.js'
import { DocumentStore } from './v3-state.js'
import { hostService } from './runtime-compat.js'
const empty = () => ({ reservedCalls: 0, observedTokens: 0, unknownUsage: 0 })
export class UsageStatistics {
  constructor({ dir }) {
    this.doc = new DocumentStore(dir, 'business-usage.json', { schemaVersion: 1, revision: 0, buckets: {}, units: {} }, s => {
      if (s.schemaVersion !== 1 || !Number.isSafeInteger(s.revision)) throw new Error('用量记录版本无效')
      for (const value of [...Object.values(s.buckets), ...Object.values(s.units)]) for (const k of Object.keys(empty())) if (!Number.isSafeInteger(value[k]) || value[k] < 0) throw new Error('用量计数损坏')
    })
  }
  async init() { try { await this.doc.init() } catch (error) { this.storageError = error }; return this }
  snapshot() { const state=this.doc.snapshot(); const legacy={status:'inactive',buckets:{},units:{}}; for(const kind of ['buckets','units'])for(const [key,bucket]of Object.entries(state[kind]))if('reservedTokens' in bucket){legacy[kind][key]={reservedTokens:bucket.reservedTokens};delete bucket.reservedTokens}; return { ...state, legacy, timezone: 'UTC', accountingStatus: this.storageError || this.accountingDegraded ? 'degraded' : 'available', cost: null, costStatus: 'unknown', diagnosticOnly: true } }
  async observe(unit, usage) {
    if (this.storageError) throw this.storageError
    const now = new Date().toISOString(), day = 'day:' + now.slice(0, 10), month = 'month:' + now.slice(0, 7)
    await this.doc.update(undefined, s => {
      const buckets = [s.buckets[day] ??= empty(), s.buckets[month] ??= empty(), s.units[unit] ??= empty()]
      for (const bucket of buckets) {
        bucket.reservedCalls++ // legacy counter name; counts attempted streams, never reserves resources
        if (Number.isSafeInteger(usage?.totalTokens) && usage.totalTokens >= 0) bucket.observedTokens += usage.totalTokens
        else bucket.unknownUsage++
      }
    })
  }
  context(ctx, unit, onDegraded = () => {}) {
    const owner = this
    return withModelStream(ctx, async function* (options) {
      if (options.signal?.aborted) throw Object.assign(new Error('cancelled'), {code:'CANCELLED'})
      const hostLlm=hostService(ctx,'llm')
      if(typeof hostLlm?.stream!=='function')throw Object.assign(new Error('宿主模型服务不可用'),{code:'MODEL_UNAVAILABLE'})
      let usage
      try {
        for await (const chunk of hostLlm.stream(options)) {
          if (chunk.type === 'usage') usage = chunk.usage
          yield chunk
        }
      } finally {
        try { await owner.observe(unit, usage) }
        catch (error) { owner.accountingDegraded = true; onDegraded(error) }
      }
    })
  }
}
// Read/import compatibility for source integrations; limits arguments are deliberately ignored.
export { UsageStatistics as UsageBudget }
