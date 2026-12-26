// @ts-check
import { parseDecision, parseRequest } from './decision-contract.js'

/**
 * @typedef {import('./decision-contract.js').DecisionResult} Decision
 * @param {{runVote:(input:object,options:object)=>Promise<{decision:unknown}>}} runner
 * @param {{config:()=>{llmMode:string}}} store
 * @param {string} version
 * @param {AbortSignal} shutdown
 * @returns {import('./decision-contract.js').MagiService}
 */
export function decisionService(runner, store, version, shutdown) {
  return {
    version,
    apiVersion: 1,
    get stub() {
      return store.config().llmMode === 'stub'
    },
    async decide(input, { signal, parent } = {}) {
      const q = parseRequest(input)
      const cancel = signal ? AbortSignal.any([signal, shutdown]) : shutdown
      cancel.throwIfAborted()
      const result = await runner.runVote(
        {
          question: q.question,
          criticality: q.criticality,
          context: q.context ? JSON.stringify(q.context) : undefined,
          reference: q.reference,
          protocol: 'independent',
          mode: q.mode,
        },
        { parent, sessionId: parent?.session?.id, signal: cancel },
      )
      cancel.throwIfAborted()
      return structuredClone(parseDecision(result.decision))
    },
  }
}
/**
 * @typedef {Decision['votes'][number] & {error?:string,degraded?:boolean,key_factors?:string[],risks?:string[],tokens?:{totalTokens?:number}}} Opinion
 * @param {{key:string,reference?:string,opinions:Opinion[],unanimity:boolean,confidenceAvg:number,verdict:Decision['verdict']}} result
 * @param {{rankings:Decision['rankings'],blindSpots:string[],tokens?:number}|undefined} review
 * @param {Decision['childSessionIds']} ids
 * @param {Decision['mode']} mode
 * @param {string|undefined} parentSessionId
 * @returns {Decision}
 */
export function decisionCard(result, review, ids, mode, parentSessionId) {
  const votes = result.opinions.map((o) => ({
    unit: o.unit,
    stance: o.error || o.degraded ? 'unavailable' : o.stance,
    confidence: o.error || o.degraded ? 0 : o.confidence,
    reason: o.reason || '未获得有效意见',
  }))
  const valid = votes.filter((v) => v.stance !== 'unavailable')
  /** @param {'key_factors'|'risks'} key */
  const common = (key) =>
    [...new Set(result.opinions.flatMap((o) => o[key] ?? []))]
      .filter(
        (s) => typeof s === 'string' && s.trim() && result.opinions.every((o) => o[key]?.includes(s)),
      )
      .map((s) => s.slice(0, 500))
  const consensus = common('key_factors')
  if (result.unanimity) consensus.unshift('三票一致 · ' + result.verdict)
  const disagreements =
    new Set(valid.map((v) => v.stance)).size > 1 ? valid.map((v) => v.stance + ' · ' + v.reason) : []
  const complete = valid.length === 3
  const isolated =
    Object.keys(ids.independent).length === 3 &&
    (mode === 'fast' || Object.keys(ids.peerReview).length === 3)
  const known = result.opinions.every((o) => Number.isSafeInteger(o.tokens?.totalTokens))
  return parseDecision({
    schemaVersion: '1.0',
    decisionId: result.key,
    reference: result.reference,
    mode,
    status: !complete
      ? 'partial'
      : !isolated || (mode === 'peer-review' && !review)
        ? 'degraded'
        : 'completed',
    verdict: result.verdict,
    confidence: complete ? result.confidenceAvg : 0,
    consensus,
    disagreements,
    blindSpots: [...new Set([...common('risks'), ...(review?.blindSpots ?? [])])].slice(0, 16),
    votes,
    rankings: review?.rankings ?? [],
    childSessionIds: structuredClone(ids),
    parentSessionId,
    ...(known && (mode === 'fast' || Number.isSafeInteger(review?.tokens))
      ? { tokens: result.opinions.reduce((n, o) => n + (o.tokens?.totalTokens ?? 0), review?.tokens ?? 0) }
      : {}),
  })
}
