/** Synthetic adapters for a disposable DSH_HOME only. Never loaded in production. */
import { LlmAdapter } from '@deepseek-ai/dsh-llm'
export const name = 'magi-critique-runtime-fixture'
export const inject = ['llm', 'magi32', 'webServer', 'connection']
export function apply(ctx) {
  const calls = []
  const opinion = (stance = 'approve') => ({ stance, confidence: 0.7, reason: 'Synthetic public reasoning', key_factors: [], risks: [], caveats: '' })
  class Fixture extends LlmAdapter {
    async listModels() { return ['melchior', 'balthasar', 'casper'].map(id => ({ provider: 'magi-critique-fixture', id, name: id })) }
    async *stream(request) {
      calls.push({ phase: 'independent', model: request.model })
      yield { type: 'text-delta', text: JSON.stringify(opinion()) }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }
  ctx.effect(() => ctx.llm.registerAdapter(['magi-critique-fixture'], new Fixture()))
  ctx.magi32.deliberation.adapter = async ({ phase, unit, data, signal }) => {
    const scenario = data.question
    calls.push({ phase, unit, scenario })
    if (scenario.includes('model-failure') && phase === 'initial' && unit === 'CASPER-3') throw new Error('Synthetic initial failure')
    if (scenario.includes('revision-failure') && phase === 'revision') throw new Error('Synthetic revision failure')
    if (scenario.includes('cancellation') && phase === 'critique') await new Promise((resolve, reject) => {
      if (signal.aborted) reject(new Error('Synthetic cancellation'))
      else signal.addEventListener('abort', () => reject(new Error('Synthetic cancellation')), { once: true })
    })
    if (phase === 'initial') {
      const sourceIds = data.evidencePacket?.sources.slice(0, 1).map(s => s.sourceId) ?? []
      return { value: { ...opinion(unit === 'CASPER-3' ? 'reject' : 'approve'), claims: [{ claimId: unit + '-claim', issueKey: 'synthetic-order', kind: 'reasoning', statement: 'Synthetic order argument', position: unit === 'CASPER-3' ? 'no' : 'yes', sourceIds }] } }
    }
    if (phase === 'critique') {
      const target = data.claims[0]
      return { value: { questions: target ? [{ targetUnit: target.unit, claimId: target.claimId, question: 'Which assumption supports this ordering?', uncertainty: 'No external facts have been verified' }] : [] } }
    }
    return { value: { ...data.original.opinion, changeReason: 'Retain original position without new evidence', changeKind: 'no_change', basisClaimIds: [], basisSourceIds: [], unresolved: ['No external verification'] } }
  }
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/magi-test/stats', handler(req, res) {
    const rejection = ctx.connection.requestRejection(req)
    if (rejection !== undefined) { res.writeHead(rejection); res.end(); return }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ calls }))
  } }))
}
