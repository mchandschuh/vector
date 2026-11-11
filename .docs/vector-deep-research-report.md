# Design and Specification for a Versioned Semantic Vector Database CLI for Coding Agents

## Executive summary and final recommendation

The strongest v1 design is a **local-first, TypeScript/Node.js CLI named `vdb` built around PostgreSQL plus pgvector**, with a strict storage abstraction so the core application is not vendor-coupled. This recommendation is not based on CRUD convenience; it is based on the combined fit of **semantic search**, **structured metadata filtering**, **versioned immutable records**, **schema-as-records**, **auditability**, **transactional updates**, **debuggability**, and the user’s stated preference and existing access to local PostgreSQL. pgvector supports exact and approximate nearest-neighbor search; its approximate indexes include **HNSW** and **IVFFlat**; it supports multiple vector types and several distance functions; and its own documentation explicitly describes combining pgvector with PostgreSQL full-text search for hybrid retrieval. PostgreSQL itself provides full-text search, JSONB indexing, partial indexes, and mature backup/restore options. citeturn6view0turn11view0turn11view1turn11view4turn3search0turn12search0turn12search1turn10search0

The best v1 architecture is therefore:

* **PostgreSQL + pgvector as the single production backend in v1**
* **No Neo4j sidecar in v1**
* **OpenRouter as the initial embedding provider**
* **`openai/text-embedding-3-small` as the default initial embedding model through OpenRouter**
* **A storage/provider contract from the first implementation commit**
* **A partial HNSW index aligned to default search behavior**
* **Thin command handlers, reusable services, JSON-schema-validated command objects, and command-file execution**

OpenRouter is a good fit for v1 because it exposes a unified embeddings API, supports single and batched inputs, documents routing/fallback controls, and documents authentication, rate-limit, and error behavior. For the initial model, `openai/text-embedding-3-small` is the most practical default because OpenAI positions it as the newer, efficient embedding option, and OpenRouter’s own guidance notes that smaller embedding models are cheaper and faster while still suitable for search. The implementation should **persist the actual dimension returned by the provider instead of assuming a fixed size in application code**, even though the underlying database column still has to be provisioned for the selected model dimension. citeturn7view1turn7view5turn6view10turn4search1turn4search2turn20view1turn20view0turn21view0

The closest alternatives are **Qdrant** and **LanceDB**. Qdrant is excellent at semantic retrieval, payload filtering, and dense+sparse hybrid search, and it has a strong JavaScript SDK plus snapshot-based backup. LanceDB is especially attractive for embedded, local-first usage and has built-in table versioning, full-text search, hybrid search, and metadata filtering. But this product is not “just” a vector store. It is a **versioned semantic database** with immutable record versions, tombstones, schema discovery, explainability, and first-class relationship categories. PostgreSQL’s transactional model, mature debugging surface, and broad query flexibility make the v1 implementation much easier to make correct and maintainable without giving up the semantic-search-first value proposition. citeturn3search2turn15search0turn15search1turn5search4turn10search2turn14view2turn6view3turn15search2turn22search1turn18search3

Neo4j should be **deferred**. Neo4j’s vector indexes use HNSW, and Neo4j can combine vector and full-text search while modeling relationships natively. But the graph advantage only clearly dominates when the product’s core retrieval loop demands **deeper path traversal, structural ranking, graph algorithms, or graph-native query ergonomics**. For the v1 scope described here, most required relationship work is audit-style lineage and bounded relationship listing, which PostgreSQL can handle cleanly in adjacency tables with carefully designed query helpers. A two-store design in v1 adds avoidable operational and consistency complexity. citeturn6view1turn14view0turn13search3turn14view1turn10search1

## Backend comparison and selection

### How the scoring works

The matrix below uses a **1–5 score**, where **5 is better**. For “operational complexity,” a higher score means **lower** operational burden. The scores are implementation judgments based on documented backend capabilities, not vendor self-ratings. The primary weighting is semantic-search-first, but not semantic-search-only: the target product also needs immutable versioning, schema-as-records, relationship enforcement, explainability, and agent-safe update workflows. The documented capabilities behind these judgments come from the official docs or primary repositories for pgvector/PostgreSQL, Neo4j, Qdrant, LanceDB, Chroma, Milvus, Weaviate, DuckDB, SQLite vector extensions, FAISS, and HNSWLib. citeturn6view0turn10search0turn6view1turn14view0turn3search2turn15search0turn14view2turn22search1turn16search5turn16search4turn6view5turn17search1turn6view6turn18search2turn6view7turn6view8turn2search0turn23view0turn23view1

### Scoring matrix

Legend: **SS** semantic search fitness, **FC** feature completeness, **MF** metadata filtering, **HS** hybrid search, **GR** graph/relationship support, **VR** versioned-record suitability, **SR** schema-as-record suitability, **TS** Node/TypeScript support, **LF** local-first usability, **OC** operational simplicity, **BR** backup/restore simplicity, **MT** maintainability, **DG** debuggability, **MG** migration flexibility, **AU** agent usability.

| Backend | SS | FC | MF | HS | GR | VR | SR | TS | LF | OC | BR | MT | DG | MG | AU | Fitness | Feature set | Maintainability | Overall recommendation |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Postgres + pgvector | 4.5 | 4.5 | 5.0 | 4.5 | 2.5 | 5.0 | 5.0 | 5.0 | 5.0 | 4.5 | 5.0 | 5.0 | 5.0 | 5.0 | 5.0 | 4.7 | 4.5 | 5.0 | 5.0 |
| Neo4j primary | 4.0 | 4.0 | 3.5 | 4.0 | 5.0 | 3.0 | 3.5 | 4.5 | 4.0 | 3.0 | 4.0 | 3.5 | 3.0 | 3.0 | 3.5 | 3.9 | 4.0 | 3.3 | 3.8 |
| Neo4j sidecar | 4.5 | 4.5 | 4.5 | 4.5 | 5.0 | 4.0 | 4.0 | 4.5 | 3.0 | 2.0 | 2.5 | 2.5 | 2.5 | 2.5 | 3.5 | 4.3 | 4.5 | 2.5 | 3.2 |
| Qdrant | 5.0 | 4.5 | 5.0 | 5.0 | 1.5 | 3.0 | 3.0 | 4.5 | 4.0 | 3.5 | 4.5 | 4.0 | 4.0 | 4.0 | 4.5 | 4.7 | 4.5 | 4.0 | 4.3 |
| LanceDB | 4.5 | 4.5 | 4.5 | 4.5 | 1.0 | 4.0 | 4.0 | 4.0 | 5.0 | 5.0 | 4.5 | 4.0 | 4.0 | 4.0 | 4.5 | 4.5 | 4.5 | 4.0 | 4.4 |
| Chroma | 4.0 | 3.5 | 4.0 | 3.5 | 1.0 | 2.5 | 2.5 | 4.0 | 4.5 | 4.0 | 3.5 | 3.5 | 3.5 | 3.5 | 4.0 | 3.7 | 3.5 | 3.5 | 3.6 |
| Milvus | 5.0 | 5.0 | 4.5 | 4.5 | 1.0 | 3.0 | 3.0 | 4.5 | 2.5 | 2.0 | 4.0 | 3.0 | 3.0 | 3.5 | 3.5 | 4.5 | 5.0 | 3.0 | 3.8 |
| Weaviate | 4.5 | 4.5 | 4.5 | 5.0 | 3.0 | 3.0 | 3.5 | 4.5 | 3.5 | 3.0 | 4.0 | 3.5 | 3.5 | 3.0 | 4.0 | 4.3 | 4.5 | 3.5 | 3.9 |
| SQLite vector extensions | 3.0 | 2.5 | 3.5 | 2.5 | 1.0 | 4.0 | 4.0 | 4.5 | 5.0 | 5.0 | 5.0 | 3.0 | 4.0 | 4.5 | 4.5 | 3.2 | 2.5 | 3.5 | 3.5 |
| DuckDB + VSS | 3.5 | 3.5 | 4.0 | 3.0 | 1.0 | 3.5 | 4.0 | 3.5 | 4.5 | 4.5 | 4.5 | 3.5 | 4.0 | 4.0 | 4.0 | 3.6 | 3.5 | 3.8 | 3.7 |
| Flat files + FAISS/HNSWLib | 4.5 | 2.0 | 1.5 | 1.5 | 1.0 | 2.5 | 2.0 | 2.0 | 5.0 | 2.5 | 5.0 | 2.0 | 2.5 | 3.0 | 3.0 | 3.8 | 2.0 | 2.3 | 2.8 |

### Backend-by-backend assessment

**Postgres + pgvector** is the best v1 fit because it keeps vectors, structured metadata, version lineage, schemas, and audit relationships in one transactional store. pgvector supports exact and approximate search; HNSW and IVFFlat are available; filtering behavior and partial-index guidance are documented; and hybrid search can be built with PostgreSQL full-text search. PostgreSQL adds JSONB containment/indexing and straightforward backup/restore. What to copy: partial indexes tuned to default query patterns, JSONB for extensible metadata, and explicit SQL for hybrid ranking. What to avoid: designing like a generic document store and ignoring the need to align vector indexes to the CLI’s default filters. citeturn6view0turn11view0turn11view1turn11view2turn11view4turn3search0turn12search0turn12search1turn10search0

**Neo4j as a primary backend** is credible but not optimal for this product’s first release. Neo4j’s vector indexes use HNSW; vectors can be stored on nodes or relationships; hybrid search with full-text is documented; and it has an official JavaScript driver. If the product’s center of gravity were graph traversal, path reasoning, or graph-native retrieval fusion, Neo4j would move up substantially. But schema-as-records, immutable record-version semantics, tombstone updates, and heavy agent CLI usage are more natural in a relational transactional model. What to copy: graph-native lineage/provenance visualization ideas. What to avoid: pushing all version semantics into graph edges before the simpler record-version abstractions are stable. citeturn6view1turn14view0turn13search3turn14view1turn10search1

**Neo4j as a sidecar** is attractive on paper and unattractive in v1 operations. It would let vdb keep a vector-first store and mirror logical/evidentiary/lineage edges into a graph for traversal-heavy queries, but that introduces synchronization, duplicated backup plans, duplicated migration concerns, and failure modes where one store has a committed state and the other does not. The graph benefits are real, but they are not required to make this product excellent in v1. Defer this until users demonstrably need deep path expansion or graph algorithms in the main retrieval loop. citeturn6view1turn14view0turn10search1

**Qdrant** is the strongest non-SQL candidate. It has excellent vector-search ergonomics, strong payload filtering, sparse+dense hybrid retrieval, payload indexes, official JavaScript support, local Docker operation, and snapshot-based backup/restore. For a pure vector database CLI, Qdrant would be near the top. The reason it is not the final recommendation is that vdb also needs reliable immutable versioning, record/schema linkage, and auditable multi-entity mutation semantics, which would require more application-level machinery and fewer native transactional guarantees than PostgreSQL. What to copy: explicit payload indexing, dense+sparse fusion patterns, and clear API ergonomics. What to avoid: making the v1 data model depend on multi-vector or sparse-vector features before the record/versioning model is stable. citeturn3search2turn15search0turn15search1turn5search4turn14view6turn2search7turn10search2

**LanceDB** is the most compelling embedded alternative. Its docs position OSS as an embedded library; it supports vector, full-text, and hybrid search; it supports metadata filtering; and it includes table versioning and schema evolution. For an agent-oriented, local-first retrieval tool, that is highly attractive. The reason it still loses to PostgreSQL for v1 is not search weakness. It is that vdb’s core abstractions are **logical entities and immutable record versions**, not mutable table snapshots. PostgreSQL gives clearer semantics for current-version pointers, tombstones, cross-entity invariants, and transactional update workflows. What to copy: local-first ergonomics, table versioning inspiration, and compact local deployment. What to avoid: conflating table versioning with logical-record versioning. citeturn14view2turn6view3turn15search2turn22search1turn18search3turn22search11turn22search17

**Chroma** is easy to start locally and has first-party TypeScript support, metadata filters, and document search. But its richer Search API and hybrid-search material are oriented to Chroma Cloud, and the docs explicitly say Search API support on single-node Chroma is planned for the future. That makes it less attractive for a local-first, versioned semantic database with strong CLI guarantees. What to copy: simple developer experience and collection/query ergonomics. What to avoid: depending on cloud-only search capabilities in a local-first v1. citeturn16search5turn16search1turn16search14turn16search4turn16search10turn16search16

**Milvus** is very strong on search features, filtered ANN, hybrid search, BM25/full-text support, and official Node support. It also has explicit backup tooling. The problem for this use case is operational weight. Local-first Node workflows still generally mean managing a standalone Milvus deployment, whereas Milvus Lite is documented as a Python-local path. That weakens the “coding agent invokes a lightweight local CLI” story. What to copy: strong search primitives and rerank-aware hybrid retrieval. What to avoid: taking on heavy infrastructure before proving product value. citeturn6view5turn17search1turn17search4turn17search2turn9search4turn17search3turn14view7

**Weaviate** has mature hybrid search, filters, backups, Docker deployment, and TypeScript support. It also supports cross-references. But its own docs caution that users may benefit from avoiding cross-references and denormalizing instead, which makes it less naturally aligned with vdb’s explicit relationship model than it first appears. It is a strong retrieval platform, but not the best fit for this product’s explicit lineage and evidentiary semantics in v1. What to copy: clean hybrid-search API ideas and Docker self-hosting UX. What to avoid: assuming graph-like references automatically translate into a strong provenance model. citeturn6view6turn18search0turn18search2turn14view5turn14view8turn18search1

**SQLite vector extensions** are worth watching, not choosing. SQLite now has an official `vec1` extension for ANN search, and the `sqlite-vec` ecosystem is lightweight and highly portable, but `sqlite-vec` is explicitly pre-v1 and `vec1` is new enough that it should still be treated as a young choice for a semantic-search-first database CLI of this importance. SQLite does remain attractive operationally, but in this specific prompt the developer already has PostgreSQL and should not move “down” to SQLite just for simpler early CRUD. What to copy: embedded portability and zero-service local workflows. What to avoid: betting the product on an immature vector layer. citeturn6view8turn2search0turn6view9

**DuckDB + VSS** is promising but still explicitly experimental. DuckDB’s `vss` extension adds HNSW indexing over fixed-size arrays, so the vector story is real, but the experimental status makes it harder to recommend for a versioned semantic CLI whose first release should prioritize correctness and maintainability over novelty. What to copy: analytical ergonomics and file-based local simplicity. What to avoid: depending on experimental vector infrastructure for the primary user path. citeturn6view7

