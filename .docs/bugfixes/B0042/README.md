# B0042 — Repair semantic-search queue-worker orchestration
## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Repair the semantic-search audit so record mutations use the queue-owned embedding worker
instead of treating queue-first record creation and update as synchronous embedding.

## Observed defect

In aggregate run `audit-log-all-1790870811-4071543`, semantic-search B3 created the record
with `embeddingState: "pending"`, while the stale audit expected synchronous completion after
one provider retry. Direct fresh reproduction `b0042-c1-direct-1790872212-4136592` confirmed
that no worker was started, the stub was not contacted, and the durable queue row correctly
remained pending. B0030 owns that queue-first behavior.

The first correction proved B3/B4, then fresh run
`b0042-c1-final-1790872554-4149498` exposed the same pre-B0030 synchronous-write assumption
in B7, R1–R4, B10/B11a, and B12a. Those were audit cascades from the same orchestration defect,
not new production runtime failures.

## Scope

- Preserve pending queue-first write assertions, then explicitly run namespace-scoped
  `embeddings process --once` before asserting completed or failed worker outcomes.
- Preserve the one-shot 429 provider retry, immutable-version history, vector/hybrid ranking,
  terminal bounded failure, failed-record exclusion, recovery, and redaction assertions.
- Rerun the full semantic-search owner on a fresh disposable PostgreSQL fixture and verify teardown.

## Explicit non-goals

- Do not weaken the completed-embedding assertion or fabricate vectors.
- Do not change provider authentication, embedding dimensions, queue authority, or live scope.
- Do not claim semantic-search promotion from unrelated embedding-owner evidence.

## Numbered delivery plan

| Commit | Purpose | Affected files | Required evidence | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Reproduce, classify, and repair stale queue-worker orchestration throughout the semantic-search owner. | B0042 dossier; semantic-search owner | direct strict owner; fresh DB; retry/queue/record state; teardown | `B0042-C1: Repair semantic search queue orchestration` |

## Status

The defect was classified as stale audit orchestration and repaired only in the B0042-C1
owner. No production embedding lifecycle change was required. Fresh strict run
`b0042-c1-owner-1790873047-4162666` passed every named step and proved all nine semantic
invariants: B3 observed pending state, B3a completed through the worker after exactly one 429,
B10a recorded terminal failure on the canonical fifth attempt, ranking/exclusion/recovery
passed, and `semantic_exit=0`. Wrapper teardown proved
`container_absent=true data_absent=true exit=0`.