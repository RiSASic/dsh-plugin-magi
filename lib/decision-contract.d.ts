export type Unit = 'MELCHIOR-1' | 'BALTHASAR-2' | 'CASPER-3'
export type Mode = 'fast' | 'peer-review'
export interface DecisionRequest {
  question: string
  reference?: string
  context?: { goal?: string; constraints?: string[]; options?: string[] }
  criticality?: 'normal' | 'critical'
  mode?: Mode
}
export interface DecisionResult {
  schemaVersion: '1.0'
  decisionId: string
  reference?: string
  status: 'completed' | 'partial' | 'degraded'
  verdict: 'APPROVE' | 'REJECT' | 'VETO' | 'INCOMPLETE'
  mode: Mode
  confidence: number
  consensus: string[]
  disagreements: string[]
  blindSpots: string[]
  votes: {
    unit: Unit
    stance: 'approve' | 'reject' | 'unavailable'
    reason: string
    confidence: number
  }[]
  rankings: { unit: Unit; score: number; rank: number; critiques: string[] }[]
  childSessionIds: Record<'independent' | 'peerReview', Partial<Record<Unit, string>>>
  parentSessionId?: string
  tokens?: number
}
export interface MagiService {
  apiVersion: 1
  version: string
  readonly stub: boolean
  decide(
    request: DecisionRequest,
    options?: { signal?: AbortSignal; parent?: { readonly session: { readonly id: string } } },
  ): Promise<DecisionResult>
}
export function parseDecision(value: unknown): DecisionResult
export function parseRequest(value: unknown): DecisionRequest