**Flat files with FAISS or HNSWLib** are a poor fit despite excellent raw search libraries. FAISS is a similarity-search library, not a database, and its first-party wrappers are C++ and Python. HNSWLib is a C++ implementation with Python bindings and external support for Java/R. You would need to build too much of the actual database yourself: filtering, hybrid ranking, durable versioned writes, schema storage, relationships, migrations, concurrent mutation safety, and explainability. What to copy: algorithm choices and benchmarking ideas. What to avoid: reimplementing database infrastructure. citeturn23view0turn23view1

### Final backend recommendation

Choose **PostgreSQL + pgvector** for v1.

Use **Qdrant** as the main comparison baseline during design reviews, because it is the strongest alternative if the product later prioritizes search-first specialization over transactional semantic-record management.

Keep **LanceDB** as the main embedded-backend candidate for a future “single local folder, no running DB” edition.

Defer **Neo4j** until relationship traversal becomes materially more complex than:

* showing version history,
* listing evidence,
* listing direct logical neighbors,
* bounded-hop lineage inspection,
* and returning explainable provenance for search results.

## Architecture, data model, schemas, relationships, embeddings, and search

### Core architecture

The application should follow a **composition-root plus service-layer architecture**.

The CLI entrypoint wires:

1. config resolution,
2. command registry,
3. built-in and custom command modules,
4. storage provider,
5. embedding provider,
6. formatter,
7. error mapper,
8. domain services,
9. and command-file execution.

The command handlers stay thin. They normalize input, validate it against a command schema, invoke a service, and format the output. All business rules live in services and validators.

The recommended top-level flow is:

```text
CLI args
-> yargs
-> command registry
-> command parser
-> command JSON schema validation
-> command handler
-> domain service
-> storage + embedding providers
-> result envelope
-> human or JSON formatter
```

For command files:

```text
--command-file paths
-> file reader
-> JSON parse
-> command-file schema validation
-> flatten object-or-array forms
-> command registry lookup
-> per-command schema validation
-> sequential execution
-> aggregated result envelope
-> formatter
```

### Recommended TypeScript package structure

```text
vdb/
  package.json
  tsconfig.json
  vitest.config.ts
  .editorconfig
  .gitignore

  bin/
    vdb.js

  src/
    cli/
      main.ts
      createCli.ts
      compositionRoot.ts
      commandRegistry.ts
      commandLoader.ts
      commandFileRunner.ts
      commandFileSchema.ts
      argvUtils.ts

    commands/
      init.command.ts
      doctor.command.ts
      add.command.ts
      get.command.ts
      update.command.ts
      delete.command.ts
      restore.command.ts
      history.command.ts
      list.command.ts
      search.command.ts
      explain.command.ts
      relate.command.ts
      relationships.command.ts
      lineage.command.ts

      schema/
        list.command.ts
        show.command.ts
        register.command.ts
        validate.command.ts
        history.command.ts
        restore.command.ts

      namespace/
        create.command.ts
        use.command.ts
        list.command.ts

      command/
        list.command.ts
        schema.command.ts
        module-list.command.ts

    command-schemas/
      command-file.schema.json
      add.schema.json
      get.schema.json
      update.schema.json
      delete.schema.json
      restore.schema.json
      history.schema.json
      list.schema.json
      search.schema.json
      explain.schema.json
      relate.schema.json
      relationships.schema.json
      lineage.schema.json
      init.schema.json
      doctor.schema.json
      schema-list.schema.json
      schema-show.schema.json
      schema-register.schema.json
      schema-validate.schema.json
      schema-history.schema.json
      schema-restore.schema.json
      namespace-create.schema.json
      namespace-use.schema.json
      namespace-list.schema.json
      command-list.schema.json
      command-schema.schema.json
      command-module-list.schema.json

    core/
      contracts/
        VdbCommandModule.ts
        VdbCommandContext.ts
        StorageProvider.ts
        SearchProvider.ts
        EmbeddingProvider.ts
        OutputFormatter.ts
        ErrorMapper.ts
        ConfigResolver.ts
        Clock.ts
        IdGenerator.ts

      config/
        resolveConfig.ts
        configTypes.ts

      errors/
        VdbError.ts
        errorCodes.ts
        DefaultErrorMapper.ts

      output/
        JsonOutputFormatter.ts
        HumanOutputFormatter.ts
        envelopes.ts

      records/
        RecordTypes.ts
        RecordFactory.ts
        RecordNormalizer.ts
        RecordValidator.ts
        RecordService.ts
        VersioningService.ts

      schemas/
        SchemaTypes.ts
        SchemaService.ts
        SchemaValidator.ts
        BuiltInMetaSchemas.ts
        SchemaResolver.ts

      relationships/
        RelationshipTypes.ts
        RelationshipValidator.ts
        RelationshipPolicy.ts
        RelationshipService.ts

      embeddings/
        EmbeddingService.ts
        EmbeddingTextBuilder.ts
        OpenRouterEmbeddingProvider.ts
        EmbeddingTypes.ts

      search/
        SearchTypes.ts
        SearchQueryParser.ts
        SearchService.ts
        ScoreExplainer.ts
        HybridRanker.ts

      storage/
        postgres/
          PostgresStorageProvider.ts
          PostgresSearchProvider.ts
          PostgresMigrator.ts
          sql/
            001_init.sql
            002_indexes.sql
            003_builtin_meta_schemas.sql
        fakes/
          FakeStorageProvider.ts
          FakeSearchProvider.ts

      ids/
        UlidGenerator.ts

      time/
        SystemClock.ts

    test-support/
      TempProject.ts
      FakeEmbeddingProvider.ts
      CliRunner.ts
      Fixtures.ts
      PostgresTestDb.ts

  tests/
    unit/
    integration/
    cli/

  docs/
    AGENT.md
    agent-quickstart.md
    cli-reference.md
    command-file-reference.md
    record-model.md
    schema-system.md
    relationship-model.md
    search-guide.md
    custom-command-modules.md
    backend-configuration.md
    embedding-configuration.md
    examples/
      add-decision.md
      update-with-evidence.md
      search-project-memory.md
      register-schema.md
      batch-command-file.md
```

### Core contracts and interfaces

The command-module contract should be defined before concrete commands become complex.

```ts
export interface VdbCommandModule<TInput = unknown, TResult = unknown> {
  readonly apiVersion: 1;
  readonly name: string;
  readonly command: string;
  readonly describe: string;
  readonly schemaPath: string;
  readonly supportsCommandFile: boolean;
  builder(yargs: import("yargs").Argv): import("yargs").Argv;
  parse(argv: unknown, context: VdbCommandContext): Promise<TInput> | TInput;
  run(input: TInput, context: VdbCommandContext): Promise<TResult>;
}
```

```ts
export interface VdbCommandContext {
  readonly config: VdbResolvedConfig;
  readonly storage: StorageProvider;
  readonly search: SearchProvider;
  readonly embeddings: EmbeddingProvider;
  readonly formatter: OutputFormatter;
  readonly errors: ErrorMapper;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly jsonMode: boolean;
  readonly dryRun: boolean;
  readonly registry: CommandRegistry;
  readonly cwd: string;
}
```

```ts
export interface StorageProvider {
  migrate(): Promise<void>;
  healthCheck(): Promise<HealthReport>;
  withTransaction<T>(fn: (tx: StorageProviderTx) => Promise<T>): Promise<T>;
}
```

```ts
export interface SearchProvider {
  vectorSearch(input: VectorSearchInput): Promise<VectorSearchHit[]>;
  keywordSearch(input: KeywordSearchInput): Promise<KeywordSearchHit[]>;
  hybridSearch?(input: HybridSearchInput): Promise<HybridSearchHit[]>;
}
```

```ts
export interface EmbeddingProvider {
  readonly providerName: string;
  modelInfo(): Promise<EmbeddingModelInfo>;
  embed(input: EmbeddingRequest): Promise<EmbeddingResult>;
  embedBatch?(input: EmbeddingBatchRequest): Promise<EmbeddingBatchResult>;
}
```

### Recommended PostgreSQL physical model

The cleanest design uses **separate logical-entity and immutable-version tables**, plus a relationship table.

```sql
namespaces (
  namespace_id uuid primary key,
  name text unique not null,
  description text null,
  created_at timestamptz not null
);

logical_records (
  logical_id text primary key,
  namespace text not null references namespaces(name),
  logical_type text not null,
  record_kind text not null,
  current_record_id text not null,
  latest_version integer not null,
  created_at timestamptz not null,
  created_by text not null
);

record_versions (
  record_id text primary key,
  logical_id text not null references logical_records(logical_id),
  namespace text not null,
  logical_type text not null,
  record_kind text not null,
  version integer not null,
  is_current boolean not null,
  status text not null,
  title text null,
  summary text null,
  content text null,
  payload jsonb null,
  metadata jsonb not null default '{}'::jsonb,
  tags text[] not null default '{}',
  schema_logical_id text null,
  schema_record_id text null,
  schema_version integer null,
  previous_version_id text null,
  change_reason text null,
  evidence_mode text not null default 'none',
  source jsonb null,
  confidence numeric null,
  valid_from timestamptz null,
  valid_to timestamptz null,
  content_hash text null,
  embedding_text text null,
  embedding_text_hash text null,
  embedding_provider text null,
  embedding_model text null,
  embedding_dimensions integer null,
  embedding_state text not null default 'pending',
  embedded_at timestamptz null,
  embedding vector(1536) null,
  search_tsv tsvector null,
  created_at timestamptz not null,
  created_by text not null,
  unique (logical_id, version)
);

relationships (
  relationship_id text primary key,
  category text not null,
  relationship_type text not null,
  from_ref_type text not null,
  from_ref_id text not null,
  to_ref_type text not null,
  to_ref_id text not null,
  system_managed boolean not null default false,
  reason text null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null,
  created_by text not null
);
```

Important index strategy:

```sql
-- Default search path: current, active, non-system
create index idx_record_versions_current_active_user_embedding
  on record_versions
  using hnsw (embedding vector_cosine_ops)
  where is_current = true and status = 'active' and record_kind <> 'system';

create index idx_record_versions_current
  on record_versions (namespace, logical_type, is_current, status, record_kind);

create index idx_record_versions_tags
  on record_versions using gin (tags);

create index idx_record_versions_metadata
  on record_versions using gin (metadata jsonb_path_ops);

create index idx_record_versions_search_tsv
  on record_versions using gin (search_tsv);

create index idx_relationships_from
  on relationships (from_ref_type, from_ref_id, category);

create index idx_relationships_to
  on relationships (to_ref_type, to_ref_id, category);
```

That partial HNSW recommendation is deliberate: pgvector documents that approximate indexes apply filtering after scanning and explicitly recommends partial indexing for selective values. Because default vdb search is “current + active + non-system,” indexing that exact slice gives better practical behavior for the primary user path. citeturn11view2

### Final record model

Use this as the v1 canonical record shape:

```json
{
  "recordId": "rec_01jz8f8zz2x2t71adpkm0q7w5x",
  "logicalId": "log_01jz8f8zt5wyqdrj7b5hh9m1wc",
  "namespace": "default",
  "logicalType": "decision",
  "recordKind": "user",
  "version": 3,
  "isCurrent": true,
  "status": "active",
  "title": "Use TypeScript for the CLI",
  "summary": "The CLI will use TypeScript, yargs, and JSON-schema validated command objects.",
  "content": "Use TypeScript for strong contracts and maintainable CLI code.",
  "payload": null,
  "metadata": {
    "decisionStatus": "accepted"
  },
  "tags": ["typescript", "cli"],
  "schemaRef": {
    "logicalId": "schema_decision",
    "recordId": "rec_01jz8fx3xxq6n6n0cvh2m0d2ha",
    "version": 3
  },
  "previousVersionId": "rec_01jz8f7svsmy7x2na8wyaf4d3z",
  "changeReason": "Refined after backend comparison",
  "evidenceMode": "provided",
  "createdAt": "2026-06-16T12:00:00.000Z",
  "createdBy": "agent:coding-agent",
  "source": {
    "kind": "user-prompt",
    "description": "Architecture decision capture"
  },
  "confidence": 0.92,
  "validFrom": null,
  "validTo": null,
  "contentHash": "sha256:...",
  "embedding": {
    "state": "ready",
    "provider": "openrouter",
    "model": "openai/text-embedding-3-small",
    "dimensions": 1536,
    "embeddedAt": "2026-06-16T12:00:02.000Z",
    "embeddingTextHash": "sha256:..."
  }
}
```

Key v1 rules:

* `logicalId` identifies the durable conceptual entity.
* `recordId` identifies one immutable version.
* `version` is monotonic within one `logicalId`.
* `isCurrent` is true for exactly one version per logical record.
* `status` is one of `active`, `deleted`, `superseded`, or `draft` if draft mode is later added.
* `recordKind` is one of `user`, `system`, `internal`, `imported`.
* `payload` is optional structured content.
* `metadata` is extensible JSON for filterable attributes.
* `schemaRef` points to the exact schema version used during validation, when one exists.
* `embedding` is not returned in full vector form by default.

### Versioning, soft delete, and restore

The update flow must be **immutable and transactional**:

1. Resolve current version by `logicalId`.
2. Validate write permissions and schema.
3. Require evidence unless `--no-evidence` is explicit.
4. Generate a new `recordId`.
5. Insert the new version with incremented `version`.
6. Mark old version `isCurrent = false`.
7. Set new version `isCurrent = true`.
8. Create system-managed lineage relationship `previous-version`.
9. Create evidentiary relationships from the new version to provided evidence.
10. Commit.

Recommended update output:

```json
{
  "ok": true,
  "action": "updated",
  "logicalId": "log_01jz8f8zt5wyqdrj7b5hh9m1wc",
  "previousRecordId": "rec_01jz8f7svsmy7x2na8wyaf4d3z",
  "recordId": "rec_01jz8f8zz2x2t71adpkm0q7w5x",
  "version": 3,
  "status": "active",
  "lineage": {
    "previousVersion": "rec_01jz8f7svsmy7x2na8wyaf4d3z"
  },
  "evidence": [
    {
      "relationshipType": "supported-by",
      "toRecordId": "rec_openrouter_docs"
    },
    {
      "relationshipType": "supported-by",
      "toRecordId": "rec_backend_matrix"
    }
  ]
}
```

**Delete** is a tombstone version, not physical deletion. The tombstone should carry enough summary/title context to remain auditable, but it does not need to duplicate full content unless policy requires it. Default tombstone status is `deleted`.

**Restore** should be in v1. It should also create a new version. Recommended behavior:

* default restore source = latest non-deleted version before the tombstone chain,
* optional `--from-version` allows restore from a specific historical version,
* restore requires evidence unless `--no-evidence`,
* restore creates:
  * a new current active version,
  * `previous-version` lineage to the current tombstone,
  * optional `restored-from` lineage to the chosen historical source version.

This gives agents a safe undo path without mutating history.

### Schemas as versioned records

Schemas must be stored as normal semantic records with `logicalType = "schema"` and `recordKind = "system"`.

