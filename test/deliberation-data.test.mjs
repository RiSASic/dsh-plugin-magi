import test from 'node:test'
import assert from 'node:assert/strict'
import { publicClaimInput, disagreementInput, revisionQuestionInput, revisionOpinionInput } from '../lib/deliberation-data.js'

test('model data minimization retains substantive claims and evidence references without modifying the audit record', () => {
  const claim = { claimId: 'C1', unit: 'CASPER-3', issueKey: 'group-for-detector', kind: 'risk', statement: 'Synthetic public risk statement', position: 'yes', sourceIds: ['S1'], evidenceClaimIds: ['E1'], riskLevel: 'high' }
  const before = structuredClone(claim), compact = publicClaimInput(claim)
  for (const k of ['claimId', 'unit', 'kind', 'statement', 'position', 'sourceIds', 'evidenceClaimIds', 'riskLevel']) assert.deepEqual(compact[k], claim[k])
  assert.equal(Object.hasOwn(compact, 'issueKey'), false)
  assert.equal(Object.hasOwn(publicClaimInput(claim, false), 'unit'), false)
  assert.deepEqual(claim, before)
  assert.ok(Buffer.byteLength(JSON.stringify(compact)) < Buffer.byteLength(JSON.stringify(claim)))
})
test('frozen-evidence discussion keeps reference bindings and verification limitations', () => {
  const item = { disagreementId: 'DG-1', kind: 'evidence', claimIds: ['C1'], units: ['CASPER-3'], sourceIds: ['S1'], conflict: true, actionable: true, basis: 'frozen-evidence-status', supportStatus: 'conflicting', limitation: 'Not a proof of truth', detectorVersion: 'detector' }
  const compact = disagreementInput(item, true)
  for (const k of ['disagreementId', 'kind', 'claimIds', 'units', 'sourceIds', 'conflict', 'actionable', 'basis', 'supportStatus', 'limitation']) assert.deepEqual(compact[k], item[k])
  assert.deepEqual(disagreementInput(item, false), { kind: item.kind, claimIds: item.claimIds })
  assert.equal(item.detectorVersion, 'detector')
})
test('revision inputs retain the entire original opinion and question except redundant role identities', () => {
  const opinion = { unit: 'MELCHIOR-1', stance: 'approve', confidence: .7, reason: 'Original reasoning', risks: ['risk'], key_factors: ['factor'], caveats: 'check' }
  const { unit, ...substance } = opinion
  assert.deepEqual(revisionOpinionInput(opinion), substance)
  const q = { targetUnit: unit, fromUnit: 'CASPER-3', claimId: 'C1', sourceIds: ['S1'], question: 'Inspect this assumption?', uncertainty: 'Unknown boundary' }
  assert.deepEqual(revisionQuestionInput(q), { claimId: q.claimId, sourceIds: q.sourceIds, question: q.question, uncertainty: q.uncertainty })
  assert.equal(q.fromUnit, 'CASPER-3')
})
