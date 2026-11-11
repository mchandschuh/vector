# Step P5A-10 — Phase 5A audit matrix

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5A-10`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-04` through `P5A-09` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/04/audit-matrix.md` (rule-record contract: stable
   rule ID, owner, severity, code, message, exact refs, proof, recovery)
2. `scripts/test/semantic_search_test.js` (current real, PostgreSQL-backed operator
   audit to extend)
3. `scripts/test/audit-manifest.json` (current manifest structure)
4. Steps `P5A-04` through `P5A-09` outputs (this step's rules report against their
   actual implemented behavior, not just their design docs)

## Objective

Extend `scripts/test/semantic_search_test.js` for the new queue/wait/doctor behavior;
add `phases/05/audit-matrix.md` with stable rule IDs.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| Generic audit orchestration (`AuditService`, existing) | Nothing new — `audit-matrix.md` rule rows are core-owned generic Phase 5A invariants, not SDLC-specific |

## Numbered delivery steps

1. **Design:** Write `audit-matrix.md` defining stable rule IDs for the P5A
   invariants (mandatory-embedding coverage, bounded retry, concurrent-worker
   safety, doctor hard-error), following the Phase 04 audit-matrix rule-record
   contract.
2. **Implementation:** None beyond the audit-manifest wiring; this row is
   test/documentation-only.
3. **Tests/audit:** Extend `scripts/test/semantic_search_test.js` with new steps
   covering `--wait-for-embedding`, `vector embeddings status`, and the `doctor`
   hard-error condition; register any new audit script in
   `scripts/test/audit-manifest.json` with `matrixRuleIds` pointing at the new rows.
4. **Commit:** `P5A-10-audit-matrix: Add Phase 5A audit matrix and extend semantic search audit`.

## Explicit non-goals for this step

Do not modify `P5A-04`–`P5A-09` runtime behavior — this row only adds audit/
documentation reporting against their existing, already-proven behavior.

## Definition of done

- `P5A-10` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- Every new rule ID is mapped to an executable owner in the audit manifest.
