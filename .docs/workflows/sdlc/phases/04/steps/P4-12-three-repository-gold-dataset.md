# Step P4-12 — Three-repository SDLC gold dataset

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P4-12`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P4-04` through `P4-11` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/plan.md` §10 item 5 (three-repository SDLC gold dataset
   requirement: service, UI, shared library, including recursive work,
   supersession, dirty snapshots, evidence, and cross-namespace dependency fixtures)
2. `.docs/workflows/sdlc/phases/04/test-plan.md` (write/reconcile this doc as part of
   step 1 if not yet present)
3. Existing Phase 02/03 gold-dataset conventions (search `tests/` and
   `modules/sdlc/tests/fixtures/` for the current single-repository equivalent)
4. `.cline/skills/unit-testing/SKILL.md` (fixture teardown/absence-evidence
   convention)

## Objective

Extend the shared gold fixture to three repositories (service, UI, shared library)
with cross-namespace dependency fixtures, proving every dependent Phase 04 row's
behavior together in one coherent dataset, with explicit teardown/absence checks.

## Non-negotiable boundary for this step

| Core owns | Module (sdlc) owns |
| --- | --- |
| Nothing new in this step | Fixture data, setup/teardown helpers |

## Numbered delivery steps

1. **Design:** Reconcile `phases/04/test-plan.md` fixture requirements against the
   existing Phase 02/03 gold-dataset conventions. Enumerate every fixture scenario
   required by `P4-04`–`P4-11`'s individual test evidence so this dataset is a
   superset, not a duplicate.
2. **Implementation:** Add the fixture data (three repositories, cross-namespace
   dependency edges, at least one dirty repository, at least one denied/unavailable
   traversal case, at least one duplicate proxy) and setup/teardown helpers,
   including explicit namespace-absence checks after teardown for every namespace
   created.
3. **Tests/audit:** Run the complete fixture end to end at least once per dependent
   row (`P4-04`–`P4-11`), confirming each row's previously-passing focused evidence
   still passes against the shared dataset.
4. **Commit:** After the full fixture run passes, commit
   `P4-12-three-repository-gold-dataset: Add Phase 04 three-repository gold dataset`.

## Explicit non-goals for this step

Do not implement the final phase-gate aggregate audit (P4-13) — this step only
builds and proves the shared dataset that P4-13 will run against.

## Definition of done

- `P4-12` in `phases/04/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- Namespace-absence is proven after fixture teardown for every namespace the fixture
  creates.
