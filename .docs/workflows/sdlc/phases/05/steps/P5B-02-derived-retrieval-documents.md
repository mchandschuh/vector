# Step P5B-02 — Relationship-aware derived retrieval documents

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5B-02`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-11` proven (per `todo.md`'s "Two ordered checkpoints" section and
the Phase 5B section header's prerequisite note), and `P5B-01` proven.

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

1. `.docs/workflows/sdlc/phases/05/decisions.md#P5-D7` (derived documents are
   accelerators, never proof)
2. `phases/05/domain-model.md` (extend the derived-document shape started by P5B-01
   with its own new section; reconcile against `domain-model.md`'s existing
   version-embedding identity section)
3. `phases/05/data-flows.md` (write this doc as part of step 1 if not yet present)
4. `.docs/workflows/sdlc/sdlc_deep_research.md#14.4` (relationship-aware derived
   retrieval documents requirement)
5. `.cline/skills/process/SKILL.md` §9 (module-database boundary rule, for deciding
   whether storage is generic core or module-owned)
6. Phase 02's assertion change-detection seam (the invalidation trigger this row must
   reuse, not reimplement)

## Objective

Implement disposable, graph-context-enriched derived retrieval documents with exact
source provenance, invalidated when any source assertion changes.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| The generic derived-retrieval-document storage/invalidation contract | SDLC-specific derived-document templates (e.g. "Requirement X is implemented by Y, validated by Z"), if any are added in a later row |

## Numbered delivery steps

1. **Design:** Write `domain-model.md`'s derived-document shape: `sourceAssertionIds`,
   `sourceVersionIds`, `sourceWatermark`, valid/transaction scope, embedding
   model/version, algorithm version (per P5-D7); write `data-flows.md`'s generation/
   invalidation flow reusing Phase 02's assertion change-detection seam.
2. **Implementation:** Add the derived-document generation service and its storage
   (reusing generic `logical_records`/`record_versions` per the module-database-
   boundary rule if module-specific; core if generic) and the invalidation trigger
   tied to source-assertion changes.
3. **Tests/audit:** Add a fixture proving a derived document is generated with exact
   source provenance; a fixture proving it is invalidated/rebuilt after its source
   assertion changes; a fixture proving no evidence-applicability check accepts a
   derived document as proof (P5-D7).
4. **Commit:** `P5B-02-derived-retrieval-documents: Add relationship-aware derived retrieval documents`.

## Explicit non-goals for this step

Do not implement impact indexes/traceability matrices (P5B-03), context bundles
(P5B-04), or retrieval safety wiring for this generation path (P5B-12, which wires
`CrossNamespacePolicy.canTraverse` into this row's generation path) — this row only
adds the derived-document mechanism itself.

## Definition of done

- `P5B-02` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- No command/audit accepts a derived document as satisfying an evidence-
  applicability check that requires an assertion.