Use this canonical shape for schema records:

```json
{
  "recordId": "rec_01jz8ga0m6tx0s8p49h0n0k8n7",
  "logicalId": "schema_decision",
  "namespace": "default",
  "logicalType": "schema",
  "recordKind": "system",
  "version": 2,
  "isCurrent": true,
  "status": "active",
  "title": "Decision schema",
  "summary": "Schema for architectural, product, or personal decisions.",
  "content": "Use for durable choices that require rationale, alternatives, consequences, and evidence.",
  "payload": {
    "targetLogicalType": "decision",
    "schemaFormat": "json-schema",
    "schemaDialect": "https://json-schema.org/draft/2020-12/schema",
    "jsonSchema": {
      "type": "object",
      "required": ["title", "content"],
      "properties": {
        "title": { "type": "string" },
        "summary": { "type": "string" },
        "content": { "type": "string" },
        "metadata": { "type": "object" }
      }
    },
    "embedding": {
      "template": "Type: {{logicalType}}\nTitle: {{title}}\nSummary: {{summary}}\nContent: {{content}}\nTags: {{tags}}",
      "excludeFields": ["metadata.secrets", "source.credentials"],
      "maxChars": 6000
    }
  },
  "metadata": {
    "scope": "namespace"
  }
}
```

Schema resolution order should be:

1. explicit `--schema-logical-id`,
2. current namespace schema with matching `payload.targetLogicalType`,
3. global system namespace schema,
4. no schema found.

If no schema exists for a logical type, the record is still allowed unless `--require-schema` is set. That preserves purpose-agnostic extensibility.

Built-in meta-schemas should exist for:

* `schema`
* `namespace`
* `system-config`

These are bootstrapped in code and seeded on `vdb init`. Keep them minimal and stable.

### Relationship model

There must be exactly three categories:

* `logical`
* `evidentiary`
* `lineage`

Use this canonical relationship shape:

```json
{
  "relationshipId": "rel_01jz8gc25xv4v9qpw2t0b8nr6q",
  "category": "logical",
  "relationshipType": "depends-on",
  "from": {
    "refType": "logical",
    "id": "log_decision_pgvector"
  },
  "to": {
    "refType": "logical",
    "id": "log_fact_local_postgres"
  },
  "systemManaged": false,
  "reason": "This decision depends on local Postgres availability.",
  "metadata": {
    "strength": 0.8
  },
  "createdAt": "2026-06-16T12:00:00.000Z",
  "createdBy": "agent:coding-agent"
}
```

Rules by category:

**Logical**
* endpoints must be logical IDs,
* used for durable conceptual links,
* freely mutable by `vdb relate`.

**Evidentiary**
* endpoints must be record IDs,
* usually point from the new record version to evidence versions,
* default relationship type = `supported-by`,
* allowed types include `supported-by`, `contradicted-by`, `cites`, `based-on`, `derived-from`, `informed-by`.

**Lineage**
* endpoints must be record IDs,
* always `systemManaged = true`,
* not creatable through normal `vdb relate`,
* created only by record/schema services.

Protected lineage types in v1:

* `previous-version`
* `restored-from`

Reserved lineage types for later:

* `soft-deleted-by`
* `imported-from`
* `chunk-of`
* `split-from`
* `merged-from`

### Evidence policy

Evidence is required on:

* `update`
* `delete`
* `restore`
* schema `restore`
* schema `register` when replacing an existing current schema version

unless `--no-evidence` is explicitly provided.

This should be a hard rule because it materially improves auditability for autonomous agents. The write result should include `evidenceMode`:

* `provided`
* `none-explicit`

Recommended CLI flags:

```bash
--evidence rec_...
--evidence rec_...
--evidence-file evidence.json
--no-evidence
```

Recommended `evidence.json` format:

```json
[
  {
    "toRecordId": "rec_openrouter_docs",
    "relationshipType": "supported-by",
    "reason": "Reviewed provider API behavior"
  },
  {
    "toRecordId": "rec_backend_matrix",
    "relationshipType": "cites"
  }
]
```

If both `--evidence` and `--no-evidence` are supplied, return `COMMAND_SCHEMA_VALIDATION_FAILED`.

### Embedding provider and OpenRouter strategy

The provider interface should be:

```ts
export interface EmbeddingModelInfo {
  provider: string;
  model: string;
  dimensions?: number;
  supportsBatch: boolean;
}

export interface EmbeddingRequest {
  model: string;
  input: string;
}

export interface EmbeddingBatchRequest {
  model: string;
  input: string[];
}

export interface EmbeddingResult {
  vector: number[];
  provider: string;
  model: string;
  dimensions: number;
  embeddedAt: string;
}

export interface EmbeddingBatchResult {
  vectors: number[][];
  provider: string;
  model: string;
  dimensions: number;
  embeddedAt: string;
}
```

Implementation guidance for OpenRouter:

* environment variable: `OPENROUTER_API_KEY`
* optional env/config:
  * `VDB_EMBEDDING_MODEL`
  * `VDB_OPENROUTER_BASE_URL`
  * `VDB_OPENROUTER_PROVIDER_ORDER`
  * `VDB_OPENROUTER_ALLOW_FALLBACKS`
* use the OpenRouter embeddings endpoint
* support batched input from the beginning
* store provider, model, embedded time, dimensions, and embedding text hash
* respect `Retry-After` when present on rate-limited requests
* redact secrets from any logged request context
* never print API keys in human or JSON errors

OpenRouter documents bearer-token authentication, a unified embeddings API, batched inputs, provider routing options, and structured errors and rate limits. citeturn6view10turn7view1turn7view5turn4search1turn4search2

**Default initial model:** `openai/text-embedding-3-small` via OpenRouter.

Reasoning:

* OpenRouter’s own docs recommend smaller models when you want lower cost and latency.
* OpenAI’s documentation positions `text-embedding-3-small` as the efficient newer baseline and reports better benchmark performance than `text-embedding-ada-002`.
* The product needs reliable general-purpose text retrieval more than absolute leaderboard performance in v1. citeturn7view5turn20view1turn21view0turn20view0

### Embedding text construction

Do **not** embed raw JSON blindly.

Embedding text should be built by:

1. resolving the current schema for the record’s logical type,
2. checking whether the schema contains an embedding template,
3. rendering only allowed fields,
4. truncating at a configured `maxChars`,
5. redacting excluded fields,
6. hashing the final embedding text.

Recommended precedence:

1. `schema.payload.embedding.template`
2. type-specific built-in fallback for built-in meta types
3. generic fallback template

Generic fallback template:

```text
Type: {{logicalType}}
Title: {{title}}
Summary: {{summary}}
Content: {{content}}
Tags: {{tags}}
Metadata: {{metadata}}
```

But the fallback should summarize metadata, not stringify large nested objects unboundedly.

Recommended stale-embedding rule:

An embedding is stale if any of the following change:

* record title/summary/content/payload fields used by the template,
* schema embedding template,
* selected embedding model,
* secret-redaction rules,
* truncation length.

Store both:

* `embedding_text_hash`
* `schema_record_id` used when embedding was built

That makes stale detection explicit.

### Search and query model

The default search flow should be:

1. normalize query input,
2. resolve namespace and filters,
3. build a query embedding,
4. run vector search against the backend,
5. optionally run keyword search,
6. fuse results for hybrid mode,
7. fetch matched records,
8. filter default visibility,
9. attach schema refs,
10. optionally attach included schema summaries or full bodies,
11. optionally attach relationships and lineage,
12. optionally attach explanations.

Recommended normalized query JSON shape:

```json
{
  "query": "why did we choose pgvector?",
  "namespace": "project-alpha",
  "logicalTypes": ["decision"],
  "tagsAny": ["backend"],
  "tagsAll": [],
  "filters": [
    {
      "path": "metadata.decisionStatus",
      "op": "eq",
      "value": "accepted"
    }
  ],
  "limit": 10,
  "mode": "hybrid",
  "includeHistory": false,
  "includeDeleted": false,
  "includeSystem": false,
  "onlySystem": false,
  "includeSchemaSummary": false,
  "includeSchemaFull": false,
  "includeRelationships": false,
  "includeLineage": false,
  "explainScores": false
}
```

Recommended search modes:

* `vector`
* `keyword`
* `hybrid`

Recommended default mode: `vector`

Recommended hybrid implementation in PostgreSQL: **late fusion using reciprocal rank fusion** between pgvector similarity and PostgreSQL FTS rank. pgvector’s docs explicitly describe using PostgreSQL full-text search with reciprocal rank fusion or a cross-encoder for hybrid search; PostgreSQL documents the core FTS pieces needed to produce ranked keyword results. citeturn11view4turn3search0

Recommended search defaults:

* current namespace only
* current versions only
* exclude deleted
* exclude system
* no full schemas
* no lineage
* no relationships

Recommended inclusion behavior for schemas in search results:

```json
{
  "ok": true,
  "action": "search",
  "query": "why did we choose pgvector?",
  "results": [
    {
      "recordId": "rec_...",
      "logicalId": "log_...",
      "logicalType": "decision",
      "title": "Use Postgres with pgvector",
      "summary": "Chosen for local-first semantic search with strong auditing.",
      "score": 0.87,
      "schemaRef": {
        "logicalId": "schema_decision",
        "recordId": "rec_schema_decision_v2",
        "version": 2
      }
    }
  ],
  "included": {
    "schemas": {}
  }
}
```

If `--include-schema-summary` or `--include-schema-full` is set, put the expanded schemas in `included.schemas` keyed by schema record ID, not duplicated inline across all hits.

## CLI specification, command files, custom modules, and interfaces

### Command design philosophy

The CLI should optimize for the most common access paths. Keep the surface concise:

```bash
vdb list decision
vdb list schema
vdb search "backend choice"
vdb get log_...
vdb update log_...
```

Avoid forcing users through a verbose generic namespace for common actions.

At the same time, the command system must remain agent-safe and machine-usable:

* every meaningful command has `--json`,
* every command has a JSON schema discoverable from the CLI,
* every command has a normalized argument object for command-file execution,
* human output is readable,
* JSON output is stable and testable.

### Common CLI conventions

Recommended cross-command conventions:

* `--json` returns machine output only.
* `--file` means “load the primary object from JSON.”
* `--query-file`, `--relationships-file`, `--evidence-file` are specialized object-file flags.
* repeated filters use repeatable flags:
  * `--tag`
  * `--filter`
  * `--evidence`
* IDs are prefix-distinguished:
  * `log_...`
  * `rec_...`
  * `rel_...`
* commands that read either logical or record IDs can infer the type from prefix.

Return envelope on success:

```json
{
  "ok": true,
  "action": "search",
  "result": {}
}
```

Return envelope on failure:

```json
{
  "ok": false,
  "error": {
    "code": "RECORD_SCHEMA_VALIDATION_FAILED",
    "message": "Record failed schema validation.",
    "details": {},
    "hint": "Run vdb schema show decision to inspect the current schema."
  }
}
```

### Required commands and recommended behavior

#### `vdb init`

```bash
vdb init
vdb init --json
```

Creates project config, runs migrations, ensures `vector` extension exists, seeds built-in namespace and meta-schemas.

Command-file object:

```json
{
  "command": "init",
  "args": {}
}
```

Human output:

```text
Initialized vdb in this project.
Backend: postgres
Migrations: up to date
Built-in meta-schemas: seeded
Current namespace: default
```

JSON:

```json
{
  "ok": true,
  "action": "init",
  "backend": "postgres",
  "namespace": "default",
  "migrated": true,
  "seededBuiltIns": true
}
```

#### `vdb doctor`

```bash
vdb doctor
vdb doctor --check-embeddings
vdb doctor --json
```

Checks config, DB connection, migrations, required extension, namespace context, and optionally performs a live embedding call.

Command-file object:

```json
{
  "command": "doctor",
  "args": {
    "checkEmbeddings": false
  }
}
```

Human output:

```text
vdb doctor
✔ config loaded
✔ postgres reachable
✔ pgvector extension present
✔ migrations current
✔ default namespace exists
✔ OpenRouter API key configured
```

JSON:

```json
{
  "ok": true,
  "action": "doctor",
  "checks": [
    { "name": "config", "ok": true },
    { "name": "backend", "ok": true },
    { "name": "pgvector", "ok": true },
    { "name": "migrations", "ok": true },
    { "name": "namespace", "ok": true },
    { "name": "embeddingConfig", "ok": true }
  ]
}
```

#### `vdb list <logicalType>`

```bash
vdb list decision
vdb list schema --include-system
vdb list note --json
```

Default: current namespace, current versions, active only, exclude system unless the requested type is `schema`.

Command-file object:

```json
{
  "command": "list",
  "args": {
    "logicalType": "decision",
    "limit": 20
  }
}
```

Human output:

```text
decision in namespace default
log_decision_backend   v3  active  Use Postgres with pgvector
log_decision_ts        v1  active  Use TypeScript for the CLI
```

JSON:

```json
{
  "ok": true,
  "action": "list",
  "logicalType": "decision",
  "count": 2,
  "records": [
    {
      "logicalId": "log_decision_backend",
      "recordId": "rec_...",
      "version": 3,
      "status": "active",
      "title": "Use Postgres with pgvector"
    }
  ]
}
```

#### `vdb add`

```bash
vdb add --logical-type decision --title "Use TypeScript" --content "Use TypeScript for command contracts."
vdb add --file record.json --json
```

Command-file object:

```json
{
  "command": "add",
  "args": {
    "namespace": "default",
    "logicalType": "decision",
    "recordKind": "user",
    "title": "Use TypeScript",
    "summary": "CLI implementation language decision.",
    "content": "Use TypeScript for strong command contracts.",
    "metadata": {
      "decisionStatus": "accepted"
    },
    "tags": ["typescript", "cli"]
  }
}
```

Human output:

```text
Created decision log_01... as rec_01... version 1.
Title: Use TypeScript
Schema: schema_decision@3
```

JSON:

```json
{
  "ok": true,
  "action": "created",
  "logicalId": "log_01...",
  "recordId": "rec_01...",
  "version": 1,
  "status": "active",
  "schemaRef": {
    "logicalId": "schema_decision",
    "version": 3
  }
}
```

#### `vdb get`

```bash
vdb get log_01...
vdb get rec_01... --json
vdb get log_01... --version 2 --include-schema-summary
```

Command-file object:

```json
{
  "command": "get",
  "args": {
    "id": "log_01...",
    "version": null,
    "includeSchemaSummary": false
  }
}
```

Human output:

```text
decision log_01... v3 current active
Title: Use Postgres with pgvector
Summary: Chosen for local-first semantic search and strong auditing.
Schema: schema_decision@2
```

JSON:

