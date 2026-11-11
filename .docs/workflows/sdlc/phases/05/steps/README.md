# Phase 05 Implementation Steps

This directory turns each row of [../todo.md](../todo.md) into a standalone,
agent-executable prompt. A step file is **not** an independent source of scope: it
only executes the numbered delivery steps already specified by its owning todo row
and the design documents it cites. If a step prompt and `todo.md` disagree, `todo.md`
is authoritative and the step prompt must be corrected.

**No step files exist yet.** They are written after `todo.md` itself is reviewed and
stable, following Phase 04's precedent (`../04/steps/`). Each file will be named
after its row ID, e.g. `P5A-02-embedding-queue-migration.md`,
`P5B-05-semantic-seeded-expansion.md`.

## Dossier requirement

Before starting any step, create or refresh the current-task dossier per
[`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md):

```text
.docs/current-task/
  todo.md       # this step's contract/evidence ledger, linked back to phases/05/todo.md
  notes.md      # decisions, discoveries, failed attempts, constraints
  review.md     # completion gate and review-finding register
```

A step is not `proven` in `phases/05/todo.md` until its dossier's evidence is fresh
(recorded after the step's final relevant change) and its review gate passes.

## Two id families, one steps directory

Rows are prefixed `P5A-*` (embedding infrastructure) or `P5B-*` (retrieval
optimization); both live in this one `steps/` directory. `P5B-*` steps must not be
started until every `P5A-*` step is `proven` (see `../todo.md`'s prerequisite note).

## Execution order

Steps must be executed in this order. A step's prerequisites must be `proven` in
`phases/05/todo.md` before the step begins; do not reorder around an unresolved
prerequisite in a way that would create an unsupported completion claim.

| Order | Step | Depends on |
| --- | --- | --- |
| 1 | P5A-01-decisions-and-adoption.md | Phase 04 closure |
| 2 | P5A-02-embedding-queue-migration.md | P5A-01 |
| 3 | P5A-03-whole-record-embedding-text.md | P5A-01 |
| 4 | P5A-04-mandatory-embedding-enforcement.md | P5A-02, P5A-03 |
| 5 | P5A-05-embeddings-process-worker.md | P5A-02, P5A-04 |
| 6 | P5A-06-wait-for-embedding-flag.md | P5A-04, P5A-05 |
| 7 | P5A-07-embeddings-status-and-doctor.md | P5A-05 |
| 8 | P5A-08-jsonl-import-embedding-reconciliation.md | P5A-04 |
| 9 | P5A-09-model-change-procedure.md | P5A-05, P5A-07 |
| 10 | P5A-10-audit-matrix.md | P5A-04 through P5A-09 |
| 11 | P5A-11-phase-gate.md | All prior P5A steps |
| 12 | P5B-01-version-embedding-identity.md | P5A-11 |
| 13 | P5B-02-derived-retrieval-documents.md | P5B-01 |
| 14 | P5B-03-impact-and-traceability.md | P5B-02 |
| 15 | P5B-04-context-bundles.md | P5B-02 |
| 16 | P5B-05-semantic-seeded-expansion.md | P5A-11 |
| 17 | P5B-06-reranking-scope.md | P5B-05 |
| 18 | P5B-07-context-token-budgets.md | P5B-02, P5B-05 |
| 19 | P5B-08-semantic-included-because.md | P5B-05 |
| 20 | P5B-09-semantic-link-proposals.md | P5A-11 |
| 21 | P5B-10-embedding-migration.md | P5A-09 |
| 22 | P5B-11-retrieval-evaluation-runner.md | P5B-05 through P5B-08 |
| 23 | P5B-12-retrieval-safety.md | P5B-02, P5B-05 |
| 24 | P5B-13-phase-gate.md | All prior steps |

## Common boundary reminder

Every step must honor the module-database boundary in
[`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md)
§9: no module may own, require, or ship its own PostgreSQL DDL/migration. The
embedding-queue table and its migration are generic core capabilities, not
module-owned, per `phases/05/decisions.md#p5-d3`.

## Evidence tiers

Per the `process` skill, a lower evidence tier never proves a criterion requiring a
higher tier: unit tests do not prove a persistence, concurrency, routing, or operator
audit; a fresh-process CLI/audit run or a real-PostgreSQL integration test is
required wherever a step names one.

## Running with `automation/step_iterator.js`

Scope one run to one id family at a time, since the script's discovery fails closed
on a mixed-prefix result:

```bash
node automation/step_iterator.js --steps-dir .docs/workflows/sdlc/phases/05/steps \
  --id-pattern '^(P5A-\d+)-' --run-label "Phase 5A"

node automation/step_iterator.js --steps-dir .docs/workflows/sdlc/phases/05/steps \
  --id-pattern '^(P5B-\d+)-' --run-label "Phase 5B" --start-at P5B-01
```

See [`automation/README.md`](../../../../../../automation/README.md) for the full
flag reference.
