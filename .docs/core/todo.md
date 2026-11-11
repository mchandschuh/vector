# Vector CLI Implementation Todo List

This document outlines the features to implement based on `.docs/vector-deep-research-report.md`.

> Status audited against repository code and strict validation on **2026-07-26**.

## Current State

### Implemented Commands (23/27)
- ✅ add
- ✅ delete
- ✅ get
- ✅ history
- ✅ init
- ✅ doctor
- ✅ command list
- ✅ command schema
- ✅ command module list
- ✅ lineage
- ✅ explain
- ✅ list
- ✅ relate
- ✅ restore
- ✅ relationships
- ✅ search
- ✅ update
- ✅ schema list
- ✅ schema show
- ✅ schema register
- ✅ schema validate
- ✅ schema history
- ✅ schema restore

### Existing Services
- **RecordService** - create, get, list, update, delete, restore, getHistory
- **RelationshipService** - create, listByRecord, listOutgoing, listIncoming, delete
- **PostgresStorageProvider** - storage operations with transactions
- **PostgresSearchProvider** - vector and keyword search
- **OpenRouterEmbeddingProvider** - embedding generation
- **Error + Output Foundation** - `VdbErrorCode`, `DefaultErrorMapper`, `JsonOutputFormatter`, `HumanOutputFormatter` with `cli-table3` table rendering (implemented under `src/core/contracts/`)
- **Contracts** - StorageProvider, SearchProvider, EmbeddingProvider, Clock, IdGenerator, etc.

---

## Implementation Order

### Phase 1: Error Handling & Output (Foundation)
*Prerequisites: None - these are needed by all subsequent work*

**Status: Detailed plan available at `.docs/core/core_phase_01_detailed.md`**

- [x] Add error codes (`VdbErrorCode` in `src/core/contracts/ErrorMapper.ts`)
- [ ] Add VdbError class (`src/core/errors/VdbError.ts`) *(intentionally deferred: error codes and mapper exist, but errors remain plain typed objects/classes)*
- [x] Add DefaultErrorMapper (`src/core/contracts/ErrorMapper.ts`)
- [x] Add JsonOutputFormatter (`src/core/contracts/OutputFormatter.ts`)
- [x] Add HumanOutputFormatter (`src/core/contracts/OutputFormatter.ts`) *(uses `cli-table3` table formatting)*
- [x] Add cli-table3 package
- [x] Update HumanOutputFormatter to use cli-table3
- [x] Add result envelopes (`src/core/output/envelopes.ts`)

### Phase 2: Schema System
*Prerequisites: Phase 1*

**Status: Detailed plan available at `.docs/core/core_phase_02_detailed.md`**

- [x] Add `ajv` package
- [x] Add SchemaService
- [x] Add SchemaValidator
- [x] Add SchemaResolver
- [x] Update RecordService to validate on add/update
- [x] Add schema list command
- [x] Add schema show command
- [x] Add schema register command
- [x] Add schema validate command
- [x] Add schema history command
- [x] Add schema restore command (`--schema-version` avoids global `--version` collision)
- [x] Seed built-in meta-schemas *(implemented via `src/core/storage/postgres/sql/003_builtin_meta_schemas.sql`, executed by `PostgresStorageProvider.migrate()`)*

### Phase 3: Namespace System & Default Record Types
*Prerequisites: Phase 1*

**Status: Detailed plan available at `.docs/core/core_phase_03_detailed.md`**

- [x] Add NamespaceService
- [x] Add namespace create command
- [x] Add namespace use command
- [x] Add namespace list command
- [x] Create default record type schemas (`decision`, `note`, `log_entry`, `schema`, `namespace`, `system-config`) *(central catalog: `src/core/schemas/defaultSchemas.ts`)*
- [x] Update init to load default schemas *(idempotent installer upgrades legacy bootstrap definitions once, then reports unchanged schemas)*
- [x] Add timestamp field to all records *(system-owned `metadata.timestamp` is inserted before schema validation and persistence)*

