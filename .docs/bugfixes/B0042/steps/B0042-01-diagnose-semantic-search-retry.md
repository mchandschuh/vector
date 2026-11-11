# B0042-01 — Diagnose semantic-search retry failure

## Contract

The semantic-search owner must assert pending state after eligible record mutations, invoke
the supported namespace-scoped `embeddings process` worker, and only then assert completed or
terminal-failed state. The audit must retain the one-shot 429 retry, canonical bounded-attempt
failure, ranking, history, exclusion, recovery, redaction, and teardown evidence.

## Required validation

Run the owner directly with the repository’s fresh disposable PostgreSQL protocol and record
the local stub request/retry counters, durable queue/record state, safe process output, and
teardown/absence. Direct reproduction classified the original aggregate failure as missing
worker orchestration; no runtime attribution is made.

## Evidence

- `b0042-c1-direct-1790872212-4136592`: reproduced truthful pending queue state with no
  worker/provider request and clean teardown.
- `b0042-c1-final-1790872554-4149498`: proved the initial B3 correction and identified the
  remaining owner-local synchronous-write cascades; clean teardown.
- `b0042-c1-owner-1790873047-4162666`: full strict owner passed all named steps and all nine
  invariants, including one 429 retry and one terminal bounded failure; `semantic_exit=0`;
  `DIRECT_TEARDOWN container_absent=true data_absent=true exit=0`.