# Step P4-01 — Adopt Phase 04 decisions

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P4-01`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).

## Required reading (in order)

1. `.docs/workflows/sdlc/plan.md` §9 (Phase 4 scope/interfaces/gate)
2. `.docs/workflows/sdlc/phases/04/README.md` (ownership boundary, in/out of scope)
3. `.docs/workflows/sdlc/phases/04/decisions.md` (all six `P4-D#` drafts and the
   adoption rule)
4. `.docs/workflows/sdlc/phases/04/reconciliation-ledger.md` (current-seam mapping)
5. `.docs/decisions.md` §D8, §D9, §D10 (precedent for a root decision-log entry)
6. `.docs/workflows/sdlc/phases/03/decisions.md` and its adoption registry pattern
   (`P3-D#` → root `D10`)

## Objective

Convert `P4-D1`–`P4-D6` into an adopted project baseline recorded as a new root
`.docs/decisions.md` entry (expected `D11`), and add a decision-adoption
registry/audit input mapping each `P4-D` ID to its owner, constraints, affected
routes, and authoritative document — without changing any Phase 02/03 guarantee.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| Decision-adoption registry structure and audit input shape | Nothing SDLC-specific in this step |

## Numbered delivery steps

1. **Design:** Reconcile `decisions.md` P4-D1–P4-D6 against
   `reconciliation-ledger.md` and the current `RelationshipMutationCoordinator`,
   `RelationshipAssertionService`, and module-registry contracts. Record explicit
   adoption in `.docs/decisions.md` as a new `D11` entry, preserving Phase 02
   append-only-evidence and Phase 03 immutable-historical-policy guarantees. Record
   any unresolved question in `.docs/current-task/notes.md` rather than resolving it
   silently.
2. **Implementation:** Add a decision-adoption registry/audit input mapping each
   `P4-D` ID to its owner, constraints, affected routes, and authoritative document,
   following the pattern used for `P3-D` adoption. Keep it documentation/audit
   metadata — do not add an SDLC-specific branch under `src/core/`.
3. **Tests/audit:** Add `scripts/test/phase4_decision_adoption_test.js` and its
   manifest entry in `scripts/test/audit-manifest.json`. It must reject a missing
   adoption, mismatched owner, absent qualified-reference/policy-evaluation/
   disclosure rule, or a claim that an open operational question is adopted. Run
   `node scripts/test/phase4_decision_adoption_test.js --strict`, then
   `npm run check:audit-manifest` and `git diff --check`.
4. **Commit:** After the focused decision audit and closing gates pass, stage only
   the decision/adoption/audit files and commit
   `Adopt Phase 04 cross-repository decisions`.

## Explicit non-goals for this step

Do not implement `QualifiedLogicalRef`, `CrossNamespacePolicy`, any schema, or any
runtime behavior — this step is decision adoption only.

## Definition of done

- `P4-01` in `phases/04/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- `.docs/decisions.md` D11 exists and cites all six `P4-D` IDs with open questions
  explicitly retained, not silently resolved.
