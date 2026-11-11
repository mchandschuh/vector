# Step P4-11 — Phase 04 audit matrix

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P4-11`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P4-04`, `P4-07`, `P4-10` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/02/audit-matrix.md` (rule-record contract: stable
   rule ID, owner, severity, code, message, exact refs, proof, recovery)
2. `.docs/workflows/sdlc/phases/01/audit-matrix.md` (core audit-rule ownership
   precedent)
3. `scripts/test/audit-manifest.json` (current manifest structure)
4. Steps `P4-04`, `P4-07`, `P4-10` outputs (this step's rules report against their
   behavior — read what they actually implemented, not just their design docs)

## Objective

Write `phases/04/audit-matrix.md` with stable rule IDs for cross-namespace policy
rejection, collision, disclosure leakage, and proxy-dedupe auditing, and wire
executable owners into the audit manifest.

## Non-negotiable boundary for this step

| Core owns | Module (sdlc) owns |
| --- | --- |
| Generic audit orchestration (`AuditService`, existing) | SDLC audit provider rows for the new Phase 04 rules |

## Numbered delivery steps

1. **Design:** Write `phases/04/audit-matrix.md` following the Phase 02
   `audit-matrix.md` rule-record contract (`ruleId`/`reasonCode`,
   `owner`/`timing`/`severity`, `exactRefs`/`queryBasis`, `proof`, `recovery`). Cover
   at minimum: cross-namespace policy rejection, namespace collision, disclosure
   leakage (denied/unavailable content leakage), and proxy-dedupe detection.
2. **Implementation:** Add the SDLC audit provider rows implementing each rule and
   wire them into `scripts/test/audit-manifest.json`.
3. **Tests/audit:** Run `npm run check:audit-manifest` and
   `npm run check:audit-matrix-coverage`; add provider unit tests for each rule's
   positive-finding path.
4. **Commit:** After manifest/matrix checks and focused tests pass, commit
   `P4-11-audit-matrix: Add Phase 04 audit matrix rules`.

## Explicit non-goals for this step

Do not modify P4-04/P4-07/P4-10 runtime behavior — this step only adds audit
reporting against their existing, already-proven behavior.

## Definition of done

- `P4-11` in `phases/04/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- Every new rule ID is mapped to an executable owner in the audit manifest.
