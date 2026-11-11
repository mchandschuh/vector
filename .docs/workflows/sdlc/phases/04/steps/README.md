# Phase 04 Implementation Steps

This directory turns each row of [../todo.md](../todo.md) into a standalone,
agent-executable prompt. A step file is **not** an independent source of scope: it
only executes the numbered delivery steps already specified by its owning todo row
and the design documents it cites. If a step prompt and `todo.md` disagree, `todo.md`
is authoritative and the step prompt must be corrected.

## Dossier requirement

Before starting any step, create or refresh the current-task dossier per
[`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md):

```text
.docs/current-task/
  todo.md       # this step's contract/evidence ledger, linked back to phases/04/todo.md
  notes.md      # decisions, discoveries, failed attempts, constraints
  review.md     # completion gate and review-finding register
```

A step is not `proven` in `phases/04/todo.md` until its dossier's evidence is fresh
(recorded after the step's final relevant change) and its review gate passes.

## Execution order

Steps must be executed in this order. A step's prerequisites must be `proven` in
`phases/04/todo.md` before the step begins; do not reorder around an unresolved
prerequisite in a way that would create an unsupported completion claim.

| Order | Step | Depends on |
| --- | --- | --- |
| 1 | [P4-01-decisions-and-adoption.md](./P4-01-decisions-and-adoption.md) | Phase 03 closure |
| 2 | [P4-02-qualified-ref-and-policy-contract.md](./P4-02-qualified-ref-and-policy-contract.md) | P4-01 |
| 3 | [P4-03-domain-model-and-schemas.md](./P4-03-domain-model-and-schemas.md) | P4-01, P4-02 |
| 4 | [P4-04-cross-namespace-assertion-creation.md](./P4-04-cross-namespace-assertion-creation.md) | P4-02, P4-03 |
| 5 | [P4-05-workspace-snapshot-composition.md](./P4-05-workspace-snapshot-composition.md) | P4-03 |
| 6 | [P4-06-cli-qualified-resolution-and-relationship-commands.md](./P4-06-cli-qualified-resolution-and-relationship-commands.md) | P4-04 |
| 7 | [P4-07-federated-traversal-authorization.md](./P4-07-federated-traversal-authorization.md) | P4-02, P4-04 |
| 8 | [P4-08-shared-library-impact-query.md](./P4-08-shared-library-impact-query.md) | P4-03, P4-07 |
| 9 | [P4-09-release-deployment-ingestion.md](./P4-09-release-deployment-ingestion.md) | P4-03 |
| 10 | [P4-10-proxy-alias-collision-and-merge.md](./P4-10-proxy-alias-collision-and-merge.md) | P4-03 |
| 11 | [P4-11-audit-matrix.md](./P4-11-audit-matrix.md) | P4-04, P4-07, P4-10 |
| 12 | [P4-12-three-repository-gold-dataset.md](./P4-12-three-repository-gold-dataset.md) | P4-04 through P4-11 |
| 13 | [P4-13-phase-gate.md](./P4-13-phase-gate.md) | All prior steps |

## Common boundary reminder

Every step must honor
[`.cline/skills/domain-module-development/SKILL.md`](../../../../../../.cline/skills/domain-module-development/SKILL.md):
no production code under `src/core/` may switch on `sdlc`, a specific namespace ID, or
an SDLC logical type/predicate. Cross-namespace policy decisions are evaluated through
the same generic seam any conforming module uses; SDLC-specific predicates and
permission declarations live under `modules/sdlc/`.

## Evidence tiers

Per the `process` skill, a lower evidence tier never proves a criterion requiring a
higher tier: unit tests do not prove a persistence, routing, security, or operator
audit; a fresh-process CLI/audit run is required wherever a step names one.
