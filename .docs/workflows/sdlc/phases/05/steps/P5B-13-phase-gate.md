# Step P5B-13 — Phase 05 final quality gate

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5B-13`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-11` proven (per `todo.md`'s "Two ordered checkpoints" section and
the Phase 5B section header's prerequisite note), and every prior step
(`P5A-01`–`P5A-11`, `P5B-01`–`P5B-12`) proven.

## Local PostgreSQL credentials

For credentialed local PostgreSQL validation, use the repository-local environment
file `/home/michael/src/personal/vector/.env`. The relevant variables are
`VDB_POSTGRES_USER` and `VDB_POSTGRES_PASSWORD`.

Do not print, quote, copy, commit, or include either value in logs, prompts, dossiers,
event artifacts, or final reports. Use the process-local configuration procedure in
`/home/michael/src/personal/vector/docs/development-postgres.md`; map the PostgreSQL
values to the `VDB_DB_*` variables required by the application/tests only in the
child process that runs the validation command.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/05/README.md#phase-5a-gate` and
   `README.md#phase-5b-gate` (all fourteen gate criteria: seven Phase 5A + seven
   Phase 5B, since this row is the final gate for the whole phase)
2. `.docs/workflows/sdlc/phases/05/todo.md` (every row's dated evidence,
   `P5A-01`–`P5A-11` and `P5B-01`–`P5B-12`)
3. `.docs/workflows/sdlc/phases/04/steps/P4-13-phase-gate.md` (the precedent for this
   final-gate row: evidence-only, no new implementation, blocked by any unproven
   prerequisite)
4. `.docs/current-task/` dossiers accumulated by every prior Phase 05 step

## Objective

Freeze a Phase 05 candidate only after every row above (`P5A-01`–`P5A-11`,
`P5B-01`–`P5B-12`) is `proven`; run the full strict aggregate suite; check this row
and commit only after every criterion in both `README.md#phase-5a-gate` and
`README.md#phase-5b-gate` has fresh named evidence.

## Non-negotiable boundary for this step

This step performs no implementation. Any discovered gap must be resolved in its
owning row's separate, focused commit — never folded into this gate commit.

## Numbered delivery steps

1. **Design:** Re-read every row's dated evidence and both phase gates; reconcile
   against current source and audit surfaces. If any row's evidence is stale
   (invalidated by a later change), reopen that row as `implemented-unproven` and
   stop.
2. **Implementation:** None; this row is evidence-only. Resolve any discovered gap
   in its owning row's separate focused commit, not here.
3. **Tests/audit:** Run catalog/definition, core/module/PostgreSQL/portability,
   full-suite, static, manifest/matrix, and every strict Phase 05 audit, followed by
   boundary and documentation review against each of the fourteen (seven Phase 5A +
   seven Phase 5B) gate criteria.
4. **Commit:** `P5B-13-phase-gate: Complete Phase 05 retrieval optimization` only
   after every gate row has fresh named evidence and a final status/diff inspection
   passes.

## Explicit non-goals for this step

Do not weaken or reinterpret any Phase 5A or Phase 5B gate criterion to force a
close; route any discovered gap to its owning row's own separate commit, never fold
it into this gate commit.

## Definition of done

- `P5B-13` in `phases/05/todo.md` is checked and `proven` with fresh named evidence
  dated after the final relevant change across the whole phase.
- `.docs/current-task/review.md` has a passing finding for each of the fourteen gate
  criteria individually.
- No named evidence anywhere in the phase is stale relative to the final commit.
