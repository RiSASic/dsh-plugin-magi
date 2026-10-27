/** Public model inputs exclude bookkeeping duplicated in the durable trace.
 * Statements, positions, evidence references and substantive questions stay exact.
 */
export function publicClaimInput(claim, includeUnit = true) {
  return {
    claimId: claim.claimId,
    ...(includeUnit ? { unit: claim.unit } : {}),
    kind: claim.kind, statement: claim.statement, position: claim.position,
    sourceIds: claim.sourceIds,
    ...(claim.evidenceClaimIds?.length ? { evidenceClaimIds: claim.evidenceClaimIds } : {}),
    ...(claim.riskLevel ? { riskLevel: claim.riskLevel } : {}),
  }
}
export function disagreementInput(item, withEvidence = true) {
  // Argument-only critics already receive the exact referenced public claims.
  // Classifier bookkeeping remains in the trace; it is not additional evidence.
  if (!withEvidence) return { kind: item.kind, claimIds: item.claimIds }
  const { disagreementId, kind, claimIds, units, sourceIds, conflict, actionable, basis, supportStatus, limitation } = item
  return { disagreementId, kind, claimIds, units, sourceIds, conflict, actionable, basis, ...(supportStatus ? { supportStatus } : {}), ...(limitation ? { limitation } : {}) }
}
export function revisionQuestionInput(item) {
  const { claimId, sourceIds, question, uncertainty } = item
  return { claimId, sourceIds, question, uncertainty }
}
export function revisionOpinionInput(opinion) {
  const { unit, ...substance } = opinion
  return substance
}
