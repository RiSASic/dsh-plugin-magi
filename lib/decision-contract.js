const units = ['MELCHIOR-1', 'BALTHASAR-2', 'CASPER-3']
const text = (v, n = 1000) => typeof v === 'string' && v.trim().length > 0 && v.length <= n
const list = (v) => Array.isArray(v) && v.length <= 16 && v.every((s) => text(s))
const score = (v) => Number.isFinite(v) && v >= 0 && v <= 1
const mode = (v) => ['fast', 'peer-review'].includes(v)
const record = (v) => v && typeof v === 'object' && !Array.isArray(v)
function check(ok) {
  if (!ok) throw new TypeError('Invalid MAGI decision contract v1')
}
export function parseRequest(v) {
  check(record(v) && text(v.question, 2000))
  check(
    Object.keys(v).every((k) => ['question', 'reference', 'context', 'mode', 'criticality'].includes(k)),
  )
  check(v.reference === undefined || text(v.reference, 160))
  check(v.mode === undefined || mode(v.mode))
  check(v.criticality === undefined || ['normal', 'critical'].includes(v.criticality))
  const c = v.context
  if (c !== undefined) {
    check(record(c) && Object.keys(c).every((k) => ['goal', 'constraints', 'options'].includes(k)))
    check(c.goal === undefined || text(c.goal))
    for (const a of [c.constraints, c.options]) check(a === undefined || (list(a) && a.length <= 6))
  }
  return v
}
export function parseDecision(v) {
  check(
    record(v) &&
      v.schemaVersion === '1.0' &&
      text(v.decisionId, 160) &&
      mode(v.mode) &&
      score(v.confidence),
  )
  check(
    ['completed', 'partial', 'degraded'].includes(v.status) &&
      ['APPROVE', 'REJECT', 'VETO', 'INCOMPLETE'].includes(v.verdict),
  )
  check([v.consensus, v.disagreements, v.blindSpots].every(list))
  for (const a of [v.votes, v.rankings]) {
    check(
      Array.isArray(a) &&
        a.every((x) => record(x) && units.includes(x.unit)) &&
        new Set(a.map((x) => x.unit)).size === a.length,
    )
  }
  check(
    v.votes.length === 3 &&
      v.votes.every(
        (x) =>
          ['approve', 'reject', 'unavailable'].includes(x.stance) &&
          text(x.reason) &&
          score(x.confidence),
      ),
  )
  check((v.verdict === 'INCOMPLETE') === v.votes.some((x) => x.stance === 'unavailable'))
  check(
    v.rankings.length === 0 ||
      (v.mode === 'peer-review' &&
        v.rankings.length === 3 &&
        v.rankings.every((x, i) => score(x.score) && x.rank === i + 1 && list(x.critiques))),
  )
  check(record(v.childSessionIds))
  const ids = []
  for (const key of ['independent', 'peerReview']) {
    const m = v.childSessionIds[key]
    check(record(m) && Object.entries(m).every(([k, id]) => units.includes(k) && text(id, 160)))
    ids.push(...Object.values(m))
  }
  check(new Set(ids).size === ids.length)
  check(v.mode !== 'fast' || Object.keys(v.childSessionIds.peerReview).length === 0)
  check((v.status === 'partial') === (v.verdict === 'INCOMPLETE'))
  if (v.status === 'completed') {
    check(ids.length === (v.mode === 'fast' ? 3 : 6))
    check(v.rankings.length === (v.mode === 'fast' ? 0 : 3))
  }
  for (const x of [v.reference, v.parentSessionId]) check(x === undefined || text(x, 160))
  check(v.tokens === undefined || (Number.isSafeInteger(v.tokens) && v.tokens >= 0))
  return v
}
