# Step P4-05 — Workspace snapshot composition

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P4-05`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P4-03` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/04/decisions.md#P4-D4`
2. `.docs/workflows/sdlc/phases/02/snapshot-model.md` (single-repository capture
   contract this step must reuse, not weaken)
3. `.docs/workflows/sdlc/phases/02/interfaces.md#snapshot-capture-boundary`
   (`SdlcSnapshotCaptureProvider` module-private collaborator contract)
4. `modules/sdlc/src/` current `SnapshotCaptureService`/`GitWorktreeCaptureProvider`
   implementation
5. `.docs/workflows/sdlc/phases/04/reconciliation-ledger.md` (snapshot capture row)
6. `.docs/workflows/sdlc/phases/02/migrations.md` (migration inventory precedent)

## Objective

Write `phases/04/persistence.md` and `phases/04/migrations.md` for
`WorkspaceSnapshot`, and implement the composition adapter that binds one or more
per-repository snapshots (each independently passing Phase 02 verification) plus
workspace-level dirty/configuration/toolchain data into one immutable workspace
record.

## Non-negotiable boundary for this step

| Core owns | Module (sdlc) owns |
| --- | --- |
| Nothing new — this remains module-owned per Phase 02's snapshot-capture boundary | `WorkspaceSnapshot` composition adapter, migrations, and its use of the existing per-repository `SdlcSnapshotCaptureProvider` |

## Numbered delivery steps

1. **Design:** Reconcile `phases/04/persistence.md` and `phases/04/migrations.md`
   workspace-snapshot tables against `SdlcSnapshotCaptureProvider`/
   `SnapshotCaptureService` and Phase 02's `snapshot-model.md`. Confirm the exact
   current migration number range to append to (see
   `reconciliation-ledger.md`'s migration-inventory row) before assigning new
   migration numbers.
2. **Implementation:** Add the `WorkspaceSnapshot` composition adapter and its
   migrations. Each participating repository capture must independently pass Phase
   02 verification before the workspace record is written; an incomplete or failed
   per-repository capture must fail the whole workspace snapshot closed.
3. **Tests/audit:** Add a three-repository (service, UI, shared library) fixture
   proving exact revision/digest reproduction, including at least one dirty
   repository, and proving that one invalid per-repository capture fails the whole
   workspace snapshot closed with no partial persistence.
4. **Commit:** After fixture evidence, `npm run typecheck`, `npm run lint`, and
   `git diff --check` pass, commit `Add WorkspaceSnapshot composition`.

## Explicit non-goals for this step

Do not implement CLI capture commands (P4-06) or shared-library impact queries that
consume workspace snapshots (P4-08) — this step is persistence/composition only.

## Definition of done

- `P4-05` in `phases/04/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- Phase 02 single-repository snapshot capture/verification behavior is unchanged
  (rerun its focused test file to confirm no regression).