### Phase 4: Explain & Relationships Commands
*Prerequisites: Phase 1, existing RelationshipService*

**Status: Implemented and audited at `.docs/core/core_phase_04_detailed.md`; direct relationships are same-namespace-only and lineage requires explicit opt-in.**

- [x] Add explain command *(loads full record context, direct relationships, and optional exact keyword-search score)*
- [x] Add relationships command *(grouped, directional direct relationships; lineage is opt-in)*

### Phase 5: Lineage Command
*Prerequisites: Phase 1, existing RecordService*

**Status: Implemented and audited at `.docs/core/core_phase_05_detailed.md`. Version provenance is system-managed and anchored to immutable record-version IDs; user-created `lineage` relationships are rejected.**

- [x] Add `RecordService.getLineage()` + lineage types (DAG: nodes + edges)
- [x] Add lineage command (`--depth` default 20, `--active-only`)

### Phase 6: Doctor Command
*Prerequisites: Phase 1*

**Status: Implemented and audited at `.docs/core/core_phase_06_detailed.md`.**

- [x] Add doctor command (health checks: config, DB, pgvector, migrations, namespace, embeddings) *(read-only health report; it never runs migrations, creates namespaces, or sends an embedding request)*

### Phase 7: Command Introspection
*Prerequisites: Phase 1*

**Status: Implemented and audited at `.docs/core/core_phase_07_detailed.md`.**

- [x] Add command list
- [x] Add command schema
- [x] Add command module list *(the populated `InMemoryCommandRegistry` is passed through the CLI adapter to each command context)*

### Phase 8: Advanced Features
*Prerequisites: Phases 1-7*

**Status: Implemented and audited at `.docs/core/core_phase_08_detailed.md`.**

- [x] Add command-file execution support *(runner-level `--command-file` accepts object/array forms, processes paths/entries sequentially, stops on first failure, and can invoke every registered built-in or custom command)*
- [x] Add custom command module loading (VDB_COMMAND_PATHS)
- [x] Add JSON schema validation for commands *(declared `inputSchema` validates normalized input before `run` for CLI and command-file execution)*

### Quality & Product-Policy Follow-up
*Tracked separately from delivered command surfaces; required before claiming comprehensive production validation.*

- [x] Define and surface the no-schema write policy (`unvalidated` status is returned when no applicable schema is resolved)
- [x] Define/test local-schema versus default-schema precedence and duplicate target-schema policy *(local resolution wins, then `default`; a partial unique index protects newly managed active schemas per namespace/type while migration 006 reconciles legacy duplicates)*
- [x] Normalize structured schema-validation errors across add, update, and validate paths *(all schema-invalid write/assertion paths now return `SCHEMA_VALIDATION_FAILED` with `details: { targetLogicalType, namespace, schemaLogicalId?, schemaVersion?, errors }`; strict audit coverage proves parity)*
- [ ] Add schema-identity and full legacy-record migration audits **← next implementation action** *(malformed-definition rejection, deterministic local/default binding, concurrent target registration, restore-write behavior, and structured validation errors are covered by strict audits; legacy migration coverage remains)*
- [x] Add the semantic-search and embedding-lifecycle audit (semantic/hybrid modes, retry, re-embedding, filters, redaction, score parity)
- [x] Extend hermetic fixture teardown/repeatability coverage to the default-schema, namespace, schema-lifecycle, and relationships/explain audits
- [ ] Define remaining relationship lifecycle policy (delete/update and historical-version semantics; system-managed lineage protection and atomic duplicate-edge creation are implemented and audited)

#### Completion Gate After the Next Action

