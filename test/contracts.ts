import {
  parseRequest,
  parseDecision,
  type MagiService,
  type DecisionResult,
} from '../lib/decision-contract.js'
export async function checkContract(service: MagiService, signal: AbortSignal): Promise<DecisionResult> {
  const request = parseRequest({ question: 'Proceed?', mode: 'fast' })
  const result = parseDecision(await service.decide(request, { signal }))
  return result
}
