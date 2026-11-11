# Step P5B-09 — Semantic-link proposal workflow

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5B-09`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-11` proven, per `todo.md`'s "Two ordered checkpoints" section and
the "## 4. Proposal workflow, migration, and evaluation (Phase 5B)" section's own
prerequisite note.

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

1. `phases/05/domain-model.md` (extend with this row's own new section; reconcile
   against P5B-01's/P5B-02's/P5B-03's/P5B-04's existing sections)
2. `phases/05/commands.md` (extend with this row's own propose/review/accept/reject
   commands; reconcile against P5A-05's/P5A-06's/P5A-07's/P5A-09's existing grammar)
3. Phase 02's clarification lifecycle and review mechanics (the mechanism this row
   must reuse, not duplicate — see `.docs/workflows/sdlc/phases/02/agent-workflows.md`'s
   clarification-lifecycle row and `evidence-model.md`'s review-approval rules)
4. The existing relationship-creation path (`RelationshipAssertionService`) that an
   accepted proposal must write through, not a new bespoke write path

## Objective

A high-similarity pair becomes a reviewable proposal, never an automatic
relationship.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| The proposal record type, generation mechanism, and review/accept/reject commands | Nothing new in this step |

## Numbered delivery steps

1. **Design:** Write `domain-model.md`'s proposal record shape (candidate pair,
   similarity score, proposed predicate, status: `proposed`/`accepted`/`rejected`)
   and `commands.md`'s propose/review/accept/reject commands; reconcile against
   Phase 02's clarification/review mechanics rather than building a second review
   mechanism.
2. **Implementation:** Add the proposal record type, generation (from a similarity
   threshold, operator-triggered, not automatic background creation), and the
   review/accept/reject commands; an accepted proposal creates a real governed
   relationship through the existing relationship-creation path, with the proposal
   retained as provenance.
3. **Tests/audit:** Add a fixture proving a proposal never becomes a governed
   relationship without an explicit accept action; a fixture proving a rejected
   proposal leaves no relationship.
4. **Commit:** `P5B-09-semantic-link-proposals: Add semantic-link proposal workflow`.

## Explicit non-goals for this step

Do not implement embedding/model migration (P5B-10) or the retrieval evaluation
runner (P5B-11) — this row only adds the proposal/review/accept/reject workflow.

## Definition of done

- `P5B-09` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- No fixture anywhere in the suite creates a governed relationship from a proposal
  without an explicit accept action.