- [x] Add concurrency/invariant coverage for competing record writers where PostgreSQL constraints enforce the outcome. Record updates lock the logical-record row before allocating a successor version; a partial unique index prevents more than one current version per logical record. `update --if-version <n>` provides explicit optimistic concurrency and returns `VERSION_CONFLICT` without mutation for stale writers. Strict audits now also prove concurrent first target-schema registration yields one winner and one `ALREADY_EXISTS`, while the database-level `uq_relationships_identity` constraint makes duplicate relationship creation atomic and maps the loser to `VALIDATION_FAILED`.
- [x] Add an ESLint configuration and rerun the full quality gate (`npm run lint`, `npm run typecheck`, and the full Vitest suite pass; on 2026-07-26, `npm run test:all` passed all 10 strict operator audits).

---

## Implementation Guidelines

1. **Service First**: Always implement the service layer before the command
2. **Test Coverage**: Each service should have unit tests before the command is implemented
3. **Contracts**: Use the existing contract interfaces in `src/core/contracts/`
4. **Consistency**: Follow the patterns established in existing commands and services
5. **Testing standard**: Follow `.cline/skills/unit-testing/SKILL.md`. Every completed command family needs unit coverage plus a verbose `scripts/test/{feature}_test.js` audit script covering help, behavior, expectations, invariants, and rejected-write state integrity. Run its `--strict` mode before declaring the feature complete. The doctor implementation follows this pattern via `npm run test:doctor`.
6. **Default schema audit**: Run `npm run test:default-schemas` to prove idempotent initialization, schema catalog completeness, the self-hosting `schema_schema` invariant for every current schema record (including itself), system timestamp ownership, default-schema fallback, and rejected-write integrity.
7. **Definition artifact audit**: Run `npm run audit:definitions` before loading or installing module-owned definitions. It validates every `modules/*/schemas/definitions/**/*.definition.json` artifact with the production Draft 2020-12 `SchemaValidator`, including core meta-schema compilation, module-root ownership, stable-ID uniqueness, materialized definition validity, and embedded record-schema compilation.
8. **Relationships/explain audit**: Run `npm run test:relationships-explain` (or `npm run test:all`) to prove help coverage, directional category grouping, lineage filtering, truthful query-score behavior, and rejected-read integrity.
9. **Lineage audit**: Run `npm run test:lineage` (or `npm run test:all`) to prove version-DAG construction, cross-record traversal, active filtering, error mapping, and fixture teardown.
10. **Command introspection audit**: Run `npm run test:command-introspection` to prove all help surfaces, registry discovery, capability metadata, and unknown-command error mapping.
11. **Advanced-features audit**: Run `npm run test:advanced-features` to prove external module discovery, command-file sequencing, and pre-execution JSON Schema rejection.
12. **Module-contract audit**: Run `npm run audit:module-contracts` to prove the
    domain-neutral public module contracts and deterministic in-memory registry only.
    Its documented non-goals (trusted source resolution/import, persistent install,
    startup reload, module routing, and runtime diagnostics) are tracked in
    `.docs/workflows/sdlc/phases/01/todo.md`; do not treat this audit as runtime module
    installation evidence.
13. **SDLC module operator audit**: Run `npm run audit:sdlc-module` to prove the
    trusted installed SDLC module's actual CLI surface: fresh-process reload, all
    `sdlc` façade help/JSON routes, valid governed writes, endpoint and cycle rejection
    with read-after-rejection non-persistence, bounded context/audit output, and
    generated namespace teardown.

## Command Dependencies

| Command | Required Services |
|---------|------------------|
| schema list | SchemaService |
| schema show | SchemaService |
| schema register | SchemaService |
| schema validate | SchemaService, SchemaValidator |
| schema history | SchemaService |
| schema restore | SchemaService |
| namespace create | NamespaceService |
| namespace use | NamespaceService |
| namespace list | NamespaceService |
| relationships | RelationshipService |
| lineage | RecordService, RelationshipService |
| explain | RecordService, RelationshipService |
| doctor | StorageProvider, EmbeddingProvider |
| command list | CommandRegistry |
| command schema | CommandRegistry |
| command module list | CommandRegistry |