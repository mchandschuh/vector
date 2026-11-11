# generate Phase 05 detailed step prompts

You are authoring the `.docs/workflows/sdlc/phases/05/steps/` package: 24
standalone, agent-executable step prompt files, one per row in
[`todo.md`](./todo.md), in the same spirit and exact format as the
existing Phase 04 package
([`.docs/workflows/sdlc/phases/04/steps/`](../04/steps/)). This is a
**one-time authoring session, not an implementation session.** Writing a
step file is not the same as executing it: you must not implement any
todo-row's actual behavior, must not flip any `todo.md` checkbox, must not
write any of the still-nonexistent Phase 05 design documents
(`interfaces.md`, `persistence.md`, `migrations.md`, `domain-model.md`,
`data-flows.md`, `commands.md`, `examples.md`, `validation.md`,
`audit-matrix.md`, `test-plan.md`), and must not touch Phase 01–04 files.
The deliverable is exactly 24 new markdown files plus, if useful, a small
edit to `steps/README.md` if you find its existing execution-order table
inconsistent with what you actually produce (it should not be — treat any
inconsistency you find as a bug in one of the two and resolve it, favoring
`todo.md` as authoritative per the process skill's evidence rules).

## Why this matters

Phase 04's `steps/` package is what let `automation/step_iterator.js`
(the generalized successor to `scripts/phase4_iterate.js`) drive an
unattended plan→act agent loop through all 13 Phase 04 rows to closure —
see `.docs/long-term-planning/phase4_iterate_supervised_run_2026-09-11.md`
for the real, completed run this produced. Phase 05's step package is the
prerequisite for the same kind of unattended run against Phase 05's 24
rows. A step file that is vague, that expands scope beyond its owning
`todo.md` row, or that cites a document/prerequisite incorrectly will
directly cause a bad automated run later — this session's care determines
that run's quality.

## Required reading, in order

1. [`README.md`](./README.md) — Phase 05 purpose, current-source
   reconciliation (what already exists vs. what's new), ownership
   boundary, in-scope list, both phase gates (5A and 5B).
2. [`decisions.md`](./decisions.md) — all eight `P5-D#` decision
   drafts and the adoption rule. Every step file that touches a decision's
   subject matter must cite the exact `P5-D#` anchor(s) it depends on.
3. [`todo.md`](./todo.md) — all 24 rows in full. Each row already
   contains an Objective sentence, a boundary hint, and its four numbered
   delivery steps (Design/Implementation/Tests-audit/Commit) in compact
   form. Your job is to expand each row into its own standalone file —
   **never to invent content the row doesn't already imply.** If a step
   file needs a fact the row doesn't state, that is a sign the row itself
   is underspecified; note it in your session's own working notes rather
   than silently inventing scope.
4. [`steps/README.md`](./steps/README.md) (this phase's own steps-package
   README) — the execution-order table (all 24 IDs with their
   dependencies), the two-id-family (`P5A-*`/`P5B-*`) convention, and the
   `automation/step_iterator.js` `--id-pattern` usage note. Treat its
   dependency column as the source of truth for each file's
   `Prerequisite:` line unless you find and fix an inconsistency.
5. Phase 04 exemplars — read these as the format you are matching, not as
   content to copy verbatim:
   - [`../04/steps/P4-01-decisions-and-adoption.md`](../04/steps/P4-01-decisions-and-adoption.md)
     — a decision-adoption row (matches `P5A-01`'s shape).
   - [`../04/steps/P4-04-cross-namespace-assertion-creation.md`](../04/steps/P4-04-cross-namespace-assertion-creation.md)
     — a blocking implementation row that cites a design doc
     (`validation.md`) not yet written at generation time, with the exact
     phrasing for that ("write this doc as part of step 1 if not yet
     present, or reconcile if present").
   - [`../04/steps/P4-08-shared-library-impact-query.md`](../04/steps/P4-08-shared-library-impact-query.md)
     — a row that must reuse an earlier step's own future output
     ("Step `P4-07`'s authorization-filter output (this query must reuse
     it, not reimplement authorization)") rather than re-deriving it.
   - [`../04/steps/P4-11-audit-matrix.md`](../04/steps/P4-11-audit-matrix.md)
     — an audit-matrix row (matches `P5A-10`'s shape).
   - [`../04/steps/P4-13-phase-gate.md`](../04/steps/P4-13-phase-gate.md)
     — a phase-gate row: evidence-only, explicit "no new implementation"
     boundary, explicit "route any gap to its owning row" rule (matches
     both `P5A-11` and `P5B-13`'s shape).
6. [`.cline/skills/process/SKILL.md`](../../../../../.cline/skills/process/SKILL.md)
   — dossier discipline and evidence-tier rules; your own session needs a
   `.docs/current-task/` dossier scoped to "Phase 05 step generation," not
   to any one `P5A-*`/`P5B-*` row.
7. [`.cline/skills/domain-module-development/SKILL.md`](../../../../../.cline/skills/domain-module-development/SKILL.md)
   — the module-database-boundary rule that several Phase 05 rows'
   "Non-negotiable boundary" tables must reflect (the embedding queue is
   core-owned, never module-owned).
8. [`automation/README.md`](../../../../../automation/README.md) — so you
   understand how the step files you're writing will eventually be
   consumed by `automation/step_iterator.js`, even though running it is
   explicitly out of scope for this session.

## Exact template for every step file

Every one of the 24 files must use this section structure, in this order,
matching the Phase 04 exemplars exactly:

```markdown
# Step <ID> — <short title>

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `<ID>`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `<prior IDs from steps/README.md's dependency column>` proven.

## Required reading (in order)

1. <exact doc path, or "phases/05/<doc>.md (write this doc as part of step 1 if
   not yet present, or reconcile if present)" for a not-yet-written design doc>
2. ...

## Objective

<1 paragraph, derived directly from the todo row's bold summary sentence plus its
descriptive sentence — do not add scope the row does not already state.>

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| <from README.md's ownership-boundary table, narrowed to what this step actually touches> | <same> |

## Numbered delivery steps

1. **Design:** <expanded from the todo row's own "1. Design:" sentence>
2. **Implementation:** <expanded from the todo row's own "2. Implementation:" sentence>
3. **Tests/audit:** <expanded from the todo row's own "3. Tests/audit:" sentence>
4. **Commit:** <expanded from the todo row's own "4. Commit:" sentence, including
   the exact commit message the row names>

## Explicit non-goals for this step

<what this step must NOT do, usually naming the specific later/sibling row(s) that
own the adjacent work instead>

## Definition of done

- `<ID>` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- <any row-specific closing condition — e.g. a portability fixture, a boundary scan,
  a teardown/absence proof>
```

A step file is **not** an independent source of scope: it only executes the
numbered delivery steps already specified by its owning todo row and the
design documents it cites. If content you would need to write into a step
file isn't already implied by `todo.md`/`decisions.md`, do not invent it —
flag it in your session notes instead.

## Handling design documents that don't exist yet

Only `phases/05/README.md` and `phases/05/decisions.md` exist today. Every
other design document (`interfaces.md`, `persistence.md`, `migrations.md`,
`domain-model.md`, `data-flows.md`, `commands.md`, `examples.md`,
`validation.md`, `audit-matrix.md`, `test-plan.md`) is first written by
whichever row's own Design step names it, per `todo.md`'s "How to use this
implementation ledger" section. When a step file's "Required reading"
section needs to cite one of these:

- If this is the **first** row to touch that document, phrase it as
  `phases/05/<doc>.md` (write this doc as part of step 1 if not yet
  present) — matching `P4-04`'s exact phrasing for `validation.md`.
- If a **later** row also touches a document an earlier row already wrote,
  phrase it as `phases/05/<doc>.md` (reconcile against the `<earlier ID>`
  section already written) — matching `P4-04`'s "or reconcile if present"
  half of the same phrasing, and `P4-08`'s "Step `P4-07`'s
  authorization-filter output (this query must reuse it, not reimplement
  authorization)" pattern for citing an earlier step's own future runtime
  output rather than only its design doc.
- Cross-check `todo.md`'s own per-row "Design:" sentences — most rows
  already say which document(s) their Design step writes (e.g. `P5A-02`
  writes `interfaces.md`/`persistence.md`/`migrations.md`; `P5B-02` writes
  `domain-model.md` and `data-flows.md`). Use those to determine which row
  is "first" for each document.


## Two-gate, two-prefix awareness

Phase 05 has two ordered checkpoints sharing one `todo.md`/`steps/`
directory: `P5A-*` (embedding infrastructure) and `P5B-*` (retrieval
optimization). This has two concrete consequences for the files you write:

1. **Every `P5B-*` step file's `Prerequisite:` line must include `P5A-11`
   proven as a baseline**, in addition to whatever specific `P5B-*`
   dependencies `steps/README.md`'s table names for that row. `todo.md`
   states this rule explicitly in its "Two ordered checkpoints" section
   and again at the top of "## 2. Version-embedding identity and derived
   documents (Phase 5B)" — cite both.
2. **`P5A-11` and `P5B-13` are phase-gate rows**, not implementation rows.
   Follow `P4-13`'s exact pattern: `## Numbered delivery steps` item 2
   ("Implementation") must say "None; this row is evidence-only," item 1
   ("Design") is a re-read/reconciliation pass over prior rows' evidence,
   and "Explicit non-goals for this step" must state that any discovered
   gap is routed to its owning row's own separate commit, never folded
   into the gate commit. `P5A-11`'s gate criteria are the seven listed
   under `README.md`'s `### Phase 5A gate`; `P5B-13`'s gate criteria are
   all fourteen (seven Phase 5A + seven Phase 5B) criteria across both
   `### Phase 5A gate` and `### Phase 5B gate` sections, since `P5B-13` is
   the final gate for the whole phase, per `todo.md`'s own row text.

## Iteration procedure

Process the 24 rows in exactly the order `steps/README.md`'s execution-order
table lists them (this matches `todo.md`'s file order, but treat the table
as authoritative if you ever find a discrepancy — flag and resolve it
rather than silently picking one). For each row:

1. Re-read that row in full in `todo.md`, plus every `P5-D#` decision
   `decisions.md` cites for it, plus any earlier step file you already
   wrote that this row depends on (so its "Required reading" and
   "Non-negotiable boundary" sections stay consistent with what you
   actually wrote earlier, not just with what `todo.md` says in the
   abstract).
2. Write the step file using the exact template above.
3. Self-check the new file against its own "Definition of done" bullets
   before moving to the next row — a `Prerequisite:` line, a required-doc
   citation, or a commit-message quote that doesn't match `todo.md`/
   `steps/README.md` is a defect to fix immediately, not something to
   catch later.

After all 24 files exist, run one final cross-check pass:

- Every filename matches `steps/README.md`'s table exactly (24 files,
  correct names, no extras, no gaps).
- Every file's `Prerequisite:` line matches (or, for `P5B-*` rows, is a
  superset including `P5A-11` per the rule above) the dependency column
  in that same table.
- No file cites a sibling step ID that doesn't exist among the 24.
- No file's commit-message quote drifts from the exact message named in
  its `todo.md` row's own "4. Commit:" sentence.
- No file implies scope beyond what its owning `todo.md` row and cited
  `P5-D#` decisions actually state.

If this pass finds `steps/README.md`'s table itself was wrong (not just a
step file), fix `steps/README.md` too and note the correction in your
session's commit message.

## Commit instructions

This is a **single authoring pass, one commit**, matching Phase 04's exact
precedent: commit `0f2860c` added `README.md`, `decisions.md`,
`decision-adoption.json`, `reconciliation-ledger.md`, `todo.md`, and all 13
`P4-*.md` step files together, in one commit. Do the same here: stage all
24 new step files (plus `steps/README.md` only if you had to correct it)
and commit them together. Before committing:

- Run `git diff --check` and resolve anything it flags.
- Confirm `git status --short` shows only the 24 new step files (and,
  if applicable, `steps/README.md`) — no unrelated files, no accidental
  edits to `todo.md`/`decisions.md`/`README.md` (this session does not
  change those; if you found and needed to fix a genuine inconsistency in
  one of them, that is a separate, explicitly-justified exception you
  should call out plainly in your final response, not something to do
  silently).
- Refresh `.docs/current-task/{todo,notes,review}.md` for this session
  (scoped to "Phase 05 step generation," long-lived owner
  `phases/05/todo.md`, all 24 rows) per the process skill, and include
  that refresh in the same commit.
- Suggested commit message: `Add Phase 05 implementation steps` with a
  body listing the 24 step IDs and a one-line note on the two-checkpoint
  structure.

## Explicit non-goals for this session

- Do not implement any row's actual behavior (no queue migration, no
  worker command, no embedding-text builder, no derived documents —
  nothing under `src/`, `modules/`, or `tests/`).
- Do not flip any `todo.md` checkbox from `[ ]` to `[x]`.
- Do not write `interfaces.md`, `persistence.md`, `migrations.md`,
  `domain-model.md`, `data-flows.md`, `commands.md`, `examples.md`,
  `validation.md`, `audit-matrix.md`, or `test-plan.md` — those remain
  each owning row's own future Design-step deliverable, not this
  session's.
- Do not modify Phase 01–04 files, `.docs/decisions.md`, or
  `automation/step_iterator.js`.
- Do not run `automation/step_iterator.js` against the files you write —
  producing them is this session's deliverable, not exercising them.

## Definition of done for this session

- Exactly 24 new files exist under `phases/05/steps/`, one per `todo.md`
  row, each matching the template above.
- The final cross-check pass (see "Iteration procedure") found no
  unresolved discrepancy between the step files, `todo.md`, and
  `steps/README.md`.
- `git diff --check` passes on the staged commit.
- The `.docs/current-task/` dossier for this session is refreshed to
  `proven` and committed alongside the step files.
