# Vector Repository Summary

## Purpose

**Vector** is a Node.js command-line application (`vector`) that provides a
durable, versioned semantic database for coding agents. It stores structured
records, their version history, governed relationships, schemas, assertions,
and temporal lifecycle state in PostgreSQL. Its intended use is to preserve
traceable, queryable project/domain knowledge—such as requirements, decisions,
evidence, and delivery artifacts—across agent runs.

It is a CLI and persistence/runtime library, **not** a web service or UI.
Source files, Git, CI, issue trackers, and deployment systems remain external
authorities; Vector records durable observations and relationships about them.

## Core functionality

### Versioned records and namespaces

- Create, retrieve, list, update, delete, restore, and inspect the history of
  logical records. A logical record can have multiple immutable versions.
- Isolate data by namespace; manage namespaces with `namespace create`,
  `namespace list`, `namespace use`, and `namespace delete`.
- Support human-readable and JSON output, global `--dry-run` planning, and
  machine-oriented errors/output for agent automation.
- Initialize/reset database structures and installed core definitions with
  `init`; inspect readiness with `doctor`.

### Schema and relationship governance

- Register, inspect, validate, version, restore, and revalidate JSON Schema
  definitions for record logical types (`schema ...` commands).
- Install relationship-definition policies and create/list/delete governed
  relationships (`relate`, `relationships`, and
  `relationship definition install`).
- Enforce relationship endpoint, ownership, predicate, lineage, and
  cross-namespace policies. `lineage` and `explain` expose traceability and
  relationship reasoning.
- Persist generic relationship assertions and evidence references, with
  validation and audit/lint infrastructure.

### Retrieval and embeddings

- Search records by **semantic/vector** similarity (the default), full-text
  **keyword** search, or **hybrid** vector-plus-keyword search.
- Filter search results by namespace, logical type, tags-any/tags-all, and
  limit.
- Generate record embeddings through the implemented OpenRouter provider.
  It uses the OpenRouter embeddings API, supports batched inputs and bounded
  retry/backoff for transient/rate-limit responses.

### Temporal and transfer operations

- Maintain canonical temporal history and lifecycle state for relationships,
  including close, correct, dispute, and supersede transitions.
- Read bounded temporal relationship views at valid-time/recorded-time cuts;
  compare scopes/versions with `temporal diff`.
- Verify or rebuild temporal read-model projections and surface projection or
  repair backlog through `doctor`.
- Export/import complete, version-aware JSONL datasets atomically. The
  `--temporal` form includes complete temporal history and projection metadata.

### CLI extensibility and module lifecycle

- Auto-discovers built-in TypeScript command modules.
- Supports externally supplied command modules through `VDB_COMMAND_PATHS`.
  Custom commands must declare API version 1 and an input JSON Schema; command
  names cannot collide with built-ins or other modules.
- Runs ordered JSON command files with `--command-file`; each entry is parsed
  and JSON-Schema-validated before execution, and execution stops on the first
  failure.
- Introspects installed commands and schemas through `command list`,
  `command schema`, and `command module list`.
- Installs, lists, shows, validates, and diagnoses trusted domain modules.
  Executable module sources are verified against configured trusted local roots,
  optional package-resolution policy, and integrity requirements before use.

## Built-in command families

The core source currently defines these command families:

| Area | Commands / capabilities |
| --- | --- |
| Records | `add`, `get`, `list`, `update`, `delete`, `restore`, `history` |
| Search | `search` (vector, keyword, hybrid) |
| Relationships | `relate`, `relationships`, `lineage`, `explain`, `relationship definition install` |
| Schemas | `schema list/show/register/validate/history/restore/revalidation-report` |
| Namespaces | `namespace create/list/use/delete` |
| Modules | `module install/list/show/validate/diagnose` |
| CLI metadata | `command list/schema/module list` |
| Operations | `init`, `doctor`, `export`, `import` |
| Temporal | `temporal relationships/diff`, relationship close/correct/dispute/supersede, projection rebuild/verify |

Exact accepted input shapes are available from `vector command schema <name>`.

## Included domain modules

### Core bootstrap module

Core definitions are installed as part of application initialization. They
define schemas for schemas themselves, module-installation records,
relationship-type definitions, and relationship assertions, plus generic,
evidentiary, and system-managed revision relationship policies.

### Optional SDLC module

`modules/sdlc` is a trusted, installable domain module (`id: sdlc`, version
`1.0.0`) for software-delivery lifecycle knowledge. It is only active after
the operator configures it as a trusted installation candidate and installs it
into a namespace; it is not automatically present in a fresh core runtime.

When active, it contributes schemas, relationship policies, validation,
applicability, and audit providers for delivery artifacts such as requirements,
features, work items, change requests, decisions, repositories, code
artifacts/snapshots, execution runs/results, evidence, reviews, external
references, Git observations, and clarification requests. It also provides
commands for:

- generic SDLC record/relationship operations and traceable context/audits;
- snapshot capture/verification and Git commit/ref observation ingestion;
- execution-run ingestion and assertion planning;
- evidence attestation, verification, assertion, state reporting, and audit
  findings;