```json
{
  "ok": true,
  "action": "fetched",
  "record": {
    "recordId": "rec_01...",
    "logicalId": "log_01...",
    "logicalType": "decision",
    "version": 3,
    "isCurrent": true,
    "status": "active",
    "title": "Use Postgres with pgvector",
    "schemaRef": {
      "logicalId": "schema_decision",
      "version": 2
    }
  }
}
```

#### `vdb update`

```bash
vdb update log_01... --content-file updated.md --change-reason "Refined after backend comparison" --evidence rec_backend_matrix --evidence rec_openrouter_docs
vdb update log_01... --file update.json --json
```

Command-file object:

```json
{
  "command": "update",
  "args": {
    "logicalId": "log_01...",
    "content": "Updated content",
    "changeReason": "Refined after backend comparison",
    "evidence": [
      { "toRecordId": "rec_backend_matrix", "relationshipType": "supported-by" }
    ]
  }
}
```

Human output:

```text
Updated log_01... to version 3.
Previous: rec_v2
Current:  rec_v3
Evidence: 1 attached
```

JSON:

```json
{
  "ok": true,
  "action": "updated",
  "logicalId": "log_01...",
  "previousRecordId": "rec_v2",
  "recordId": "rec_v3",
  "version": 3,
  "status": "active"
}
```

#### `vdb delete`

```bash
vdb delete log_01... --reason "Obsolete after architecture rewrite" --evidence rec_replacement_decision
vdb delete log_01... --json
```

Command-file object:

```json
{
  "command": "delete",
  "args": {
    "logicalId": "log_01...",
    "reason": "Obsolete after architecture rewrite",
    "evidence": [
      { "toRecordId": "rec_replacement_decision", "relationshipType": "supported-by" }
    ]
  }
}
```

Human output:

```text
Soft-deleted log_01... as tombstone version 4.
Previous: rec_v3
Tombstone: rec_v4
```

JSON:

```json
{
  "ok": true,
  "action": "deleted",
  "logicalId": "log_01...",
  "previousRecordId": "rec_v3",
  "recordId": "rec_v4",
  "version": 4,
  "status": "deleted"
}
```

#### `vdb restore`

```bash
vdb restore log_01... --reason "Restoring after mistaken deletion" --evidence rec_user_clarification
vdb restore log_01... --from-version 2 --no-evidence --json
```

Command-file object:

```json
{
  "command": "restore",
  "args": {
    "logicalId": "log_01...",
    "fromVersion": 2,
    "reason": "Restoring historical version",
    "noEvidence": true
  }
}
```

Human output:

```text
Restored log_01... to version 5 from historical version 2.
Current: rec_v5
```

JSON:

```json
{
  "ok": true,
  "action": "restored",
  "logicalId": "log_01...",
  "recordId": "rec_v5",
  "version": 5,
  "status": "active",
  "restoredFromVersion": 2
}
```

#### `vdb history`

```bash
vdb history log_01...
vdb history log_01... --json
```

Command-file object:

```json
{
  "command": "history",
  "args": {
    "logicalId": "log_01..."
  }
}
```

Human output:

```text
History for log_01...
v1  active   rec_v1  initial decision
v2  active   rec_v2  refined after provider review
v3  deleted  rec_v3  tombstone
v4  active   rec_v4  restored
```

JSON:

```json
{
  "ok": true,
  "action": "history",
  "logicalId": "log_01...",
  "versions": [
    { "version": 1, "recordId": "rec_v1", "status": "active" },
    { "version": 2, "recordId": "rec_v2", "status": "active" },
    { "version": 3, "recordId": "rec_v3", "status": "deleted" }
  ]
}
```

#### `vdb search`

```bash
vdb search "why did we choose pgvector?"
vdb search "backend choice" --type decision --limit 5 --json
vdb search --query-file search.json --json
```

Command-file object:

```json
{
  "command": "search",
  "args": {
    "query": "why did we choose pgvector?",
    "logicalTypes": ["decision"],
    "limit": 5
  }
}
```

Human output:

```text
Search: why did we choose pgvector?
1. decision  log_decision_backend   score 0.87  Use Postgres with pgvector
2. note      log_note_local_db      score 0.71  Local Postgres is already available
```

JSON:

```json
{
  "ok": true,
  "action": "search",
  "query": "why did we choose pgvector?",
  "count": 2,
  "results": [
    {
      "recordId": "rec_...",
      "logicalId": "log_decision_backend",
      "logicalType": "decision",
      "title": "Use Postgres with pgvector",
      "summary": "Chosen for local-first semantic search with strong auditing.",
      "score": 0.87,
      "schemaRef": {
        "logicalId": "schema_decision",
        "version": 2
      }
    }
  ]
}
```

#### `vdb relate`

```bash
vdb relate log_decision_backend depends-on log_fact_local_postgres --category logical --reason "Decision depends on local Postgres availability"
vdb relate --relationships-file relationships.json --json
```

Command-file object:

```json
{
  "command": "relate",
  "args": {
    "relationships": [
      {
        "from": "log_decision_backend",
        "to": "log_fact_local_postgres",
        "relationshipType": "depends-on",
        "category": "logical",
        "reason": "Decision depends on local Postgres availability"
      }
    ]
  }
}
```

Human output:

```text
Created 1 logical relationship.
log_decision_backend -[depends-on]-> log_fact_local_postgres
```

JSON:

```json
{
  "ok": true,
  "action": "related",
  "count": 1,
  "relationships": [
    {
      "relationshipId": "rel_...",
      "category": "logical",
      "relationshipType": "depends-on"
    }
  ]
}
```

#### `vdb relationships`

```bash
vdb relationships log_decision_backend
vdb relationships log_decision_backend --include-lineage --json
```

Command-file object:

```json
{
  "command": "relationships",
  "args": {
    "id": "log_decision_backend",
    "includeLineage": false
  }
}
```

Human output:

```text
Relationships for log_decision_backend
logical:
- depends-on -> log_fact_local_postgres
- relates-to -> log_note_backend_options
```

JSON:

```json
{
  "ok": true,
  "action": "relationships",
  "id": "log_decision_backend",
  "relationships": {
    "logical": [
      {
        "relationshipId": "rel_...",
        "relationshipType": "depends-on",
        "to": "log_fact_local_postgres"
      }
    ],
    "evidentiary": [],
    "lineage": []
  }
}
```

#### `vdb lineage`

```bash
vdb lineage log_decision_backend
vdb lineage log_decision_backend --json
```

Command-file object:

```json
{
  "command": "lineage",
  "args": {
    "logicalId": "log_decision_backend"
  }
}
```

Human output:

```text
Lineage for log_decision_backend
v1 rec_v1
v2 rec_v2 <- previous-version
v3 rec_v3 <- previous-version
```

JSON:

```json
{
  "ok": true,
  "action": "lineage",
  "logicalId": "log_decision_backend",
  "versions": [
    { "version": 1, "recordId": "rec_v1" },
    { "version": 2, "recordId": "rec_v2", "previousVersionId": "rec_v1" }
  ]
}
```

#### `vdb explain`

```bash
vdb explain rec_01... --for-query "why did we choose pgvector?"
vdb explain log_decision_backend --json
```

Command-file object:

```json
{
  "command": "explain",
  "args": {
    "id": "rec_01...",
    "forQuery": "why did we choose pgvector?"
  }
}
```

Human output:

```text
Explanation for rec_01...
Matched query because:
- strong semantic similarity on title and summary
- record is current and active
- schema type is decision
Evidence:
- supported-by rec_backend_matrix
Lineage:
- previous-version rec_v2
```

JSON:

```json
{
  "ok": true,
  "action": "explain",
  "id": "rec_01...",
  "explanation": {
    "query": "why did we choose pgvector?",
    "vectorScore": 0.87,
    "matchedFields": ["title", "summary"],
    "filtersApplied": {
      "isCurrent": true,
      "status": "active",
      "includeSystem": false
    },
    "evidence": [
      { "relationshipType": "supported-by", "toRecordId": "rec_backend_matrix" }
    ],
    "lineage": {
      "previousVersionId": "rec_v2"
    }
  }
}
```

#### Schema commands

```bash
vdb schema list
vdb schema show decision
vdb schema register decision.schema.json
vdb schema validate decision.schema.json
vdb schema history decision
vdb schema restore decision --version 2
```

Example command-file objects:

```json
{ "command": "schema list", "args": {} }
```

```json
{
  "command": "schema show",
  "args": {
    "logicalType": "decision"
  }
}
```

Human output for `schema show decision`:

```text
Current schema for decision
Logical ID: schema_decision
Version: 3
Format: json-schema
Summary: Schema for architectural and product decisions.
```

JSON:

```json
{
  "ok": true,
  "action": "schema-show",
  "schema": {
    "logicalId": "schema_decision",
    "version": 3,
    "targetLogicalType": "decision",
    "recordId": "rec_schema_decision_v3"
  }
}
```

#### Namespace commands

```bash
vdb namespace create project-alpha
vdb namespace use project-alpha
vdb namespace list
```

Command-file object:

```json
{
  "command": "namespace create",
  "args": {
    "name": "project-alpha"
  }
}
```

Human output for `namespace use`:

```text
Using namespace project-alpha for this project.
```

JSON:

```json
{
  "ok": true,
  "action": "namespace-use",
  "namespace": "project-alpha"
}
```

#### Command introspection commands

```bash
vdb command list
vdb command schema add
vdb command module list
```

Command-file object:

```json
{
  "command": "command schema",
  "args": {
    "commandName": "add"
  }
}
```

Human output:

```text
Available commands:
init
doctor
add
get
update
delete
restore
history
list
search
relate
relationships
lineage
explain
schema list
...
```

JSON for `vdb command schema add`:

```json
{
  "ok": true,
  "action": "command-schema",
  "command": "add",
  "schema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object"
  }
}
```

### Command schemas

Each command must have a normalized argument schema stored alongside the codebase, not in the database.

Example naming convention:

```text
src/commands/add.command.ts
src/command-schemas/add.schema.json
```

Important design decision: the command schema validates the **normalized handler input**, not the raw tokenized CLI argv. That means:

* yargs handles flag parsing,
* the command module’s `parse()` normalizes aliases/files/defaults,
* the normalized object is validated against the JSON schema,
* the exact same schema is used for command-file invocation.

That keeps command-file support and CLI behavior aligned.

### Command-file specification

Top-level command-file document:

```json
{
  "$schema": "vdb:command-file",
  "type": "object-or-array",
  "allowed": "single command object or array of command objects"
}
```

Command entry shape:

```json
{
  "command": "add",
  "args": {
    "logicalType": "note",
    "title": "Local Postgres exists",
    "content": "The local machine already has Postgres installed."
  },
  "meta": {
    "label": "Capture environment fact"
  }
}
```

Sequential execution semantics:

1. command-file paths are processed in CLI order,
2. object form is normalized to a one-entry array,
3. array entries run in array order,
4. next file starts after prior file completes.

Recommended v1 behavior:

* **default:** stop on first failure,
* **support:** `--continue-on-error`,
* **support:** `--dry-run`,
* **defer:** general `--transaction` across command files.

Why defer `--transaction`: once command files can load custom commands and can invoke embedding providers, a general rollback promise becomes misleading. Keep transactionality inside storage-backed domain services and consider a later restricted transaction mode only for built-in storage-mutating commands.

Recommended aggregated JSON result:

```json
{
  "ok": true,
  "action": "command-file",
  "results": [
    {
      "path": "examples/step1.json",
      "index": 0,
      "command": "add",
      "ok": true,
      "result": {
        "logicalId": "log_...",
        "recordId": "rec_..."
      }
    }
  ]
}
```

### Custom command modules

Custom commands should be loaded from path-delimited environment variable `VDB_COMMAND_PATHS`.

Example:

```bash
export VDB_COMMAND_PATHS="./vdb-commands:../shared-vdb-commands"
```

On Windows, use the platform delimiter automatically through `path.delimiter`.

Supported resolution rules:

* file path to `.js`, `.cjs`, or `.mjs`,
* directory path scanned for compatible module files,
* package directory with `package.json` `main` or explicit `vdb.commandEntry`.

Expected export:

```ts
export default commandModule;
```

or

```ts
export const commandModule = { ... };
```

Compatibility checks:

* `apiVersion === 1`
* unique command name
* accessible command schema
* module loads without side-effect failure

Recommended conflict policy:

* built-in commands always win by default,
* conflicting custom commands produce `CUSTOM_COMMAND_LOAD_FAILED`,
* later optional flag `--allow-command-override` can be considered, but not in v1.

## Testing, error handling, agent safety, and documentation

### Testing strategy

Use three layers.

**Unit tests**
* ID generation
* clock abstraction
* config resolution
* command-schema validation
* command-file parsing
* record normalization
* record validation
* versioning logic
* schema validation
* embedding text construction
* relationship validation
* evidence enforcement
* lineage protection
* output formatting
* error mapping

**Integration tests**
* PostgreSQL provider migration
* PostgreSQL provider CRUD and search
* fake embedding provider integration
* OpenRouter provider request shaping with mocked HTTP
* add/get/search flow
* update/history flow
* delete/restore flow
* schema registration and validation flow
* relationship flow
* command-file flow

**CLI tests**
* exit code
* JSON envelope shape
* key fields
* human output smoke assertions
* error output shape

### Error model

Recommended error codes:

* `BACKEND_CONNECTION_FAILED`
* `EMBEDDING_PROVIDER_FAILED`
* `COMMAND_SCHEMA_VALIDATION_FAILED`
* `COMMAND_FILE_INVALID`
* `COMMAND_FILE_STEP_FAILED`
* `RECORD_SCHEMA_VALIDATION_FAILED`
* `RECORD_NOT_FOUND`
* `LOGICAL_RECORD_NOT_FOUND`
* `SCHEMA_NOT_FOUND`
* `EVIDENCE_REQUIRED`
* `LINEAGE_RELATIONSHIP_PROTECTED`
* `INVALID_RELATIONSHIP_CATEGORY`
* `CUSTOM_COMMAND_LOAD_FAILED`
* `SYSTEM_RECORD_EXCLUDED`
* `NAMESPACE_NOT_FOUND`
* `INVALID_FILTER`
* `CONFIG_NOT_INITIALIZED`

The mapper should turn internal exceptions into stable output envelopes. Human output may include color and indentation; JSON output must remain strict and stable.

### Agent safety and governance model

This product materially improves autonomous-agent behavior when the following defaults are enforced:

* writes are versioned, not destructive,
* deletes are tombstones,
* evidence is required for update/delete/restore unless explicitly omitted,
* lineage relationships are protected,
* schemas are discoverable and enforceable,
* system records are excluded from default search,
* source and confidence can be captured,
* stale embeddings can be detected,
* explain output gives provenance,
* complex multi-step operations can be prevalidated with command files and `--dry-run`.

Recommended guidance for `docs/AGENT.md`:

