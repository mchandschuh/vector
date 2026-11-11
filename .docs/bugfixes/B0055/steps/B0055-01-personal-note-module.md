---
schema: vector-bugfix-step/v1
bugfixId: B0055
stepUid: B0055-01-personal-note-module
orderKey: "01000000"
hierarchyDepth: 1
mode: atomic
scopeState: pending
decompositionState: not-applicable
---

# B0055-01 — Add the personal module with one note record type

## Status

`implementation-completed-evidence-incomplete`

## Objective

Implement the smallest useful personal-domain vertical slice: a trusted module
named `personal` that contributes exactly one normalized personal knowledge record
type named `note`.

The slice must use the generic Vector module, schema, record, namespace, search, and
installation mechanisms. It must not add a new intake domain or conflate raw input
reception with personal knowledge.

## In scope

- Create `/home/michael/src/personal/vector/modules/personal/`.
- Add `module-catalog.json` with exactly one enabled `note` record definition.
- Add a trusted `index.mjs` exporting `vdbDomainModule`.
- Add one module-owned `note` record schema definition.
- Add colocated unit tests for the schema/module contribution.
- Add a PostgreSQL-backed module integration/audit fixture if existing generic
  module/runtime audits do not provide the required persistence proof.
- Prove the generic CLI path:

  ```bash
  vector namespace create <namespace>
  vector module install personal --namespace <namespace>
  vector add --namespace <namespace> --type note --title "..." --content "..."
  ```

- Prove retrieval/versioning/rejected-write behavior through generic services.

## Explicit non-goals

- No intake or ingestion module.
- No raw/unstructured input envelope.
- No source adapter, imported-file, transcript, or message schema.
- No extraction, categorization, labeling, or linking behavior.
- No first-class tag, concept, entity, claim, source, or classification records.
- No note relationships, cross-module relationships, or cross-namespace policy.
- No custom `personal note create` or `personal note capture` command.
- No embedding/provider/LLM/AgentWork/workflow behavior.
- No personal project, task, goal, journal, health, finance, privacy, retention,
  mobile, notification, or synchronization model.
- No PostgreSQL migration and no personal-specific production branch in `src/core`.

## Domain boundary

The future intake domain receives and preserves heterogeneous inputs, input/source
metadata, normalization state, extraction candidates, and materialization provenance.
The `personal` module begins only at the normalized personal-knowledge boundary and
owns the meaning of `note`.

An intake record may eventually produce or reference a `personal.note`, but that
integration is a separate future task and is not represented by this step.

## Initial record and CLI contract

The module contributes:

```text
moduleId: personal
moduleVersion: 1.0.0
logicalType: note
```

The initial user-facing surface remains generic:

```bash
vector add \
  --namespace <namespace> \
  --type note \
  --title "A note" \
  --content "Normalized personal knowledge."
```

The schema must reuse the normal Vector record envelope and impose only the
smallest note-specific requirements supported by the existing record contract.
It must not add intake fields such as `source`, `ingestionStatus`, `extractedFrom`,
`confidence`, or `classification`.

## Dependencies

- `/home/michael/src/personal/vector/src/core/modules/domainModule.ts`
- Generic module loading, installation, and source-integrity validation.
- Generic schema-definition and record-validation services.
- Generic namespace, record lifecycle, search, and relationship platform behavior.
- Existing module catalog and definition-artifact audits.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0055/README.md`
- `/home/michael/src/personal/vector/.cline/skills/process/SKILL.md`
- `/home/michael/src/personal/vector/.cline/skills/bugfixes/SKILL.md`
- `/home/michael/src/personal/vector/.cline/skills/domain-module-development/SKILL.md`
- `/home/michael/src/personal/vector/.cline/skills/schemas/SKILL.md`
- `/home/michael/src/personal/vector/src/core/modules/domainModule.ts`
- `/home/michael/src/personal/vector/src/commands/add.command.ts`
- `/home/michael/src/personal/vector/src/commands/module-install.command.ts`
- `/home/michael/src/personal/vector/modules/temporal-portability-audit/index.mjs`
- `/home/michael/src/personal/vector/modules/temporal-portability-audit/module-catalog.json`
- `/home/michael/src/personal/vector/modules/sdlc/schemas/definitions/records/sdlc-record-planning-issue.definition.json`
- `/home/michael/src/personal/vector/modules/sdlc/module-catalog.json`

## Implementation requirements

1. Keep all module source, schema artifacts, fixtures, and tests under
   `/home/michael/src/personal/vector/modules/personal/`.
2. Export a valid `vdbDomainModule` with no commands, relationship definitions,
   validators, or providers unless the generic module contract requires an empty
   contribution explicitly.
3. Register exactly one `ModuleSchemaDefinition` targeting `note`.
4. Keep the module catalog synchronized with the definition artifact.
5. Author the schema as Draft 2020-12 with complete descriptions, valid examples,
   and executable negative examples for real rejection behavior.
6. Do not edit `src/core` for the `personal` module ID, `note` type, or any personal
   predicate.
7. Do not add a module-owned database migration.

## Test and review obligations

### Unit

- Valid note examples pass the real schema validator.
- Missing required note data fails validation.
- Unknown note-domain fields fail according to the closed schema contract.
- The module exports exactly one schema contribution and no unplanned domain
  contributions.

### CLI/module runtime

- The module is trusted-loaded and installed into a temporary namespace.
- Generic `vector add --type note` persists a valid note.
- The note is retrievable through generic `get`, `list`, and `search` behavior.
- Generic record versioning preserves note history.
- Invalid note input produces no persisted record.
- Module disable/removal and namespace teardown leave no generated state.

### Boundary review

- No intake vocabulary or ingestion behavior appears in the module.
- No extraction, classification, labeling, or linking claim is made.
- No personal-specific core production branch exists.
- No unrelated worktree path is staged or committed.

## Promotion gate

B0055-01 is proven only when the module catalog, schema, trusted runtime, generic
CLI persistence path, invalid-write integrity, versioning, and teardown/absence
evidence all pass at their required tiers.

Schema/unit evidence alone cannot prove module installation, fresh-process CLI
routing, PostgreSQL persistence, or teardown.

## Commit

```text
B0055-C02: Add the personal note domain module
```

The implementation commit must contain only the module artifacts, tests, required
generated/catalog artifacts, and the implementation dossier owned by this step.