- review ingestion and invalidation reports;
- clarification requests/answers/gates, lifecycle views, handoff, and
  idempotent planning conveniences;
- SDLC temporal revalidation.

The SDLC catalog contains **18 Phase 1-enabled** and **23 Phase 2-enabled**
definitions (record and relationship policies). It also contains **15
future-reserved** vocabulary entries. Reserved entries are not a promise of
runtime support; agents must use only catalog-enabled definitions and commands
available in the active CLI registry.

## Runtime dependencies

### Required application runtime

| Dependency | Requirement / version in this repository | Role |
| --- | --- | --- |
| Node.js | `>=18.0.0` | Executes the ESM TypeScript/compiled CLI; Node 18 also supplies the required `fetch` runtime. |
| PostgreSQL | PostgreSQL 17 in the supplied local stack | Durable storage, transactions, full-text querying, migrations, and projections. |
| pgvector | 0.8.2 in the supplied local stack | Vector storage and similarity search. |
| Apache AGE | 1.6.0 in the supplied local stack | PostgreSQL graph extension used by the graph-oriented runtime. |
| OpenRouter API access | Required for embedding-backed record writes and semantic search | Default embedding provider; default model is `openai/text-embedding-3-small` with 1536 dimensions. |

The default configuration names `openrouter`, `openai`, and `local` embedding
provider modes, but the implemented provider in this repository is
`OpenRouterEmbeddingProvider`; do not assume the other modes are operational
without inspecting/adding their runtime implementations.

### Direct production npm dependencies

| Package | Version range | Role |
| --- | --- | --- |
| `pg` | `^8.22.0` | PostgreSQL client. |
| `yargs` | `^17.7.2` | CLI parsing and command registration. |
| `ajv` | `^8.20.0` | JSON Schema validation for command inputs and domain schemas. |
| `cli-table3` | `^0.6.5` | Human-readable tabular CLI output. |

TypeScript, `tsx`, `ts-node`, Vitest, ESLint, and type packages are development
or build/test dependencies. The package entry point prefers compiled
`dist/cli/main.js`; in a source checkout, `bin/vector.js` falls back to running
the TypeScript entry point through the installed TypeScript runner.

## Configuration and local development

Configuration is merged in this precedence order: defaults, a local/user JSON
config file (`.vdbrc`, `.vdbrc.json`, `vdb.config.json`, or user equivalents),
`VDB_*` environment variables, then CLI-supplied configuration.

Key environment variables:

- Database: `VDB_DB_HOST`, `VDB_DB_PORT`, `VDB_DB_NAME`, `VDB_DB_USER`,
  `VDB_DB_PASSWORD`, `VDB_DB_SSL`.
- Embeddings: `VDB_EMBEDDING_PROVIDER`, `VDB_EMBEDDING_MODEL`,
  `VDB_EMBEDDING_API_KEY`, `VDB_EMBEDDING_BASE_URL`, and
  `VDB_EMBEDDING_DIMENSIONS`.
- Module trust policy: `VDB_MODULE_TRUSTED_LOCAL_ROOTS`,
  `VDB_MODULE_ALLOW_PACKAGE_RESOLUTION`, and
  `VDB_MODULE_REQUIRED_INTEGRITY` (plus installation candidates in JSON
  config).
- External command discovery: `VDB_COMMAND_PATHS`.

The checked-in Docker Compose setup builds a localhost-only PostgreSQL 17 image
with AGE 1.6.0 and pgvector 0.8.2. Copy `.env.example` to `.env`, set a local
database password, then use `docker compose up --build --wait`. It provisions
the `vdb` and `vdb_test` databases with the required extensions. Initialize an
application database with `vector init --json` (or the documented `npx tsx`
invocation) and confirm readiness with `vector doctor --assert-healthy --json`.

## Agent guidance and limitations

- Treat PostgreSQL plus `vector` and `age` extensions as mandatory for normal
  operation; CLI startup opens the configured database runtime.
- Configure an embedding API key before relying on embedding-backed writes or
  semantic retrieval. `doctor` reports embedding readiness without issuing an
  embedding request.
- Use `--json` for automation, `--dry-run` before mutations, and command-file
  execution for validated, ordered batches.
- Preserve namespace and exact-version references in agent workflows. Temporal
  projection views can lag; canonical temporal reads are the forensic source of
  truth when diagnostics report lag, failed work, or repairs.
- Do not infer that an SDLC schema/relationship artifact is usable solely
  because it exists on disk. Consult its module-catalog install status and the
  active command registry.

## Evidence used for this summary

This document reflects the checked-in implementation and configuration,
principally `/home/michael/src/personal/vector/package.json`,
`/home/michael/src/personal/vector/src/commands/`,
`/home/michael/src/personal/vector/src/core/`,
`/home/michael/src/personal/vector/modules/`,
`/home/michael/src/personal/vector/compose.yaml`, and
`/home/michael/src/personal/vector/docs/development-postgres.md`.