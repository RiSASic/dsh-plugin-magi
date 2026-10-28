/** Additive contract: legacy opinions/tally/verdict and persistence.recorded remain readable. */
export function applyResultState(result) {
  const valid = (result.opinions ?? []).filter(o => !o.error && !o.degraded && ['approve','reject'].includes(o.stance))
  result.coreStatus = valid.length === 3 ? 'complete' : valid.length ? 'partial' : 'failed'
  result.persistenceStatus = result.persistence?.status === 'recorded' ? 'saved' : 'unsaved'
  const safetyDegraded = ['policy','usage'].some(k => result.enhancements?.[k]?.status === 'degraded')
  result.authorizationEligible = result.coreStatus === 'complete' && result.deliberationComplete !== false && result.persistenceStatus === 'saved' && !result.cancelled && !safetyDegraded
  result.authorizationStatus = result.authorizationEligible ? 'eligible' : 'denied'
  result.executionAuthorized = false
  return result
}
