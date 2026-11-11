# Step P5B-12 — Enforce retrieval safety and authorization

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5B-12`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-11` proven (per `todo.md`'s "Two ordered checkpoints" section and
the Phase 5B section header's prerequisite note), and `P5B-02`, `P5B-05` proven.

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

1. `.docs/workflows/sdlc/phases/05/decisions.md#P5-D8` (retrieval-safety
   authorization reuses Phase 04's disclosure seam)
2. `.docs/workflows/sdlc/sdlc_deep_research.md#14.10` (retrieval safety and
   authorization requirements)
3. `phases/05/validation.md` (extend with this row's own retrieval-safety rules;
   reconcile against P5A-07's existing validation.md content)
4. `src/core/relationships/crossNamespacePolicy.ts` (`CrossNamespacePolicy.canTraverse`
   — the seam this row reuses, not reimplements)
5. Step `P5B-05`'s semantic-seeded expansion path and Step `P5B-02`'s derived-
   document generation path (this row wires authorization into both existing paths,
   not a new expansion/generation mechanism)

## Objective

Reuse Phase 04's `CrossNamespacePolicy.canTraverse` before any semantic expansion or
derived-summary creation discloses content across an authorization boundary.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| The generic retrieval-safety/authorization seam reused from Phase 04; tombstone handling | Nothing new in this step |

## Numbered delivery steps

1. **Design:** Write `validation.md`'s retrieval-safety rules per P5-D8 and §14.10:
   authorization evaluated before expansion; embedding indexes/cached context
   bundles partitioned/filtered by authorization scope; index tombstones required
   on deletion/access revocation.
2. **Implementation:** Wire `CrossNamespacePolicy.canTraverse` into the P5B-05
   semantic-seeded expansion path and the P5B-02 derived-document generation path,
   before either does any cross-namespace expansion; add tombstone handling for
   deleted/revoked records in any cached bundle/index.
3. **Tests/audit:** Add a fixture (an authorization red-team scenario per §18.5's
   validation-tests list) proving a denied cross-namespace neighbor is never
   disclosed through embedding-similarity-derived expansion even when its
   similarity score is high; a fixture proving a deleted record's tombstone removes
   it from a cached context bundle.
4. **Commit:** `P5B-12-retrieval-safety: Enforce retrieval safety and authorization`.

## Explicit non-goals for this step

Do not implement the final Phase 05 quality gate (P5B-13) and do not introduce a
second, independently implemented authorization mechanism — this row only wires the
existing Phase 04 seam into the two named Phase 5B paths.

## Definition of done

- `P5B-12` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- The authorization red-team fixture proves no leakage even at high similarity
  score, and the reused seam is the same code path Phase 04's own tests exercise
  (no duplicate implementation).