* search before updating,
* inspect `history` and `relationships`,
* use `--json`,
* prefer command files for multi-step work,
* supply evidence whenever possible,
* never store secrets in normal content or metadata,
* prefer `update` over replacement semantics,
* prefer `delete` only when obsolescence is real,
* record failed attempts as first-class memories.

OpenRouter’s authentication docs also explicitly warn that API keys must be protected and never committed; that should be echoed in vdb documentation and in secret-redaction rules for embedding text construction. citeturn6view10

### Documentation plan

Generate the following documentation set:

```text
docs/
  AGENT.md
  agent-quickstart.md
  cli-reference.md
  command-file-reference.md
  record-model.md
  schema-system.md
  relationship-model.md
  search-guide.md
  custom-command-modules.md
  backend-configuration.md
  embedding-configuration.md
  troubleshooting.md
  examples/
    add-decision.md
    update-with-evidence.md
    search-project-memory.md
    register-schema.md
    batch-command-file.md
```

`docs/AGENT.md` must be deliberately short and operational:

* core invariants
* ID prefixes
* common commands
* record lifecycle
* evidence rules
* schema lookup behavior
* search defaults
* command-file examples
* failure handling

## Commit-by-commit roadmap, risks, open questions, and build specification

### Roadmap structure

The roadmap below is written as implementation instructions. Each commit is independently understandable and deliberately scoped.

### Scaffold the TypeScript CLI

**Commit number:** 1

**Suggested commit message:**  
`chore(repo): scaffold TypeScript Node CLI project with yargs and tests`

**Goal**  
Create the repository skeleton, executable entrypoint, TypeScript build, and test runner.

**User/Agent Value**  
This produces a runnable `vdb` binary and a repeatable test harness. It unlocks all later incremental work.

**Scope**  
Initialize Node/TypeScript project, add `yargs`, add test runner, add `bin/vdb.js`, add `src/cli/main.ts`, wire `npm run build`, `npm test`, and `npm run cli`.

**Out of scope**  
No real commands. No storage. No embedding.

**Files to create or modify**  
Create:
- `package.json`
- `tsconfig.json`
- `vitest.config.ts`
- `bin/vdb.js`
- `src/cli/main.ts`
- `tests/cli/smoke.test.ts`

Modify:
- repository root config files

**Interfaces and contracts used**  
None yet beyond placeholder command bootstrap.

**Implementation details**  
`bin/vdb.js` should invoke compiled JS under `dist`. `src/cli/main.ts` should export a `runCli(argv: string[])` function so CLI tests can call it. The smoke path should print help and exit `0`.

**Data flow**  
`node bin/vdb.js -> dist/cli/main.js -> yargs help`

**CLI commands added or changed**  
```bash
vdb --help
vdb --version
```

**Command-file support**  
No.

**Expected human output**
```text
vdb <command>

Commands:
  vdb help  Show help
```

**Expected JSON output**  
None.

**Automated tests**
Unit:
- package scripts exist
- `runCli()` returns success on `--help`

CLI:
- `vdb --help` exit code `0`
- `vdb --version` exit code `0`

**Manual command-line tests**
```bash
npm install
npm run build
node bin/vdb.js --help
```

**Acceptance criteria**
* build succeeds
* help renders
* tests pass

**Failure cases to test**
* missing compiled entrypoint after build misconfiguration
* invalid tsconfig path mapping

**References to report sections**  
See “Core architecture” and “Recommended TypeScript package structure.”

**Dependencies on previous commits**  
None.

**Follow-up commits**  
All later commits.

**Definition of done**
* executable exists
* help path works
* build/test scripts work

### Define core contracts and domain types

**Commit number:** 2

**Suggested commit message:**  
`feat(core): add command, storage, search, embedding, config, clock, and id contracts`

**Goal**  
Lock the application boundaries before writing implementation code.

**User/Agent Value**  
Prevents architectural drift and makes fake providers possible early.

**Scope**  
Add contracts under `src/core/contracts`, plus core domain type declarations for records, schemas, relationships, search queries, and result envelopes.

**Out of scope**  
No concrete command implementations. No backend code.

**Files to create or modify**  
Create:
- `src/core/contracts/VdbCommandModule.ts`
- `src/core/contracts/VdbCommandContext.ts`
- `src/core/contracts/StorageProvider.ts`
- `src/core/contracts/SearchProvider.ts`
- `src/core/contracts/EmbeddingProvider.ts`
- `src/core/contracts/OutputFormatter.ts`
- `src/core/contracts/ErrorMapper.ts`
- `src/core/contracts/ConfigResolver.ts`
- `src/core/contracts/Clock.ts`
- `src/core/contracts/IdGenerator.ts`
- `src/core/records/RecordTypes.ts`
- `src/core/schemas/SchemaTypes.ts`
- `src/core/relationships/RelationshipTypes.ts`
- `src/core/search/SearchTypes.ts`
- `tests/unit/contracts/contracts.test.ts`

**Interfaces and contracts used**  
All listed above.

**Implementation details**  
Keep contracts intentionally small. Expose result types and normalized-input types. Add comments describing invariants, especially category-specific relationship endpoint rules and immutable version semantics.

**Data flow**  
No runtime data path yet; this commit defines the surfaces.

**CLI commands added or changed**  
None.

**Command-file support**  
No.

**Expected human output**  
None.

**Expected JSON output**  
None.

**Automated tests**
Unit:
- contracts compile
- discriminated unions for relationship categories behave correctly

**Manual command-line tests**  
`npm test`

**Acceptance criteria**
* all contract files compile
* no circular imports
* tests pass

**Failure cases to test**
* impossible relationship endpoint combinations rejected by type guards

**References to report sections**  
See “Core contracts and interfaces,” “Final record model,” and “Relationship model.”

**Dependencies on previous commits**  
Commit 1.

**Follow-up commits**  
Commits 3–20.

**Definition of done**
* contracts exist
* types compile
* future services can depend on contracts only

### Add result envelopes, output formatters, and error model

**Commit number:** 3

**Suggested commit message:**  
`feat(core): add result envelopes, output formatters, and structured error mapping`

**Goal**  
Establish stable human and JSON output behavior before commands become numerous.

**User/Agent Value**  
Agents need stable `--json`; humans need readable defaults.

**Scope**  
Implement `VdbError`, error codes, `JsonOutputFormatter`, `HumanOutputFormatter`, and a default error mapper.

**Out of scope**  
No real command behavior.

**Files to create or modify**  
Create:
- `src/core/errors/VdbError.ts`
- `src/core/errors/errorCodes.ts`
- `src/core/errors/DefaultErrorMapper.ts`
- `src/core/output/envelopes.ts`
- `src/core/output/JsonOutputFormatter.ts`
- `src/core/output/HumanOutputFormatter.ts`
- `tests/unit/output/JsonOutputFormatter.test.ts`
- `tests/unit/errors/DefaultErrorMapper.test.ts`

**Interfaces and contracts used**  
`OutputFormatter`, `ErrorMapper`, result-envelope types.

**Implementation details**  
Define canonical success envelope and canonical failure envelope. Ensure JSON formatter never emits `undefined`. Ensure human formatter can render tables or summaries from normalized result objects.

**Data flow**  
`service result/error -> error mapper -> formatter -> stdout/stderr`

**CLI commands added or changed**  
None visible yet.

**Command-file support**  
No.

**Expected human output**
```text
Error: Record failed schema validation.
Hint: Run vdb schema show decision to inspect the current schema.
```

**Expected JSON output**
```json
{
  "ok": false,
  "error": {
    "code": "RECORD_SCHEMA_VALIDATION_FAILED",
    "message": "Record failed schema validation.",
    "details": {},
    "hint": "Run vdb schema show decision to inspect the current schema."
  }
}
```

**Automated tests**
Unit:
- success envelope formatting
- error envelope formatting
- error mapper converts thrown `VdbError`
- unknown exceptions become generic internal failure

CLI:
- placeholder command with `--json` returns valid JSON

**Manual command-line tests**
No substantial manual testing beyond unit/CLI smoke.

**Acceptance criteria**
* output shapes are stable
* error codes are centralized
* tests pass

**Failure cases to test**
* details object omitted
* unknown error without code

**References to report sections**  
See “Common CLI conventions” and “Error model.”

**Dependencies on previous commits**  
Commits 1–2.

**Follow-up commits**  
All command commits.

**Definition of done**
* formatter contracts are concrete
* error behavior is centralized

### Wire CLI registry and yargs bootstrap

**Commit number:** 4

**Suggested commit message:**  
`feat(cli): add command registry, composition root, and yargs command loading`

**Goal**  
Create the runtime structure that loads command modules and dispatches handlers.

**User/Agent Value**  
Makes the CLI extensible and validates the application skeleton early.

**Scope**  
Add command registry, module loader for built-ins, composition root, placeholder implementations for `command list`, and global `--json`.

**Out of scope**  
Command schemas, command files, storage.

**Files to create or modify**  
Create:
- `src/cli/createCli.ts`
- `src/cli/compositionRoot.ts`
- `src/cli/commandRegistry.ts`
- `src/cli/commandLoader.ts`
- `src/commands/command/list.command.ts`
- `tests/unit/cli/commandRegistry.test.ts`
- `tests/cli/command-list.test.ts`

**Interfaces and contracts used**  
`VdbCommandModule`, `VdbCommandContext`

**Implementation details**  
Registry should support lookup by normalized command name, nested names like `schema list`, and later custom modules. Composition root should construct placeholder dependencies.

**Data flow**  
`argv -> yargs -> command registry -> command module parse/run -> formatter`

**CLI commands added or changed**
```bash
vdb command list
vdb command list --json
```

**Command-file support**  
Not yet.

**Expected human output**
```text
Built-in commands:
command list
```

**Expected JSON output**
```json
{
  "ok": true,
  "action": "command-list",
  "commands": ["command list"]
}
```

**Automated tests**
Unit:
- registry adds and resolves modules
- nested commands supported
- duplicate names rejected

CLI:
- `vdb command list`
- `vdb command list --json`

**Manual command-line tests**
```bash
node bin/vdb.js command list
```

**Acceptance criteria**
* modular command loading works
* duplicate command detection exists

**Failure cases to test**
* duplicate command names
* malformed module registration

**References to report sections**  
See “Core architecture” and “Custom command modules.”

**Dependencies on previous commits**  
Commits 1–3.

**Follow-up commits**  
Command schemas, command files, custom modules.

**Definition of done**
* registry exists
* placeholder command executes through full path

### Add command schemas and command introspection

**Commit number:** 5

**Suggested commit message:**  
`feat(cli): validate normalized command inputs with JSON schemas`

**Goal**  
Make command inputs discoverable and reusable for command-file execution.

**User/Agent Value**  
Agents can ask the CLI for schemas instead of reverse-engineering flags.

**Scope**  
Add schema files for existing commands, schema loader, schema validation, `vdb command schema <name>`, and richer `vdb command list`.

**Out of scope**  
Command-file execution.

**Files to create or modify**  
Create:
- `src/command-schemas/command-list.schema.json`
- `src/command-schemas/command-schema.schema.json`
- `src/cli/schemaLoader.ts`
- `src/commands/command/schema.command.ts`
- `tests/unit/cli/schemaLoader.test.ts`
- `tests/cli/command-schema.test.ts`

Modify:
- command registry
- placeholder command modules

**Interfaces and contracts used**  
`VdbCommandModule.schemaPath`

**Implementation details**  
Validate normalized inputs after `parse()`. The `command schema` command should emit raw JSON schema. Help text should mention command schemas are for normalized inputs and command-file invocation.

**Data flow**  
`argv -> parse() -> normalized input -> schema validator -> run()`

**CLI commands added or changed**
```bash
vdb command schema command-list
vdb command schema command-schema --json
```

**Command-file support**  
No, but the same schemas will be used later.

**Expected human output**
```text
Schema for command schema
Path: src/command-schemas/command-schema.schema.json
```

**Expected JSON output**
```json
{
  "ok": true,
  "action": "command-schema",
  "command": "command schema",
  "schema": {
    "type": "object",
    "required": ["commandName"]
  }
}
```

**Automated tests**
Unit:
- schema loader loads JSON file
- valid normalized input passes
- invalid normalized input fails

CLI:
- command schema outputs schema
- invalid args produce `COMMAND_SCHEMA_VALIDATION_FAILED`

**Manual command-line tests**
```bash
node bin/vdb.js command schema command-list --json
```

**Acceptance criteria**
* schemas are associated one-to-one with commands
* invalid normalized input is rejected

**Failure cases to test**
* missing schema file
* invalid JSON schema file
* unknown command schema request

**References to report sections**  
See “Command schemas.”

**Dependencies on previous commits**  
Commits 1–4.

**Follow-up commits**  
Command-file runner.

**Definition of done**
* command schemas are real artifacts
* introspection works

### Implement command-file runner and dry-run

**Commit number:** 6

**Suggested commit message:**  
`feat(cli): execute validated commands from JSON command files`

**Goal**  
Allow agents to execute one or more commands declaratively.

**User/Agent Value**  
Multi-step automation becomes repeatable and safer than shell-string construction.

**Scope**  
Add `--command-file`, base command-file schema, support object or array form, sequential execution, aggregated results, `--dry-run`, stop on first failure by default.

**Out of scope**  
Continue-on-error. General transaction mode.

**Files to create or modify**  
Create:
- `src/cli/commandFileRunner.ts`
- `src/cli/commandFileSchema.ts`
- `src/command-schemas/command-file.schema.json`
- `tests/unit/cli/commandFileRunner.test.ts`
- `tests/cli/command-file.test.ts`

Modify:
- `src/cli/main.ts`
- `src/cli/createCli.ts`

**Interfaces and contracts used**  
`VdbCommandModule`, normalized command schemas, command-file document type.

**Implementation details**  
Normalize each file into entries with `path` and `index`. Validate base entry shape, then validate `args` against the target command schema. `--dry-run` should validate and produce execution plan but not call a mutating command’s `run()`; pass `dryRun=true` through context.

**Data flow**  
`--command-file -> parser -> validator -> registry -> per-entry schema validation -> sequential run -> aggregator -> formatter`

**CLI commands added or changed**
```bash
vdb --command-file=examples/add-note.json --json
vdb --command-file=examples/a.json --command-file=examples/b.json --dry-run --json
```

**Command-file support**  
Yes.

**Expected human output**
```text
Executed 2 commands successfully.
1. add: created rec_...
2. search: returned 1 result
```

**Expected JSON output**
```json
{
  "ok": true,
  "action": "command-file",
  "results": [
    {
      "path": "examples/add-note.json",
      "index": 0,
      "command": "add",
      "ok": true
    }
  ]
}
```

**Automated tests**
Unit:
- parses object form
- parses array form
- preserves order
- dry-run skips execution

CLI:
- executes one file
- executes two files in order
- stops on first failure
- returns file path and index in error details

