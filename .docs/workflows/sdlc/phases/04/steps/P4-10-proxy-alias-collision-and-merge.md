# Step P4-10 — Proxy/alias collision detection and auditable merge

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P4-10`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P4-03` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/04/decisions.md#P4-D6`
2. `.docs/workflows/sdlc/phases/04/domain-model.md` (repository alias/proxy record
   schema from P4-03)
3. `.docs/workflows/sdlc/sdlc_deep_research.md#184-phase-4-cross-repository-operation`
   (migration implications: "detect and merge duplicated shared-library proxies only
   through an auditable operation")
4. `.docs/workflows/sdlc/phases/02/decisions.md#p2-d9` and Phase 03's immutable
   historical policy guarantee (why silent merges are forbidden)

## Objective

Write `phases/04/validation.md`'s collision rules and implement deterministic
duplicate-proxy detection plus an explicit, auditable merge command with recorded
before/after identity and actor. No automatic silent merge or delete is permitted.

## Non-negotiable boundary for this step

| Core owns | Module (sdlc) owns |
| --- | --- |
| Nothing new in this step | Detection logic, the explicit reconciliation/merge command, and its audit trail |

## Numbered delivery steps

1. **Design:** Reconcile `phases/04/validation.md` and `P4-D6` against the new
   alias/proxy record schema from P4-03. Define the deterministic detection
   criterion (e.g., matching external-dependency identity across namespaces) and the
   explicit merge command's required inputs (actor, before/after identity).
2. **Implementation:** Add detection logic and the explicit reconciliation command.
   Forbid any silent automatic merge or delete; a merge must always be a separate,
   attributed, auditable write.
3. **Tests/audit:** Add fixtures proving: detection is reported as an audit finding
   without altering data; no merge occurs without the explicit command; and a
   completed merge is itself an attributed, auditable record with before/after
   identity.
4. **Commit:** After fixture evidence, `npm run typecheck`, `npm run lint`, and
   `git diff --check` pass, commit
   `P4-10-proxy-alias-collision-and-merge: Add proxy/alias collision detection and auditable merge`.

## Explicit non-goals for this step

Do not implement the audit-matrix rule IDs themselves (P4-11) — this step implements
the detection/merge mechanics that P4-11's audit rows will report against.

## Definition of done

- `P4-10` in `phases/04/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- No merge occurred anywhere in the test suite without an explicit, attributed
  command invocation.
