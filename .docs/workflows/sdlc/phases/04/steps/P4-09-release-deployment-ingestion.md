# Step P4-09 — Release/deployment manifest ingestion

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P4-09`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P4-03` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/04/domain-model.md` (`Release`, `Deployment`,
   `releaseContains`/`deployedAs`/`builtAs` schemas from P4-03)
2. `.docs/decisions.md#d9--phase-2-evidence-is-exact-append-only-and-module-owned`
   item 4 (atomic declarative mutation-plan facade: core owns validation, aliases,
   locking, transaction, rollback, receipt)
3. `.docs/workflows/sdlc/phases/02/decisions.md#p2-d5--atomic-durable-plan-explicit-external-side-effects`
4. `.docs/workflows/sdlc/phases/02/data-flows.md` (ingestion flow precedent)

## Objective

Write `phases/04/data-flows.md`'s ingestion flow and `phases/04/commands.md`'s
ingestion command grammar, then implement release/deployment manifest ingestion as
an atomic declarative mutation plan through the existing generic core facade.

## Non-negotiable boundary for this step

| Core owns | Module (sdlc) owns |
| --- | --- |
| Atomic declarative mutation-plan validation/transaction/rollback/receipt (existing facade) | SDLC ingestion command, manifest parsing, and validators |

## Numbered delivery steps

1. **Design:** Reconcile `phases/04/data-flows.md` ingestion flow and
   `phases/04/commands.md` against the atomic declarative mutation-plan facade named
   in D9 item 4 and P2-D5. Do not design a second, bespoke transaction path for
   ingestion.
2. **Implementation:** Add the SDLC ingestion command and validators, submitting a
   declarative record/relationship mutation plan to the existing core facade.
3. **Tests/audit:** Add fixtures proving atomic multi-record ingestion (a release
   plus its contained artifacts/relationships) and rollback on partial validation
   failure with a read-after-rejection non-persistence assertion.
4. **Commit:** After fixture evidence, `npm run typecheck`, `npm run lint`, and
   `git diff --check` pass, commit
   `P4-09-release-deployment-ingestion: Add release/deployment manifest ingestion`.

## Explicit non-goals for this step

Do not implement proxy/alias collision handling (P4-10) or the audit matrix (P4-11).

## Definition of done

- `P4-09` in `phases/04/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- No new transaction/locking mechanism was introduced outside the existing mutation-
  plan facade.