**Manual command-line tests**
```bash
node bin/vdb.js --command-file=examples/add-note.json --dry-run --json
```

**Acceptance criteria**
* object and array forms work
* default stop-on-error works
* dry-run works

**Failure cases to test**
* missing file
* invalid JSON
* unknown command
* invalid args object

**References to report sections**  
See “Command-file specification.”

**Dependencies on previous commits**  
Commits 1–5.

**Follow-up commits**  
Continue-on-error later.

**Definition of done**
* command files execute sequentially
* dry-run supported
* tests pass

### Add config resolution, project context, namespace state, clock, and IDs

**Commit number:** 7

**Suggested commit message:**  
`feat(core): add config resolution, namespace context, system clock, and ULID generators`

**Goal**  
Create deterministic configuration and project-local context.

**User/Agent Value**  
Commands become reproducible across projects and testable via fake clock/ID providers.

**Scope**  
Implement config resolution order, project `.vdb/config.json`, user-level fallback config, namespace context persistence, `Clock`, `IdGenerator`, and namespace commands that only change local config state if backend is not yet initialized.

**Out of scope**  
Real namespace rows in Postgres; those arrive with backend.

**Files to create or modify**  
Create:
- `src/core/config/resolveConfig.ts`
- `src/core/config/configTypes.ts`
- `src/core/time/SystemClock.ts`
- `src/core/ids/UlidGenerator.ts`
- `src/commands/namespace/list.command.ts`
- `src/commands/namespace/use.command.ts`
- `src/commands/namespace/create.command.ts`
- related command schemas
- `tests/unit/config/resolveConfig.test.ts`

**Interfaces and contracts used**  
`ConfigResolver`, `Clock`, `IdGenerator`

**Implementation details**  
Config order: CLI flags > env > project config > user config > defaults. `namespace use` should write project-local current namespace. `namespace create` should be allowed to create config stub now, and will later also create DB row once the backend exists.

**Data flow**  
`cwd/env/flags -> config resolver -> context`

**CLI commands added or changed**
```bash
vdb namespace list
vdb namespace use project-alpha
vdb namespace create project-alpha
```

**Command-file support**  
Yes.

**Expected human output**
```text
Using namespace project-alpha for this project.
```

**Expected JSON output**
```json
{
  "ok": true,
  "action": "namespace-use",
  "namespace": "project-alpha"
}
```

**Automated tests**
Unit:
- config precedence
- namespace persistence
- deterministic IDs with fake generator

CLI:
- namespace use writes config
- namespace list shows current configured namespace

**Manual command-line tests**
```bash
node bin/vdb.js namespace create project-alpha
node bin/vdb.js namespace use project-alpha
```

**Acceptance criteria**
* config precedence works
* namespace context persists
* time/ID contracts are injectable

**Failure cases to test**
* invalid config JSON
* invalid namespace name

**References to report sections**  
See “Common CLI conventions” and “Documentation plan.”

**Dependencies on previous commits**  
Commits 1–6.

**Follow-up commits**  
Backend connection and real namespace persistence.

**Definition of done**
* config works
* namespace state works
* clock/ids injectable

### Create fake storage and fake embedding providers

**Commit number:** 8

**Suggested commit message:**  
`test(core): add fake storage and embedding providers for isolated domain tests`

**Goal**  
Enable service-first testing without waiting for PostgreSQL or OpenRouter.

**User/Agent Value**  
Speeds implementation and protects against regressions.

**Scope**  
Implement in-memory fake storage/search provider and fake embedding provider.

**Out of scope**  
Production backend.

**Files to create or modify**  
Create:
- `src/core/storage/fakes/FakeStorageProvider.ts`
- `src/core/storage/fakes/FakeSearchProvider.ts`
- `src/test-support/FakeEmbeddingProvider.ts`
- `tests/unit/test-support/FakeStorageProvider.test.ts`

**Interfaces and contracts used**  
`StorageProvider`, `SearchProvider`, `EmbeddingProvider`

**Implementation details**  
Fake storage should support transactions, logical/current lookups, version history, and relationship collections sufficiently for service tests. Fake embedding provider should deterministically map input strings to numeric vectors.

**Data flow**  
Service tests only.

**CLI commands added or changed**  
None directly.

**Command-file support**  
No new behavior.

**Expected human output**  
None.

**Expected JSON output**  
None.

**Automated tests**
Unit:
- fake transaction rollback
- fake search ranking deterministic
- fake embedding dimensions fixed

**Manual command-line tests**  
None.

**Acceptance criteria**
* domain services can be tested without PostgreSQL
* fake providers obey contracts

**Failure cases to test**
* fake transaction rollback path
* malformed record in fake store

**References to report sections**  
See “Testing strategy.”

**Dependencies on previous commits**  
Commits 1–7.

**Follow-up commits**  
Postgres provider, record services.

**Definition of done**
* usable fake providers exist
* future service tests can run fast

### Add PostgreSQL provider, migrations, and health checks

**Commit number:** 9

**Suggested commit message:**  
`feat(storage): implement PostgreSQL provider, migrations, and backend health checks`

**Goal**  
Bring up the selected production backend early.

**User/Agent Value**  
The CLI can now verify and prepare its real datastore.

**Scope**  
Implement PostgreSQL connection, migrator, SQL migration files, health check, real namespace table support, and `vector` extension check.

**Out of scope**  
Record services. Search queries. Embedding provider.

**Files to create or modify**  
Create:
- `src/core/storage/postgres/PostgresStorageProvider.ts`
- `src/core/storage/postgres/PostgresMigrator.ts`
- `src/core/storage/postgres/sql/001_init.sql`
- `src/core/storage/postgres/sql/002_indexes.sql`
- `tests/integration/storage/postgres.migrate.test.ts`
- `tests/integration/storage/postgres.health.test.ts`

**Interfaces and contracts used**  
`StorageProvider`

**Implementation details**  
Use explicit SQL files and a lightweight migration history table. `migrate()` runs inside a lock to prevent concurrent migration collisions. Add namespace table and built-in default namespace row. Validate that the `vector` extension exists or can be created.

**Data flow**  
`config -> postgres provider -> migrate/health`

**CLI commands added or changed**  
No new command yet, but upcoming `init` and `doctor` will use this.

**Command-file support**  
Not directly.

**Expected human output**  
None yet.

**Expected JSON output**  
None yet.

**Automated tests**
Integration:
- creates schema on empty DB
- rerunning migrations is idempotent
- missing extension yields structured health failure

**Manual command-line tests**
Prepare a local test DB and run migration integration tests.

**Acceptance criteria**
* migrations run cleanly
* health checks distinguish connection vs extension vs migration problems

**Failure cases to test**
* wrong DB credentials
* missing create-extension privilege
* partially applied migration

**References to report sections**  
See “Recommended PostgreSQL physical model” and “Final backend recommendation.”

**Dependencies on previous commits**  
Commits 1–8.

**Follow-up commits**  
Init/doctor and record services.

**Definition of done**
* real backend is reachable
* migrations are reliable

### Add OpenRouter embedding provider

**Commit number:** 10

**Suggested commit message:**  
`feat(embeddings): implement OpenRouter embedding provider with retries and batch support`

**Goal**  
Enable real semantic embedding generation behind an abstraction.

**User/Agent Value**  
The product’s primary retrieval value can now be wired end-to-end.

**Scope**  
Implement `OpenRouterEmbeddingProvider`, request/response parsing, model info lookup, retry/backoff, and secure error handling.

**Out of scope**  
Embedding text builder and record service use.

**Files to create or modify**  
Create:
- `src/core/embeddings/OpenRouterEmbeddingProvider.ts`
- `src/core/embeddings/EmbeddingTypes.ts`
- `tests/unit/embeddings/OpenRouterEmbeddingProvider.test.ts`
- `tests/integration/embeddings/openrouter.mocked.test.ts`

**Interfaces and contracts used**  
`EmbeddingProvider`

**Implementation details**  
Support single and batch input. Parse dimensions from the actual returned vector length. Support route/provider options from config. Respect `Retry-After` on 429/503 if present. Map auth and credits failures to `EMBEDDING_PROVIDER_FAILED`.

**Data flow**  
`EmbeddingRequest -> OpenRouter API -> EmbeddingResult`

**CLI commands added or changed**  
None directly.

**Command-file support**  
No new command behavior.

**Expected human output**  
None directly.

**Expected JSON output**  
None directly.

**Automated tests**
Unit:
- request body shape
- batch responses parsed
- error bodies mapped
- secret redaction verified

Integration:
- mocked OpenRouter endpoint returns deterministic vectors

**Manual command-line tests**
Use a small internal harness or future `doctor --check-embeddings`.

**Acceptance criteria**
* provider contract implemented
* batch support works
* errors are structured

**Failure cases to test**
* 401 bad API key
* 402 insufficient credits
* 429 with retry-after
* malformed response body

**References to report sections**  
See “Embedding provider and OpenRouter strategy.”

**Dependencies on previous commits**  
Commits 1–9.

**Follow-up commits**  
Embedding text builder and add/search.

**Definition of done**
* real embedding provider exists
* mocked tests pass

### Implement record normalization, validation, and embedding text builder

**Commit number:** 11

**Suggested commit message:**  
`feat(records): add record normalizer, validators, and embedding text construction`

**Goal**  
Prepare clean domain logic for record writes before exposing user-facing commands.

**User/Agent Value**  
Later add/update behavior becomes predictable and schema-aware.

**Scope**  
Implement `RecordNormalizer`, `RecordValidator`, `RecordFactory`, `EmbeddingTextBuilder`, and schema-aware embedding template resolution.

**Out of scope**  
Actual command wiring.

**Files to create or modify**  
Create:
- `src/core/records/RecordNormalizer.ts`
- `src/core/records/RecordValidator.ts`
- `src/core/records/RecordFactory.ts`
- `src/core/embeddings/EmbeddingTextBuilder.ts`
- `tests/unit/records/RecordValidator.test.ts`
- `tests/unit/embeddings/EmbeddingTextBuilder.test.ts`

**Interfaces and contracts used**  
Record types, schema types, embedding provider input shapes.

**Implementation details**  
Normalize missing arrays/objects, trim strings, compute `contentHash`, compute `embeddingTextHash`, and exclude blocked field paths from embedding text. Generic fallback template must work even when no schema is present.

**Data flow**  
`input record -> normalizer -> validator -> embedding text -> hashes`

**CLI commands added or changed**  
None.

**Command-file support**  
No direct impact yet.

**Expected human output**  
None.

**Expected JSON output**  
None.

**Automated tests**
Unit:
- default values applied
- content hash stable
- excluded fields omitted from embedding text
- fallback template works
- stale determination works when schema template changes

**Manual command-line tests**  
None.

**Acceptance criteria**
* validators are reusable
* embedding text is deterministic

**Failure cases to test**
* empty logical type
* invalid record kind
* secret fields included accidentally
* oversized content truncation edge cases

**References to report sections**  
See “Final record model” and “Embedding text construction.”

**Dependencies on previous commits**  
Commits 1–10.

**Follow-up commits**  
Add and get.

**Definition of done**
* record prep logic exists
* future services can compose it

### Implement init, doctor, and real namespace commands

**Commit number:** 12

**Suggested commit message:**  
`feat(cli): add init, doctor, and backend-backed namespace commands`

**Goal**  
Expose backend initialization and health checking to users.

**User/Agent Value**  
Users can prepare a project and validate environment correctness before storing data.

**Scope**  
Implement `vdb init`, `vdb doctor`, and update namespace commands to create/list namespaces in PostgreSQL.

**Out of scope**  
Record CRUD.

**Files to create or modify**  
Create:
- `src/commands/init.command.ts`
- `src/commands/doctor.command.ts`
- related command schemas
- integration and CLI tests

Modify:
- namespace command implementations
- composition root to use real provider

**Interfaces and contracts used**  
`StorageProvider`, `EmbeddingProvider`, `ConfigResolver`

**Implementation details**  
`init` writes project config if missing, runs migrations, seeds built-ins. `doctor` reports checks array. Namespace create/list/use should now persist namespace rows where appropriate.

**Data flow**  
`command -> storage migrate/health -> formatter`

**CLI commands added or changed**
```bash
vdb init
vdb doctor
vdb namespace create project-alpha
```

**Command-file support**  
Yes.

**Expected human output**
```text
Initialized vdb in this project.
```

**Expected JSON output**
```json
{
  "ok": true,
  "action": "init",
  "namespace": "default"
}
```

**Automated tests**
Integration:
- init migrates DB and seeds built-ins
- doctor reports success on healthy setup
- namespace create/list/use works

CLI:
- `vdb doctor --json`
- `vdb init --json`

**Manual command-line tests**
```bash
vdb init
vdb doctor --json
vdb namespace create project-alpha
```

**Acceptance criteria**
* healthy system initializes cleanly
* doctor is actionable

**Failure cases to test**
* backend unavailable
* config unwritable
* no OpenRouter key configured

**References to report sections**  
See “Required commands and recommended behavior.”

**Dependencies on previous commits**  
Commits 1–11.

**Follow-up commits**  
Add/get/search.

**Definition of done**
* init and doctor usable
* namespace commands real

### Implement add and get

**Commit number:** 13

**Suggested commit message:**  
`feat(records): add create and fetch commands for versioned semantic records`

**Goal**  
Deliver the first real write/read vertical slice.

**User/Agent Value**  
Users and agents can store semantic records and fetch them again.

**Scope**  
Implement `RecordService.create()`, `RecordService.get()`, `vdb add`, and `vdb get`.

**Out of scope**  
Search. Update. History.

**Files to create or modify**  
Create:
- `src/core/records/RecordService.ts`
- `src/commands/add.command.ts`
- `src/commands/get.command.ts`
- related command schemas
- integration and CLI tests

**Interfaces and contracts used**  
Storage, embedding provider, normalizer, validator, formatter.

**Implementation details**  
Create one logical row plus one version row. Resolve schema if present but do not yet enforce schema records beyond built-in meta types. Generate embedding before commit in default strict mode. Store embedding metadata. `get` should resolve by logical ID or record ID.

**Data flow**  
`CLI -> parse -> schema validate -> RecordService.create/get -> storage + embeddings -> formatter`

**CLI commands added or changed**
```bash
vdb add --logical-type note --title "Test" --content "Hello"
vdb get log_...
vdb get rec_... --json
```

**Command-file support**  
Yes.

**Expected human output**
```text
Created note log_... as rec_... version 1.
```

**Expected JSON output**
```json
{
  "ok": true,
  "action": "created",
  "logicalId": "log_...",
  "recordId": "rec_...",
  "version": 1
}
```

**Automated tests**
Integration:
- add creates logical and version rows
- get by logical ID returns current
- get by record ID returns exact version

CLI:
- `vdb add ... --json`
- `vdb get <id> --json`

