# Step P4-13 — Phase 04 final quality gate

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P4-13`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: every prior step (`P4-01`–`P4-12`) proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/04/README.md#phase-gate` (the eight gate criteria)
2. `.docs/workflows/sdlc/phases/04/todo.md` (every row's dated evidence)
3. `.docs/workflows/sdlc/phases/03/todo.md` P3-28 row and its dated evidence (the
   precedent for this final-gate row: evidence-only, no new implementation, blocked
   by any unproven prerequisite)
4. `.docs/current-task/` dossiers accumulated by every prior Phase 04 step

## Objective

Freeze a Phase 04 candidate only after every row `P4-01`–`P4-12` is `proven`. Run the
full strict aggregate suite. Check this row and commit only after every criterion in
`README.md#phase-gate` has fresh named evidence.

## Non-negotiable boundary for this step

This step performs no implementation. Any discovered gap must be resolved in its
owning row's separate, focused commit — never folded into this gate commit.

## Numbered delivery steps

1. **Design:** Re-read every row's dated evidence in `phases/04/todo.md` and the
   phase gate in `README.md`. Reconcile against current source and audit surfaces.
   If any row's evidence is stale (invalidated by a later change), reopen that row
   as `implemented-unproven` and stop — do not proceed with this gate until it is
   reproven.
2. **Implementation:** None. If a gap is found, record it in
   `.docs/current-task/notes.md`, identify the owning row, and stop this step; the
   gap is fixed under that row's own step file and commit, not here.
3. **Tests/audit:** Run, in order: catalog/definition audits
   (`npm run audit:definitions`, `npm run check:module-catalog`); core/module/
   PostgreSQL/portability tests (`npm run test:modules`, focused Phase 04
   integration tests, the synthetic non-SDLC module portability fixture); the full
   suite (`npm run test`); static checks (`npm run typecheck`, `npm run lint`,
   `git diff --check`); manifest/matrix checks (`npm run check:audit-manifest`,
   `npm run check:audit-matrix-coverage`); and every strict Phase 04 audit added by
   `P4-11`. Follow with a boundary scan (no `sdlc`/namespace-ID/logical-type switch
   in `src/core/`) and a full documentation review against each of the eight gate
   criteria in `README.md#phase-gate`.
4. **Commit:** Only after every gate row has fresh named evidence and a final
   status/diff inspection passes, commit
   `P4-13-phase-gate: Complete Phase 04 cross-repository operation`.

## Explicit non-goals for this step

Do not start Phase 5 work, and do not silently weaken or reinterpret any of the
eight `README.md#phase-gate` criteria to force a close.

## Definition of done

- `P4-13` in `phases/04/todo.md` is checked and `proven` with fresh named evidence
  dated after the final relevant change across the whole phase.
- `.docs/current-task/review.md` has a passing finding for every one of the eight
  gate criteria individually.
- No named evidence anywhere in the phase is stale relative to the final commit.
