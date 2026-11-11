# Step P4-06 — CLI namespace-qualified resolution and relationship commands

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P4-06`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P4-04` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/03/interfaces.md#public-façade-rule` (public-façade
   rule precedent this step must follow)
2. `.docs/workflows/sdlc/phases/03/todo.md` P3-16 row (generic CLI routing precedent:
   legacy compatibility matrix before touching yargs routing)
3. `.docs/workflows/sdlc/phases/01/commands.md#dry-run-protocol` (dry-run semantics
   this step must reuse, not redefine)
4. `.docs/workflows/sdlc/phases/04/interfaces.md` (from P4-02/P4-04)
5. `src/cli/main.ts`, `src/core/cli/customCommandLoader.ts`,
   `src/core/cli/ContextFactory.ts` (current command routing/context construction)

## Objective

Write `phases/04/commands.md` and `phases/04/examples.md`, then add thin core
command adapters exposing namespace-qualified resolution and cross-namespace
relationship creation through normalized DTOs, with stable help/JSON/human output,
command-file, and dry-run behavior consistent with existing commands.

## Non-negotiable boundary for this step

| Core owns | Module (sdlc) owns |
| --- | --- |
| Command adapters, schemas/help, DTO normalization, stable error mapping for the generic cross-namespace routes | Nothing new — SDLC predicates were already declared in P4-03 |

## Numbered delivery steps

1. **Design:** Reconcile command grammar in `phases/04/commands.md` and canonical
   envelopes in `phases/04/examples.md` against the public-façade rule from
   `phases/03/interfaces.md#public-façade-rule`. Produce a legacy-compatibility
   matrix proving unoptioned existing commands are unaffected before changing
   routing.
2. **Implementation:** Add thin core command adapters, command schemas/help,
   command-file and dry-run behavior, normalized DTO conversion, and stable error
   mapping for qualified resolution and cross-namespace relationship creation. Keep
   behavior core-owned; do not create an SDLC-only command for generic behavior.
3. **Tests/audit:** Add `tests/unit/cli` parser, routing, help, JSON/human,
   command-file, and dry-run tests. Add a fresh-process compatibility audit proving
   legacy unoptioned commands are unchanged.
4. **Commit:** After focused CLI evidence and `git diff --check` pass, commit
   `Add cross-namespace CLI commands`.

## Explicit non-goals for this step

Do not implement federated traversal (P4-07), impact queries (P4-08), or ingestion
commands (P4-09) — this step covers only qualified-resolution and relationship-
creation routing.

## Definition of done

- `P4-06` in `phases/04/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- The fresh-process compatibility audit proves no legacy command help/behavior
  regression.
