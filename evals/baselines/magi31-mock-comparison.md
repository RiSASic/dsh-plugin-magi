# MAGI evaluation eval-a1a7c27d-eb8e-4524-8625-ae8b937eee75

Mode: **mock**. Offline synthetic outputs; not real model performance.

Case version: magi31-cases-1.0.0

Status: completed

| Protocol | Rows | Failure rate | Contract validity | Mean latency ms | Tokens | Cost |
|---|---:|---:|---:|---:|---:|---:|
| single-melchior | 10 | 0 | 1 | 0.1 | unknown | unknown |
| single-balthasar | 10 | 0 | 1 | 0.1 | unknown | unknown |
| single-casper | 10 | 0 | 1 | 0.3 | unknown | unknown |
| triad | 10 | 0 | 1 | 0.1 | unknown | unknown |
| triad-evidence | 10 | 0 | 1 | 0.03333333333333333 | unknown | unknown |

## Limitations

- Five authored synthetic cases; insufficient for model or protocol superiority claims.
- Mock and live runs are separate and must not be pooled. Mock outputs are plumbing tests, not model performance.
- Confidence is model-reported subjective confidence, not correctness probability. Majority approval is not accuracy.
- Default semantic scores are unknown pending independent, output-hash-bound human assessment. Keyword risk mentions are screening only.
- Model identifiers are provider labels; immutable vendor model revisions and seeds may be unavailable. Unsupported sampling parameters are recorded as absent.
- Token budget reserves UTF-8 prompt bytes plus output limit for each host stream, including retries; provider tokenization may differ. Unknown usage retains the reservation.
- No automatic statistical significance claim. Repeated cases/units are correlated.

Confidence is subjective, not a probability of correctness. Majority approval is not accuracy. See JSON export for frozen routes, evidence, output hashes, metrics provenance and independent review status.
