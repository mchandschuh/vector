# Step P5B-04 — Context bundles and community summaries

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5B-04`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-11` proven (per `todo.md`'s "Two ordered checkpoints" section and
the Phase 5B section header's prerequisite note), and `P5B-02` proven.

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
   against P5B-01's/P5B-02's/P5B-03's existing sections)
2. `.docs/workflows/sdlc/sdlc_deep_research.md#14.9` (duplicate suppression and
   context compression: collapse unchanged fields, summarize repeated paths, full
   text only for top-ranked records)
3. `.docs/workflows/sdlc/sdlc_deep_research.md#19.7.2` (the open question on whether
   community summaries are warranted for this corpus's size/structure)

## Objective

Add compressed, task-scoped context bundles and corpus-level community summaries for
global queries.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| The generic context-bundle assembly mechanism (and community-summary mechanism, if warranted) | Nothing new in this step |

## Numbered delivery steps

1. **Design:** Write `domain-model.md`'s context-bundle shape (per §14.9's
   compression methods: collapse unchanged fields, summarize repeated paths, full
   text only for top-ranked records); assess whether community summaries are
   warranted for this corpus's size/structure before building them (the research
   report itself flags this as an open question, §19.7.2).
2. **Implementation:** Add context-bundle assembly; implement community summaries
   only if Design concludes they are warranted, otherwise document the negative
   finding and mark this sub-item deferred.
3. **Tests/audit:** Add a fixture proving a context bundle applies the compression
   rules from Design without losing top-ranked-record detail.
4. **Commit:** `P5B-04-context-bundles: Add context bundles and community-summary assessment`.

## Explicit non-goals for this step

Do not implement bounded graph expansion with semantic seeding (P5B-05) or context
token budgets/progressive disclosure (P5B-07, which is a distinct budget-enforcement
mechanism this row's bundle assembly may later compose with) — this row only builds
the bundle/summary assembly mechanism itself.

## Definition of done

- `P5B-04` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- If community summaries were found not warranted, the negative finding is
  documented and the sub-item is explicitly marked deferred, not silently dropped.
