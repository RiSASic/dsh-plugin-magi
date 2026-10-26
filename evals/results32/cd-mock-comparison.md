# MAGI evaluation eval-2318b9f7-22b1-4806-b986-b58653cf4096

Mode: **mock**. Offline synthetic outputs; not real model performance.

Case version: magi32-cd-fixtures-1.0.0

Status: completed

| Protocol | Rows | Failure rate | Contract validity | Mean latency ms | Tokens | Cost |
|---|---:|---:|---:|---:|---:|---:|
| single-melchior | 2 | 0 | 1 | 0 | unknown | unknown |
| triad | 2 | 0 | 1 | 0.16666666666666666 | unknown | unknown |
| selective_critique | 2 | 0 | 1 | 0.3333333333333333 | unknown | unknown |
| full_critique | 2 | 0 | 1 | 1.1666666666666667 | unknown | unknown |
| code-single | 4 | 0 | 1 | 0 | unknown | unknown |
| code-triad | 4 | 0 | 1 | 0 | unknown | unknown |
| code-critique | 4 | 0 | 1 | 0 | unknown | unknown |
| finding-verification | 4 | 0 | 1 | 0 | unknown | unknown |

## C/D fixture metrics

| Case | Protocol | Independently labelled fixture measurements |
|---|---|---|
| C-boundary-001 | single-melchior | {"decisionAccuracy":0,"viewChanges":0,"corrections":0,"unnecessaryChanges":0,"provenance":"authored fixture; scripted mock"} |
| C-boundary-001 | single-melchior | {"decisionAccuracy":0,"viewChanges":0,"corrections":0,"unnecessaryChanges":0,"provenance":"authored fixture; scripted mock"} |
| C-boundary-001 | triad | {"decisionAccuracy":0.3333333333333333,"viewChanges":0,"corrections":0,"unnecessaryChanges":0,"provenance":"authored-ground-truth; scripted mocks never imply model quality"} |
| C-boundary-001 | triad | {"decisionAccuracy":0.3333333333333333,"viewChanges":0,"corrections":0,"unnecessaryChanges":0,"provenance":"authored-ground-truth; scripted mocks never imply model quality"} |
| C-boundary-001 | selective_critique | {"decisionAccuracy":1,"viewChanges":2,"corrections":2,"unnecessaryChanges":0,"provenance":"authored-ground-truth; scripted mocks never imply model quality"} |
| C-boundary-001 | selective_critique | {"decisionAccuracy":1,"viewChanges":2,"corrections":2,"unnecessaryChanges":0,"provenance":"authored-ground-truth; scripted mocks never imply model quality"} |
| C-boundary-001 | full_critique | {"decisionAccuracy":1,"viewChanges":2,"corrections":2,"unnecessaryChanges":0,"provenance":"authored-ground-truth; scripted mocks never imply model quality"} |
| C-boundary-001 | full_critique | {"decisionAccuracy":1,"viewChanges":2,"corrections":2,"unnecessaryChanges":0,"provenance":"authored-ground-truth; scripted mocks never imply model quality"} |
| D-reduce-001 | code-single | {"truePositive":1,"falsePositive":0,"falseNegative":0,"errorDetectionRate":1,"falsePositiveRate":null,"falseNegativeRate":0,"findingDuplicateRate":0,"proposalDuplicateRate":0,"verificationAccuracy":null,"provenance":"planted authored fixture identities; not production defect rates"} |
| D-reduce-001 | code-single | {"truePositive":1,"falsePositive":0,"falseNegative":0,"errorDetectionRate":1,"falsePositiveRate":null,"falseNegativeRate":0,"findingDuplicateRate":0,"proposalDuplicateRate":0,"verificationAccuracy":null,"provenance":"planted authored fixture identities; not production defect rates"} |
| D-reduce-001 | code-triad | {"truePositive":1,"falsePositive":0,"falseNegative":0,"errorDetectionRate":1,"falsePositiveRate":null,"falseNegativeRate":0,"findingDuplicateRate":0,"proposalDuplicateRate":0.6666666666666667,"verificationAccuracy":null,"provenance":"planted authored fixture identities; not production defect rates"} |
| D-reduce-001 | code-triad | {"truePositive":1,"falsePositive":0,"falseNegative":0,"errorDetectionRate":1,"falsePositiveRate":null,"falseNegativeRate":0,"findingDuplicateRate":0,"proposalDuplicateRate":0.6666666666666667,"verificationAccuracy":null,"provenance":"planted authored fixture identities; not production defect rates"} |
| D-reduce-001 | code-critique | {"truePositive":1,"falsePositive":0,"falseNegative":0,"errorDetectionRate":1,"falsePositiveRate":null,"falseNegativeRate":0,"findingDuplicateRate":0,"proposalDuplicateRate":0.6666666666666667,"verificationAccuracy":null,"provenance":"planted authored fixture identities; not production defect rates"} |
| D-reduce-001 | code-critique | {"truePositive":1,"falsePositive":0,"falseNegative":0,"errorDetectionRate":1,"falsePositiveRate":null,"falseNegativeRate":0,"findingDuplicateRate":0,"proposalDuplicateRate":0.6666666666666667,"verificationAccuracy":null,"provenance":"planted authored fixture identities; not production defect rates"} |
| D-reduce-001 | finding-verification | {"truePositive":1,"falsePositive":0,"falseNegative":0,"errorDetectionRate":1,"falsePositiveRate":null,"falseNegativeRate":0,"findingDuplicateRate":0,"proposalDuplicateRate":0.6666666666666667,"verificationAccuracy":1,"provenance":"planted authored fixture identities; not production defect rates"} |
| D-reduce-001 | finding-verification | {"truePositive":1,"falsePositive":0,"falseNegative":0,"errorDetectionRate":1,"falsePositiveRate":null,"falseNegativeRate":0,"findingDuplicateRate":0,"proposalDuplicateRate":0.6666666666666667,"verificationAccuracy":1,"provenance":"planted authored fixture identities; not production defect rates"} |
| D-clean-001 | code-single | {"truePositive":0,"falsePositive":0,"falseNegative":0,"errorDetectionRate":null,"falsePositiveRate":0,"falseNegativeRate":null,"findingDuplicateRate":0,"proposalDuplicateRate":null,"verificationAccuracy":null,"provenance":"planted authored fixture identities; not production defect rates"} |
| D-clean-001 | code-single | {"truePositive":0,"falsePositive":0,"falseNegative":0,"errorDetectionRate":null,"falsePositiveRate":0,"falseNegativeRate":null,"findingDuplicateRate":0,"proposalDuplicateRate":null,"verificationAccuracy":null,"provenance":"planted authored fixture identities; not production defect rates"} |
| D-clean-001 | code-triad | {"truePositive":0,"falsePositive":0,"falseNegative":0,"errorDetectionRate":null,"falsePositiveRate":0,"falseNegativeRate":null,"findingDuplicateRate":0,"proposalDuplicateRate":null,"verificationAccuracy":null,"provenance":"planted authored fixture identities; not production defect rates"} |
| D-clean-001 | code-triad | {"truePositive":0,"falsePositive":0,"falseNegative":0,"errorDetectionRate":null,"falsePositiveRate":0,"falseNegativeRate":null,"findingDuplicateRate":0,"proposalDuplicateRate":null,"verificationAccuracy":null,"provenance":"planted authored fixture identities; not production defect rates"} |
| D-clean-001 | code-critique | {"truePositive":0,"falsePositive":0,"falseNegative":0,"errorDetectionRate":null,"falsePositiveRate":0,"falseNegativeRate":null,"findingDuplicateRate":0,"proposalDuplicateRate":null,"verificationAccuracy":null,"provenance":"planted authored fixture identities; not production defect rates"} |
| D-clean-001 | code-critique | {"truePositive":0,"falsePositive":0,"falseNegative":0,"errorDetectionRate":null,"falsePositiveRate":0,"falseNegativeRate":null,"findingDuplicateRate":0,"proposalDuplicateRate":null,"verificationAccuracy":null,"provenance":"planted authored fixture identities; not production defect rates"} |
| D-clean-001 | finding-verification | {"truePositive":0,"falsePositive":0,"falseNegative":0,"errorDetectionRate":null,"falsePositiveRate":0,"falseNegativeRate":null,"findingDuplicateRate":0,"proposalDuplicateRate":null,"verificationAccuracy":null,"provenance":"planted authored fixture identities; not production defect rates"} |
| D-clean-001 | finding-verification | {"truePositive":0,"falsePositive":0,"falseNegative":0,"errorDetectionRate":null,"falsePositiveRate":0,"falseNegativeRate":null,"findingDuplicateRate":0,"proposalDuplicateRate":null,"verificationAccuracy":null,"provenance":"planted authored fixture identities; not production defect rates"} |

Scripted mocks are mechanism tests, never evidence of real model quality.

## Limitations

- Offline mode uses explicitly scripted responses with planted errors; it tests protocol plumbing, not model performance.
- C/D fixture cases are separate from the unchanged 3.1 five-scene baseline.
- Reference labels and planted-rule identities are scoring data, never sent to live models.
- Agreement, confidence and vote changes are not correctness; metrics below use authored fixture ground truth.
- No real-model quality advantage claim. Vendor model revisions and sampling equality may be unavailable.
- C/D runs are sequential across cases; within-task live calls use a semaphore no larger than configured concurrency.

Confidence is subjective, not a probability of correctness. Majority approval is not accuracy. See JSON export for frozen routes, evidence, output hashes, metrics provenance and independent review status.
