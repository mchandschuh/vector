# B0023-03 — Reconcile P9-78/P9-79 Phase 09 ledger state

## Objective

Repair stale Phase 09 todo projections for P9-78 and P9-79 without changing their
already-proven runtime/audit behavior or modifying P9-80 promotion.

## Required work

1. Update `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/todo.md`
   so P9-78 and P9-79 are `proven`, citing their exact dedicated owner IDs, run IDs,
   invariant/use-case results, and teardown evidence from the audit matrix.
2. Correct the stale owner IDs currently pointing at earlier P9-68/P9-69 names.
3. Add a narrow consistency check or extend an existing documentation check so a
   proven matrix row cannot retain a planned todo projection or mismatched owner ID.
4. Preserve the existing P9-76 blocked status and do not alter any P9-80 promotion rule,
   gate source, or live evidence requirement.

## Acceptance criteria

- P9-78 and P9-79 todo, matrix, manifest, package script, and owner script identities
  agree.
- Existing run IDs and evidence descriptions remain truthful.
- P9-76 remains explicitly blocked on missing valid live evidence.
- P9-80 remains outside this bugfix and is not promoted.
- The consistency check detects a deliberately stale owner/status projection.

## Planned commit

`B0023-03` — Reconcile proven P9-78/P9-79 status and add ledger consistency coverage.

## Validation

```bash
npm run check:phase9-ledger-consistency
npm run check:audit-manifest
npm run check:audit-matrix-coverage
npm run check:phase9-step-protocol
npm test -- --run tests/unit/scripts
git diff --check
```