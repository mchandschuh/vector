# Step P5A-01 — Adopt Phase 05 decisions

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5A-01`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).

## Required reading (in order)

1. `.docs/workflows/sdlc/plan.md` §11 (Phase 5 scope pointer)
2. `.docs/workflows/sdlc/phases/05/README.md` (current-source reconciliation, ownership
   boundary, both phase gates)
3. `.docs/workflows/sdlc/phases/05/decisions.md` (all eight `P5-D#` drafts and the
   adoption rule)
4. `.docs/decisions.md` §D9, §D10, §D11 (precedent for a new root decision-log entry)
5. `.docs/workflows/sdlc/phases/04/decisions.md` and its adoption-registry pattern
   (`P4-D#` → root `D11`)
6. `src/core/storage/RecordService.ts` (`embedCommittedRecord`/`createInTransaction`),
   `src/core/search/PostgresSearchProvider.ts`,
   `src/core/context/CurrentContextService.ts`, and
   `src/core/relationships/crossNamespacePolicy.ts` (the actual current contracts
   named in `README.md#current-source-reconciliation`)
7. `.docs/workflows/sdlc/phases/04/decision-adoption.json` (the `P4-D` adoption-registry
   pattern this row's Implementation step follows)

## Objective

Record core ownership of mandatory whole-record embedding, the generic embedding
queue, bounded-retry semantics, concurrent-worker safety, the model/provider-change
procedure, and the derived-document/retrieval-safety boundary as one implementation
baseline, by adopting `P5-D1` through `P5-D8`.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| Decision-adoption registry structure and audit input shape | Nothing SDLC-specific in this step |

## Numbered delivery steps

1. **Design:** Reconcile `decisions.md` P5-D1–P5-D8 against
   `RecordService.embedCommittedRecord`/`createInTransaction`,
   `PostgresSearchProvider`, `CurrentContextService`, and
   `CrossNamespacePolicy.canTraverse` (the actual current contracts named in
   `README.md#current-source-reconciliation`); record explicit adoption in the
   project decision log as a new root decision entry (expected `D12`) without
   changing Phase 02/03/04 guarantees. Record any unresolved question in
   `.docs/current-task/notes.md` rather than resolving it silently.
2. **Implementation:** Add a decision-adoption registry/audit input mapping each
   `P5-D` ID to its owner, constraints, affected routes, and authoritative document,
   following the `P4-D` adoption-registry pattern established by
   `phases/04/decision-adoption.json` (expect `phases/05/decision-adoption.json`);
   keep it documentation/audit metadata rather than an SDLC-specific branch under
   `src/core/`.
3. **Tests/audit:** Add `scripts/test/phase5_decision_adoption_test.js` and its
   `scripts/test/audit-manifest.json` entry; it must reject a missing adoption,
   mismatched owner, absent mandatory-embedding/queue/retry/concurrency rule, or a
   claim that an open operational question (`decisions.md#open-questions-retained`)
   is adopted. Run with `--strict`.
4. **Commit:** After the focused decision audit, `npm run check:audit-manifest`, and
   `git diff --check` pass, stage only decision/adoption/audit files and commit
   `P5A-01-decisions-and-adoption: Adopt Phase 05 embedding and retrieval decisions`.

## Explicit non-goals for this step

Do not implement the embedding-queue migration (P5A-02), the embedding-text builder
(P5A-03), any queue/worker/wait/status/doctor behavior, or any Phase 5B retrieval
mechanism — this step is decision adoption only.

## Definition of done

- `P5A-01` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- `.docs/decisions.md` has a new root entry (expected `D12`) citing all eight `P5-D`
  IDs with open questions explicitly retained, not silently resolved.
