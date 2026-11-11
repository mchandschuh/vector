# vdb CLI Implementation - Action Items

Based on `.docs/vector-deep-research-report.md`

## Next 10 Action Items

1. **Set up project structure** ✅ - Create the TypeScript package with bin/, src/, tests/ directories and configuration files (package.json, tsconfig.json, vitest.config.ts)

2. **Implement core contracts/interfaces** ✅ - Define VdbCommandModule, VdbCommandContext, StorageProvider, SearchProvider, EmbeddingProvider interfaces in `src/core/contracts/`

3. **Create PostgreSQL schema and migrations** ✅ - Write SQL migrations (001_init.sql, 002_indexes.sql, 003_builtin_meta_schemas.sql) for namespaces, logical_records, record_versions, relationships tables

4. **Implement PostgresStorageProvider** ✅ - Build the storage provider implementation with transaction support, health checks, and the storage/provider contract

5. **Implement OpenRouterEmbeddingProvider** ✅ - Build the embedding provider with batch support, model info retrieval, and proper error handling

6. **Build core CLI commands** - Implement init, add, get, update, delete, search, history, list, explain commands with JSON schema validation
   - ✅ Command framework: ContextFactory (wires storage/embeddings/search/formatter/errors/clock/ids/registry), yargs adapter with global flags (`--json`, `--dry-run`, `--namespace`, `--verbose`) and uniform error/exit handling
   - ✅ `init` migrated to a real VdbCommandModule (reset + dry-run), registered via the registry/adapter in main.ts
   - ⏳ Remaining commands: add, get, update, delete, search, history, list, explain (+ JSON schema validation)


7. **Implement versioning and soft delete/restore** - Build RecordService and VersioningService for immutable record versions, tombstones, and restore functionality

8. **Build schema system** - Implement SchemaService for schemas as versioned records with schema resolution, validation, and meta-schemas

9. **Implement relationship model** - Build RelationshipService for logical, evidentiary, and lineage relationships with category enforcement

10. **Implement search functionality** - Build SearchService with vector search, keyword search, and hybrid search (reciprocal rank fusion)

## Testing Process Standard

- Follow `.cline/skills/unit-testing/SKILL.md` for every feature change.
- For each command family or major feature, add `scripts/test/{feature}_test.js` with verbose help, behavior, expectations, invariant, and rejected-write integrity auditing.
- Feature completion requires its strict audit mode and the full test suite to pass.