**Manual command-line tests**
```bash
vdb add --logical-type note --title "Test" --content "Hello" --json
vdb get log_... --json
```

**Acceptance criteria**
* add/get work end-to-end with real backend
* ID prefixes and JSON outputs are stable

**Failure cases to test**
* missing required args
* embedding provider failure
* unknown logical ID
* record with invalid kind/type

**References to report sections**  
See “Final record model” and “Required commands and recommended behavior.”

**Dependencies on previous commits**  
Commits 1–12.

**Follow-up commits**  
Search, list, update.

**Definition of done**
* first real vertical slice complete
* tests and manual scenario pass

### Implement search and list

**Commit number:** 14

**Suggested commit message:**  
`feat(search): add semantic search and current-record listing`

**Goal**  
Deliver the product’s main value: retrieval by meaning.

**User/Agent Value**  
Agents can now search stored knowledge semantically and list records by type.

**Scope**  
Implement `SearchService`, vector search via PostgreSQL, `vdb search`, and `vdb list <logicalType>`.

**Out of scope**  
Hybrid mode. Explain. Inclusion flags.

**Files to create or modify**  
Create:
- `src/core/search/SearchService.ts`
- `src/core/storage/postgres/PostgresSearchProvider.ts`
- `src/commands/search.command.ts`
- `src/commands/list.command.ts`
- related schemas
- integration and CLI tests

**Interfaces and contracts used**  
`SearchProvider`, `EmbeddingProvider`

**Implementation details**  
Default query path:
- embed query,
- search current active non-system rows,
- order by cosine distance,
- return schema refs only.
`list` should reuse record query helpers, not duplicate storage logic.

**Data flow**  
`query -> embeddings -> vector search -> record fetch -> formatter`

**CLI commands added or changed**
```bash
vdb search "hello"
vdb list note
```

**Command-file support**  
Yes.

**Expected human output**
```text
Search: hello
1. note log_... score 0.82 Test
```

**Expected JSON output**
```json
{
  "ok": true,
  "action": "search",
  "query": "hello",
  "results": [
    {
      "recordId": "rec_...",
      "logicalId": "log_...",
      "score": 0.82
    }
  ]
}
```

**Automated tests**
Integration:
- add/search/get flow
- search excludes system and deleted by default
- list returns current records only

CLI:
- `vdb search "hello" --json`
- `vdb list note --json`

**Manual command-line tests**
```bash
vdb add --logical-type note --title "Hello" --content "Semantic search test"
vdb search "semantic test" --json
```

**Acceptance criteria**
* semantic search works with real embeddings or fake provider in tests
* defaults match spec

**Failure cases to test**
* empty query
* query embedding failure
* no results

**References to report sections**  
See “Search and query model.”

**Dependencies on previous commits**  
Commits 1–13.

**Follow-up commits**  
Update/history and advanced search.

**Definition of done**
* semantic search is real
* list command works

### Implement versioned update and history

**Commit number:** 15

**Suggested commit message:**  
`feat(versioning): add immutable updates and record history`

**Goal**  
Enable safe refinement of existing knowledge.

**User/Agent Value**  
Changes become auditable instead of destructive.

**Scope**  
Implement `VersioningService`, `vdb update`, and `vdb history`.

**Out of scope**  
Evidence requirement enforcement. Delete/restore.

**Files to create or modify**  
Create:
- `src/core/records/VersioningService.ts`
- `src/commands/update.command.ts`
- `src/commands/history.command.ts`
- related schemas
- tests

**Interfaces and contracts used**  
Record service, storage transaction support, clock, IDs.

**Implementation details**  
`update` locks current logical row, creates a new version, updates current pointer, stores `changeReason`, and creates `previous-version` lineage internally even before the broader relationship service is finalized. Accept optional evidence for now but do not yet require it.

**Data flow**  
`update args -> validate -> versioning tx -> history read path`

**CLI commands added or changed**
```bash
vdb update log_... --content "Updated" --change-reason "Clarified wording"
vdb history log_...
```

**Command-file support**  
Yes.

**Expected human output**
```text
Updated log_... to version 2.
```

**Expected JSON output**
```json
{
  "ok": true,
  "action": "updated",
  "logicalId": "log_...",
  "version": 2
}
```

**Automated tests**
Integration:
- update creates new immutable version
- previous current becomes non-current
- history returns ordered versions

CLI:
- update through CLI
- history through CLI

**Manual command-line tests**
```bash
vdb update log_... --content "Updated" --change-reason "Test" --json
vdb history log_... --json
```

**Acceptance criteria**
* immutable updates work
* current pointer correct
* history accurate

**Failure cases to test**
* unknown logical ID
* concurrent update conflict
* missing change reason

**References to report sections**  
See “Versioning, soft delete, and restore.”

**Dependencies on previous commits**  
Commits 1–14.

**Follow-up commits**  
Delete, restore, evidence enforcement.

**Definition of done**
* versioned update works
* history exposes change trail

### Implement soft delete and restore

**Commit number:** 16

**Suggested commit message:**  
`feat(versioning): add tombstone delete and restore flows`

**Goal**  
Add reversible, non-destructive deletion semantics.

**User/Agent Value**  
Agents can safely retire obsolete records without erasing history.

**Scope**  
Implement `vdb delete` as tombstone creation and `vdb restore` as new-version restore.

**Out of scope**  
Evidence requirement hard enforcement; that comes next.

**Files to create or modify**  
Create:
- `src/commands/delete.command.ts`
- `src/commands/restore.command.ts`
- related schemas
- integration and CLI tests

Modify:
- versioning service

**Interfaces and contracts used**  
Versioning service, storage transaction support.

**Implementation details**  
Delete creates new current tombstone version. Restore creates new active version sourced from latest non-deleted or specified historical version. Always preserve prior rows. Ensure default search excludes deleted tombstones.

**Data flow**  
`delete/restore args -> tx -> new version rows -> formatter`

**CLI commands added or changed**
```bash
vdb delete log_... --reason "Obsolete"
vdb restore log_... --reason "Restore after mistake"
```

**Command-file support**  
Yes.

**Expected human output**
```text
Soft-deleted log_... as tombstone version 3.
```

**Expected JSON output**
```json
{
  "ok": true,
  "action": "deleted",
  "logicalId": "log_...",
  "status": "deleted",
  "version": 3
}
```

**Automated tests**
Integration:
- delete creates tombstone
- restore creates new current active version
- search excludes deleted
- history retains all versions

CLI:
- delete via CLI
- restore via CLI

**Manual command-line tests**
```bash
vdb delete log_... --reason "Test delete" --json
vdb restore log_... --reason "Test restore" --json
```

**Acceptance criteria**
* delete is non-destructive
* restore is non-destructive
* results and history make sense

**Failure cases to test**
* delete missing reason
* restore nonexistent logical record
* restore from invalid version

**References to report sections**  
See “Versioning, soft delete, and restore.”

**Dependencies on previous commits**  
Commits 1–15.

**Follow-up commits**  
Schema system and evidence policy.

**Definition of done**
* soft delete and restore work

### Implement schema-as-records and schema commands

**Commit number:** 17

**Suggested commit message:**  
`feat(schema): add schema-as-record storage, resolution, validation, and schema commands`

**Goal**  
Make schemas first-class, versioned, and discoverable.

**User/Agent Value**  
Agents can inspect the expected shape for logical types before writing.

**Scope**  
Implement built-in meta-schemas, `SchemaService`, `SchemaValidator`, schema resolution on add/update, and all schema commands.

**Out of scope**  
Relationship commands and evidence hard enforcement.

**Files to create or modify**  
Create:
- `src/core/schemas/SchemaService.ts`
- `src/core/schemas/SchemaValidator.ts`
- `src/core/schemas/BuiltInMetaSchemas.ts`
- `src/core/schemas/SchemaResolver.ts`
- schema command modules and schemas
- tests

Modify:
- `RecordService`
- `VersioningService`
- `init` seeding

**Interfaces and contracts used**  
Schema types, record service, storage provider.

**Implementation details**  
Any existing add/update should now resolve the active schema for the record’s logical type and validate if one exists. Store exact `schemaRef` on the version row. `schema validate` validates a file without storing it. `schema register` creates a new schema record version.

**Data flow**  
`schema file -> schema validator -> schema record create`
and
`record write -> schema resolve -> record validation -> write`

**CLI commands added or changed**
```bash
vdb schema list
vdb schema show decision
vdb schema register decision.schema.json
vdb schema validate decision.schema.json
vdb schema history decision
vdb schema restore decision --version 2
```

**Command-file support**  
Yes.

**Expected human output**
```text
Registered schema_decision version 3 for decision.
```

**Expected JSON output**
```json
{
  "ok": true,
  "action": "schema-register",
  "logicalId": "schema_decision",
  "version": 3
}
```

**Automated tests**
Unit:
- meta-schema validates schema records
- schema resolution precedence

Integration:
- register/show/history/restore
- add/update fails when record violates schema

CLI:
- schema register/show/validate/history

**Manual command-line tests**
```bash
vdb schema validate decision.schema.json --json
vdb schema register decision.schema.json --json
vdb schema show decision --json
```

**Acceptance criteria**
* schemas are stored as records
* record validation uses active schema when available

**Failure cases to test**
* malformed schema file
* no target logical type
* add invalid record under active schema

**References to report sections**  
See “Schemas as versioned records.”

**Dependencies on previous commits**  
Commits 1–16.

**Follow-up commits**  
Relationships and evidence requirement.

**Definition of done**
* schema system is real and enforced

### Implement relationships, evidence enforcement, and lineage protection

**Commit number:** 18

**Suggested commit message:**  
`feat(relationships): add relationship service, evidence policy, and protected lineage rules`

**Goal**  
Complete the product’s provenance model.

**User/Agent Value**  
Agents can now model dependencies and must justify changes.

**Scope**  
Implement `RelationshipService`, `RelationshipValidator`, `RelationshipPolicy`, `vdb relate`, `vdb relationships`, `vdb lineage`, and evidence requirement enforcement on update/delete/restore/schema restore.

**Out of scope**  
Explain search scoring and advanced inclusion flags.

**Files to create or modify**  
Create:
- `src/core/relationships/RelationshipService.ts`
- `src/core/relationships/RelationshipValidator.ts`
- `src/core/relationships/RelationshipPolicy.ts`
- `src/commands/relate.command.ts`
- `src/commands/relationships.command.ts`
- `src/commands/lineage.command.ts`
- related schemas
- tests

Modify:
- update/delete/restore/schema restore services

**Interfaces and contracts used**  
Relationship types, storage provider, versioning service.

**Implementation details**  
Enforce category-specific endpoint types. Reject lineage creation through normal `relate`. Create internal lineage rows from versioning services only. Update/delete/restore must now fail with `EVIDENCE_REQUIRED` unless `--no-evidence`.

**Data flow**  
`relate args -> validator -> storage relationship insert`
and
`update/delete/restore -> evidence validation -> tx -> record + relationship inserts`

**CLI commands added or changed**
```bash
vdb relate ...
vdb relationships ...
vdb lineage ...
```

**Command-file support**  
Yes.

**Expected human output**
```text
Created 1 logical relationship.
```

**Expected JSON output**
```json
{
  "ok": true,
  "action": "related",
  "count": 1
}
```

**Automated tests**
Unit:
- logical/evidentiary/lineage endpoint rules
- evidence required logic
- lineage protection

Integration:
- update with evidence creates evidentiary links
- update without evidence fails unless `--no-evidence`
- relate file batch works

CLI:
- relate/relationships/lineage commands

**Manual command-line tests**
```bash
vdb relate log_a depends-on log_b --category logical --json
vdb update log_a --content "Updated" --change-reason "Test" --no-evidence --json
```

**Acceptance criteria**
* relationship categories are enforced
* evidence rules are enforced
* lineage is protected

**Failure cases to test**
* invalid category
* lineage mutation attempt
* evidentiary relationship using logical IDs
* update without evidence or `--no-evidence`

**References to report sections**  
See “Relationship model” and “Evidence policy.”

**Dependencies on previous commits**  
Commits 1–17.

**Follow-up commits**  
Explain and advanced search flags.

**Definition of done**
* provenance model complete for v1 core

### Add advanced search flags, explain, and JSON file inputs

**Commit number:** 19

**Suggested commit message:**  
`feat(search): add explain command, inclusion flags, hybrid mode, and JSON file inputs`

**Goal**  
Make the retrieval and inspection UX complete for agents.

**User/Agent Value**  
Agents can ask why a result matched, include schema context when needed, and use structured JSON files for complex queries.

**Scope**  
Implement hybrid mode, keyword-only and vector-only modes, `--include-history`, `--include-deleted`, `--include-system`, `--only-system`, `--include-schema-summary`, `--include-schema-full`, `--include-relationships`, `--include-lineage`, `--query-file`, `--relationships-file`, `--evidence-file`, and `vdb explain`.

**Out of scope**  
Custom command modules and docs polish.

**Files to create or modify**  
Create:
- `src/core/search/ScoreExplainer.ts`
- `src/core/search/HybridRanker.ts`
- `src/commands/explain.command.ts`
- updated schemas
- tests

Modify:
- search command
- get command
- relationships handling

**Interfaces and contracts used**  
Search types, score explainer, schema/service accessors.

**Implementation details**  
Hybrid search should use RRF between vector and FTS rank in PostgreSQL. `explain` without query shows provenance and lineage; `explain --for-query` adds retrieval explanation. Use `included.schemas` in search JSON to avoid repeating schema bodies.

**Data flow**  
`search input -> vector + keyword -> fusion -> included attachments -> formatter`
and
`explain -> hit analysis + provenance summary`

**CLI commands added or changed**
```bash
vdb search "pgvector" --mode hybrid --include-schema-summary --json
vdb explain rec_... --for-query "pgvector" --json
vdb update log_... --file update.json --json
```

**Command-file support**  
Yes.

**Expected human output**
```text
Explanation for rec_...
Matched strongly on title and summary.
```

**Expected JSON output**
```json
{
  "ok": true,
  "action": "explain",
  "explanation": {
    "vectorScore": 0.87,
    "matchedFields": ["title", "summary"]
  }
}
```

**Automated tests**
Unit:
- query parser
- RRF fusion
- explanation generation

Integration:
- hybrid search returns fused hits
- include-schema-full returns deduplicated included schemas
- query-file support works

CLI:
- search with flags
- explain command
- add/update/search using JSON files

**Manual command-line tests**
```bash
vdb search "why pgvector" --mode hybrid --include-schema-summary --json
vdb explain rec_... --for-query "why pgvector" --json
```

**Acceptance criteria**
* hybrid and explain behavior work
* include flags obey defaults
* file-input mode is consistent

**Failure cases to test**
* invalid filter path/op
* unknown file path
* include full schema for missing schema
* only-system combined with type filter edge cases

