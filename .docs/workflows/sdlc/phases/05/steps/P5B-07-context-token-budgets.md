# Step P5B-07 — Context token budgets and progressive disclosure

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5B-07`. Refresh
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

1. `phases/05/interfaces.md` (extend with this row's own new section; reconcile
   against P5B-05's existing `CurrentContextRequest` extension)
2. `.docs/workflows/sdlc/sdlc_deep_research.md#14.8` (agent-specific context
   budgets; provisional per-class allocation table)
3. `.docs/workflows/sdlc/sdlc_deep_research.md#14.9` (progressive-disclosure rule:
   full text for top-ranked items, title/reason only for the remainder)
4. Step `P5B-02`'s derived documents and Step `P5B-05`'s semantic-seeded expansion
   outputs (the inputs this row's budget-aware assembly composes, not new
   mechanisms)

## Objective

A retrieval result must respect a stated token budget by prioritizing/truncating
deliberately, not by accident.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| The generic budget-aware assembly step and its progressive-disclosure rule | Nothing new in this step |

## Numbered delivery steps

1. **Design:** Write `interfaces.md`'s token-budget contract: how a budget is
   expressed (total tokens, per-class shares per §14.8's provisional allocation
   table), and the progressive-disclosure rule (full text for top-ranked items,
   title/reason only for the remainder, per §14.9).
2. **Implementation:** Add the budget-aware assembly step, likely composing
   `CurrentContextResult`/derived documents/search hits into one bounded response.
3. **Tests/audit:** Add a fixture proving a small budget still includes the
   highest-ranked items in full and demotes lower-ranked items to title/reason
   only, rather than silently dropping items or truncating mid-item.
4. **Commit:** `P5B-07-context-token-budgets: Add context token budgets and progressive disclosure`.

## Explicit non-goals for this step

Do not extend `includedBecause` (P5B-08) or add the semantic-link proposal workflow
(P5B-09) — this row only adds the budget/progressive-disclosure assembly step.

## Definition of done

- `P5B-07` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- A small-budget fixture never silently drops an item or truncates mid-item.