**References to report sections**  
See “Search and query model” and “Required commands and recommended behavior.”

**Dependencies on previous commits**  
Commits 1–18.

**Follow-up commits**  
Custom command modules and docs.

**Definition of done**
* advanced retrieval UX complete

### Add custom command modules and finish documentation

**Commit number:** 20

**Suggested commit message:**  
`feat(extensibility): add custom command loading and agent-focused documentation`

**Goal**  
Complete the extensibility and agency story.

**User/Agent Value**  
Repositories can add domain-specific commands without forking vdb.

**Scope**  
Implement external command loading from `VDB_COMMAND_PATHS`, compatibility checks, conflict reporting, `vdb command module list`, and the first complete documentation set including `docs/AGENT.md`.

**Out of scope**  
Import/export and benchmark tooling.

**Files to create or modify**  
Create:
- `src/commands/command/module-list.command.ts`
- docs listed in the documentation plan
- tests for module loading

Modify:
- `src/cli/commandLoader.ts`
- `src/cli/commandRegistry.ts`

**Interfaces and contracts used**  
`VdbCommandModule`, loader contracts, schema discovery.

**Implementation details**  
Scan paths, resolve exports, validate `apiVersion`, reject incompatible names, include source path and status in module listing. Add documentation examples for built-in and custom command-file usage.

**Data flow**  
`env paths -> module loader -> registry -> command list/schema/modules`

**CLI commands added or changed**
```bash
vdb command module list
```

**Command-file support**  
Custom commands support command files when `supportsCommandFile` is true and a normalized command schema is present.

**Expected human output**
```text
Loaded command modules:
builtin  add
builtin  search
custom   repo-analyze  ./vdb-commands/repo-analyze.command.js
```

**Expected JSON output**
```json
{
  "ok": true,
  "action": "command-module-list",
  "modules": [
    {
      "source": "builtin",
      "command": "add",
      "loaded": true
    },
    {
      "source": "./vdb-commands/repo-analyze.command.js",
      "command": "repo-analyze",
      "loaded": true
    }
  ]
}
```

**Automated tests**
Unit:
- path parsing with platform delimiter
- command conflict detection
- module export resolution

CLI:
- module list
- custom module command executes in test fixture project

**Manual command-line tests**
```bash
export VDB_COMMAND_PATHS=./examples/custom-commands
vdb command module list --json
```

**Acceptance criteria**
* custom modules load cleanly
* conflicts are reported
* docs exist and match behavior

**Failure cases to test**
* bad path
* bad export shape
* schema missing for command-file-enabled custom command

**References to report sections**  
See “Custom command modules” and “Documentation plan.”

**Dependencies on previous commits**  
Commits 1–19.

**Follow-up commits**  
Nice-to-have import/export, benchmarking, background re-embedding commands.

**Definition of done**
* extensibility works
* documentation is implementation-ready

### Risks and tradeoffs

The biggest tradeoff in the recommendation is that **PostgreSQL + pgvector is not the strongest pure vector engine in the comparison**. Qdrant, Milvus, and Weaviate all have stronger dedicated-search stories in some dimensions. But vdb is not a pure vector engine. It is a versioned semantic database for agents. The v1 risk of choosing a dedicated vector DB is that the engineering team spends too much effort rebuilding transactional semantic-record behavior in the application layer. The v1 risk of choosing PostgreSQL is that approximate search/filter interactions need thoughtful indexing and search defaults. pgvector’s own docs surface that risk clearly, which is why the design above leans on partial indexes and aligned defaults. citeturn11view2turn15search0turn6view5turn6view6

A second tradeoff is the choice to **defer Neo4j**. That makes v1 simpler and more correct, but it pushes graph-native traversal and graph visualization later. If product evidence shows that path-heavy reasoning becomes central, a sidecar or alternate backend can still be added because the storage and search interfaces are defined early. citeturn6view1turn14view0

A third tradeoff is **strict synchronous embedding on record writes by default**. This improves the promise that “stored knowledge is searchable immediately,” but it makes write latency depend on the embedding provider. The recommended compromise is: default to synchronous success-or-fail writes, and add a later optional “pending embedding” repair path rather than making non-searchable records the default behavior.

### Open questions

The main open design questions worth leaving explicit are these:

1. whether v1 should include a dedicated `vdb embeddings retry` command or leave pending-embedding repair for the first post-v1 release;
2. whether exact schema enforcement should be optional by default when no schema exists for a type, or whether some namespaces should be able to require schemas globally;
3. whether hybrid mode should default to RRF or remain opt-in until more real query data exists;
4. whether human output should favor compact tables or slightly more verbose cards for commands like `search` and `history`;
5. whether `payload` should support arbitrary objects at v1 or be limited to JSON-serializable values only;
6. whether export/import belongs in v1 or should follow once the on-disk and JSON contracts stabilize.

### Final build specification

**Final recommended backend**  
PostgreSQL + pgvector

**Reason for backend choice**  
Best combined fit for semantic search, metadata filtering, immutable versioned records, schema-as-records, relationship auditing, local-first operation, maintainability, and the developer’s existing local PostgreSQL environment. pgvector provides exact and ANN search with HNSW/IVFFlat; PostgreSQL adds JSONB, FTS, partial indexes, and mature backup/restore. citeturn6view0turn11view0turn11view1turn11view4turn12search0turn12search1turn10search0

**Backend score summary**  
* Fitness: 4.7/5
* Feature set: 4.5/5
* Maintainability: 5.0/5
* Overall recommendation: 5.0/5

**Final TypeScript package structure**  
Use the package structure shown in “Recommended TypeScript package structure.”

**Final command list**

```text
vdb init
vdb doctor

vdb list <logicalType>
vdb add
vdb get
vdb update
vdb delete
vdb restore
vdb history
vdb search
vdb explain
vdb relate
vdb relationships
vdb lineage

vdb schema list
vdb schema show <logicalType>
vdb schema register <file>
vdb schema validate <file>
vdb schema history <logicalType>
vdb schema restore <logicalType> --version <n>

vdb namespace create <name>
vdb namespace use <name>
vdb namespace list

vdb command list
vdb command schema <commandName>
vdb command module list
```

**Command handler interface**

```ts
export interface VdbCommandModule<TInput = unknown, TResult = unknown> {
  readonly apiVersion: 1;
  readonly name: string;
  readonly command: string;
  readonly describe: string;
  readonly schemaPath: string;
  readonly supportsCommandFile: boolean;
  builder(yargs: Argv): Argv;
  parse(argv: unknown, context: VdbCommandContext): Promise<TInput> | TInput;
  run(input: TInput, context: VdbCommandContext): Promise<TResult>;
}
```

**Command schema convention**  
Normalized command arguments live in `src/command-schemas/*.schema.json`, one schema per command handler. The same schema validates CLI-normalized input and command-file `args`.

**Command-file format**

```json
[
  {
    "command": "add",
    "args": {
      "logicalType": "note",
      "title": "Local Postgres exists",
      "content": "The local machine already has Postgres installed."
    }
  },
  {
    "command": "search",
    "args": {
      "query": "postgres vector backend",
      "limit": 5
    }
  }
]
```

**Custom command module loading mechanism**  
Read `VDB_COMMAND_PATHS`, split by `path.delimiter`, load files/directories, require `apiVersion: 1`, reject conflicts by default, expose via `vdb command module list`.

**Final record JSON format**

```json
{
  "recordId": "rec_...",
  "logicalId": "log_...",
  "namespace": "default",
  "logicalType": "decision",
  "recordKind": "user",
  "version": 1,
  "isCurrent": true,
  "status": "active",
  "title": "Use TypeScript for the CLI",
  "summary": "CLI implementation language decision.",
  "content": "Use TypeScript for strong command contracts.",
  "payload": null,
  "metadata": {},
  "tags": [],
  "schemaRef": {
    "logicalId": "schema_decision",
    "recordId": "rec_schema_v3",
    "version": 3
  },
  "previousVersionId": null,
  "changeReason": null,
  "evidenceMode": "none",
  "createdAt": "2026-06-16T12:00:00.000Z",
  "createdBy": "agent:coding-agent",
  "source": {},
  "confidence": null,
  "validFrom": null,
  "validTo": null,
  "contentHash": "sha256:...",
  "embedding": {
    "state": "ready",
    "provider": "openrouter",
    "model": "openai/text-embedding-3-small",
    "dimensions": 1536,
    "embeddedAt": "2026-06-16T12:00:01.000Z",
    "embeddingTextHash": "sha256:..."
  }
}
```

**Final schema record format**

```json
{
  "logicalType": "schema",
  "recordKind": "system",
  "title": "Decision schema",
  "summary": "Schema for architectural decisions.",
  "content": "Use for durable choices with rationale and consequences.",
  "payload": {
    "targetLogicalType": "decision",
    "schemaFormat": "json-schema",
    "schemaDialect": "https://json-schema.org/draft/2020-12/schema",
    "jsonSchema": {},
    "embedding": {
      "template": "Type: {{logicalType}}\nTitle: {{title}}\nSummary: {{summary}}\nContent: {{content}}",
      "excludeFields": ["metadata.secrets", "source.credentials"],
      "maxChars": 6000
    }
  },
  "metadata": {
    "scope": "namespace"
  }
}
```

**Final relationship JSON format**

```json
{
  "relationshipId": "rel_...",
  "category": "logical",
  "relationshipType": "depends-on",
  "from": { "refType": "logical", "id": "log_a" },
  "to": { "refType": "logical", "id": "log_b" },
  "systemManaged": false,
  "reason": "Decision depends on local Postgres availability.",
  "metadata": { "strength": 0.8 },
  "createdAt": "2026-06-16T12:00:00.000Z",
  "createdBy": "agent:coding-agent"
}
```

**Final query JSON format**

```json
{
  "query": "why did we choose pgvector?",
  "namespace": "default",
  "logicalTypes": ["decision"],
  "tagsAny": [],
  "tagsAll": [],
  "filters": [
    { "path": "metadata.decisionStatus", "op": "eq", "value": "accepted" }
  ],
  "limit": 10,
  "mode": "vector",
  "includeHistory": false,
  "includeDeleted": false,
  "includeSystem": false,
  "onlySystem": false,
  "includeSchemaSummary": false,
  "includeSchemaFull": false,
  "includeRelationships": false,
  "includeLineage": false,
  "explainScores": false
}
```

**Embedding provider interface**

```ts
export interface EmbeddingProvider {
  readonly providerName: string;
  modelInfo(): Promise<EmbeddingModelInfo>;
  embed(input: EmbeddingRequest): Promise<EmbeddingResult>;
  embedBatch?(input: EmbeddingBatchRequest): Promise<EmbeddingBatchResult>;
}
```

**OpenRouter provider configuration**
* `OPENROUTER_API_KEY`
* `VDB_EMBEDDING_MODEL=openai/text-embedding-3-small`
* optional routing/fallback config
* persist provider/model/dimensions/embeddedAt/hash on every embedded record
* use OpenRouter batch embeddings when embedding multiple records together. citeturn6view10turn7view1turn4search1turn4search2

**Storage provider interface**

```ts
export interface StorageProvider {
  migrate(): Promise<void>;
  healthCheck(): Promise<HealthReport>;
  withTransaction<T>(fn: (tx: StorageProviderTx) => Promise<T>): Promise<T>;
}
```

**First twenty implementation tasks**
1. Scaffold project
2. Define contracts
3. Add error and output model
4. Wire CLI registry
5. Add command schemas
6. Add command-file runner
7. Add config, clock, IDs
8. Add fake providers
9. Add PostgreSQL provider and migrations
10. Add OpenRouter provider
11. Add record normalization and embedding text builder
12. Add init and doctor
13. Add add and get
14. Add search and list
15. Add update and history
16. Add delete and restore
17. Add schema-as-record system
18. Add relationships and evidence enforcement
19. Add explain, hybrid, inclusion flags, JSON file inputs
20. Add custom commands and docs

**First twenty automated tests**
1. CLI help smoke test
2. registry duplicate detection
3. command schema validation success
4. command schema validation failure
5. command-file object parsing
6. command-file array parsing
7. config precedence
8. deterministic ULID generation
9. fake storage rollback
10. OpenRouter request-shape test
11. record normalizer defaults
12. embedding text excludes secrets
13. Postgres migration idempotency
14. doctor healthy-path integration
15. add/get integration
16. search defaults integration
17. update creates new version
18. delete creates tombstone
19. schema register/validate integration
20. evidence-required failure on update without override

**First twenty CLI/manual tests**
1. `vdb --help`
2. `vdb command list`
3. `vdb command schema add --json`
4. `vdb init`
5. `vdb doctor --json`
6. `vdb namespace create project-alpha`
7. `vdb namespace use project-alpha`
8. `vdb add --logical-type note --title "Test" --content "Hello" --json`
9. `vdb get <logicalId> --json`
10. `vdb list note --json`
11. `vdb search "hello" --json`
12. `vdb update <logicalId> --content "Updated" --change-reason "Test" --no-evidence --json`
13. `vdb history <logicalId> --json`
14. `vdb delete <logicalId> --reason "obsolete" --no-evidence --json`
15. `vdb restore <logicalId> --reason "restore" --no-evidence --json`
16. `vdb schema validate decision.schema.json --json`
17. `vdb schema register decision.schema.json --json`
18. `vdb relate log_a depends-on log_b --category logical --json`
19. `vdb relationships log_a --json`
20. `vdb explain <recordId> --for-query "hello" --json`

**Example end-to-end workflow**

```bash
vdb init
vdb schema register decision.schema.json
vdb add \
  --logical-type decision \
  --title "Use Postgres with pgvector" \
  --summary "Chosen as the v1 backend." \
  --content "Chosen for local-first semantic search, versioning, and auditability." \
  --tag backend \
  --tag vector \
  --json

vdb search "why did we choose pgvector?" --json

vdb update <logicalId> \
  --content-file updated.md \
  --change-reason "Added comparison against Qdrant and LanceDB" \
  --evidence rec_backend_matrix \
  --json

vdb history <logicalId> --json
vdb explain <recordId> --for-query "pgvector backend" --json
```

**Documentation files to generate**
* `docs/AGENT.md`
* `docs/agent-quickstart.md`
* `docs/cli-reference.md`
* `docs/command-file-reference.md`
* `docs/record-model.md`
* `docs/schema-system.md`
* `docs/relationship-model.md`
* `docs/search-guide.md`
* `docs/custom-command-modules.md`
* `docs/backend-configuration.md`
* `docs/embedding-configuration.md`
* `docs/troubleshooting.md`
* `docs/examples/*`

This build specification is implementation-ready: start with the contracts, lock the JSON envelopes early, bring up PostgreSQL and OpenRouter behind abstractions, land the add/get/search vertical slice quickly, and then layer immutable versioning, schema enforcement, provenance, explainability, and extensibility on top.