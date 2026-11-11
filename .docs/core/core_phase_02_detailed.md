# Phase 2: Schema System - Detailed Implementation Plan

## Overview

Phase 2 implements the schema system where schemas are stored as records with `logicalType="schema"` and get full record versioning, lineage, history, and restore capabilities.

> Audited against repository code on **2026-07-25**.

## Status Snapshot

- ✅ Implemented in current codebase:
  - `ajv`, `SchemaService`, `SchemaValidator`, and `SchemaResolver`.
  - Record-level schema validation on create/update.
  - All schema commands (`schema list/show/register/validate/history/restore`).
  - Nested CLI routing for schema subcommands, with a regression test preventing sibling-command handler collisions.
  - Schema restore uses `--schema-version` so global `--version` retains its application-version meaning.
  - Built-in schema records are seeded via migration SQL (`src/core/storage/postgres/sql/003_builtin_meta_schemas.sql`).
  - `scripts/test/schema_test.js`, a strict, verbose audit of help documentation, schema lifecycle behavior, validation, rejection atomicity, and restore semantics.

## Schema Evolution Policy

The current policy is **write-time schema binding with current-schema enforcement**:

1. A historical record version remains auditable against the schema recorded when that version was written.
2. Every newly created record version (create or update) must satisfy the schema current at write time.
3. A schema update may make an existing current record legacy/nonconforming; it remains readable, but its next update must include changes that satisfy the current schema.
4. Each schema-governed record version persists `schema_logical_id`, `schema_record_id`, and `schema_version` as validation provenance.
5. Schema restore creates a new immutable schema version, copies the source schema body, and records `restoredFromVersion` plus `restoredFromRecordId` in system-managed restore metadata.

This policy intentionally permits a stricter schema registration without an automatic data migration. Future work may add compatibility reporting or an explicit breaking-change acknowledgement flag.

## Dependencies

- `ajv` - JSON Schema validation
- Phase 1 completion (cli-table3, result envelopes)

## Status Items (12 total)

| # | Item | Status |
|---|------|--------|
| 1 | Add `ajv` package | ✅ Complete |
| 2 | Add SchemaService | ✅ Complete |
| 3 | Add SchemaValidator | ✅ Complete |
| 4 | Add SchemaResolver | ✅ Complete |
| 5 | Update RecordService to validate on add/update | ✅ Complete |
| 6 | Add schema list command | ✅ Complete |
| 7 | Add schema show command | ✅ Complete |
| 8 | Add schema register command | ✅ Complete |
| 9 | Add schema validate command | ✅ Complete |
| 10 | Add schema history command | ✅ Complete |
| 11 | Add schema restore command | ✅ Complete (`--schema-version`) |
| 12 | Seed built-in meta-schemas | ✅ Complete (via migration `003_builtin_meta_schemas.sql`) |

---

## Key Design Decisions

1. **Schemas are records** - Full versioning, lineage, history, restore
2. **SchemaService wraps RecordService** - SchemaService uses RecordService internally
3. **RecordService depends on SchemaService** - Validates on add/update
4. **In-memory schema cache** - Invalidated on schema update
5. **Validate on every add/update** - Plus re-validate existing records when schema changes

---

## Task 1: Add ajv Package

### Steps

1. **Add dependency to package.json:**
   ```bash
   npm install ajv
   ```

2. **Verify installation:**
   - Check `package.json` dependencies include `"ajv": "^8.x.x"`
   - Check `package-lock.json` is updated

### Files Modified
- `package.json`
- `package-lock.json`

---

## Task 2: Add SchemaService

### Purpose

Provides schema-specific operations by wrapping RecordService. Schemas are records with `logicalType="schema"`.

### Implementation

Create `src/core/schemas/SchemaService.ts`:

```typescript
import { RecordService, CreateRecordInput, RecordOutput } from '../storage/RecordService.js';

export interface SchemaRecord extends RecordOutput {
  logicalType: 'schema';
  payload: {
    targetLogicalType: string;
    schemaFormat: 'json-schema';
    schemaDialect: string;
    jsonSchema: object;
    embedding?: {
      template: string;
      excludeFields: string[];
      maxChars: number;
    };
  };
}

export class SchemaService {
  constructor(private recordService: RecordService) {}

  /**
   * Create a new schema (as a record).
   */
  async create(input: CreateRecordInput & { payload: SchemaRecord['payload'] }): Promise<CreateRecordResult> {
    return this.recordService.create({
      ...input,
      logicalType: 'schema',
      recordKind: 'system',
    });
  }

  /**
   * Get current schema by target logical type.
   */
  async getByTargetType(targetLogicalType: string, namespace?: string): Promise<SchemaRecord | null> {
    // Query records with logicalType='schema' and payload.targetLogicalType = targetLogicalType
    // Return current version
  }

  /**
   * List all schemas.
   */
  async list(namespace?: string): Promise<SchemaRecord[]> {
    // List records with logicalType='schema'
  }

  /**
   * Get schema history.
   */
  async getHistory(schemaLogicalId: string): Promise<RecordVersion[]> {
    return this.recordService.getHistory(schemaLogicalId);
  }

  /**
   * Restore schema to a specific version.
   */
  async restore(schemaLogicalId: string, version: number): Promise<CreateRecordResult> {
    return this.recordService.restore(schemaLogicalId, version);
  }
}
```

### Files Created
- `src/core/schemas/SchemaService.ts`
- `src/core/schemas/index.ts`

### Tests
- Test create schema
- Test get by target type
- Test list schemas

---

## Task 3: Add SchemaValidator

### Purpose

Validates records against JSON schemas using ajv.

### Implementation

Create `src/core/schemas/SchemaValidator.ts`:

```typescript
import Ajv, { ValidateFunction, ErrorObject } from 'ajv';

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
}

export interface ValidationError {
  path: string;
  message: string;
  keyword: string;
}

export class SchemaValidator {
  private ajv: Ajv;
  private cache: Map<string, ValidateFunction> = new Map();

  constructor() {
    this.ajv = new Ajv({
      allErrors: true,
      verbose: true,
    });
  }

  /**
   * Validate data against a JSON schema.
   */
  validate(schema: object, data: unknown): ValidationResult {
    const validate = this.ajv.compile(schema);
    const valid = validate(data);
    
    if (valid) {
      return { valid: true, errors: [] };
    }

    const errors: ValidationError[] = (validate.errors || []).map(err => ({
      path: err.instancePath || '/',
      message: err.message || 'Validation error',
      keyword: err.keyword,
    }));

    return { valid: false, errors };
  }

  /**
   * Clear cache (call when schema is updated).
   */
  clearCache(): void {
    this.cache.clear();
  }
}
```

### Files Created
- `src/core/schemas/SchemaValidator.ts`

### Tests
- Test valid data passes
- Test invalid data fails with correct errors
- Test cache clearing

---

## Task 4: Add SchemaResolver

### Purpose

Resolves schemas by logicalType with caching and proper precedence.

### Implementation

Create `src/core/schemas/SchemaResolver.ts`:

```typescript
import { SchemaService, SchemaRecord } from './SchemaService.js';
import { SchemaValidator } from './SchemaValidator.js';

export class SchemaResolver {
  private cache: Map<string, SchemaRecord> = new Map();

  constructor(
    private schemaService: SchemaService,
    private schemaValidator: SchemaValidator
  ) {}

  /**
   * Resolve schema by target logical type.
   * 
   * Precedence:
   * 1. Explicit --schema-logical-id
   * 2. Current namespace schema with matching targetLogicalType
   * 3. Global system namespace schema
   * 4. No schema found (return null)
   */
  async resolve(targetLogicalType: string, namespace?: string): Promise<SchemaRecord | null> {
    const cacheKey = `${namespace || 'global'}:${targetLogicalType}`;
    
    // Check cache first
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)!;
    }

    // Try explicit namespace
    if (namespace) {
      const schema = await this.schemaService.getByTargetType(targetLogicalType, namespace);
      if (schema) {
        this.cache.set(cacheKey, schema);
        return schema;
      }
    }

    // Try global/system namespace
    const globalSchema = await this.schemaService.getByTargetType(targetLogicalType, 'system');
    if (globalSchema) {
      this.cache.set(cacheKey, globalSchema);
      return globalSchema;
    }

    return null;
  }

  /**
   * Invalidate cache for a specific target type or all.
   */
  invalidate(targetLogicalType?: string, namespace?: string): void {
    if (targetLogicalType && namespace) {
      this.cache.delete(`${namespace}:${targetLogicalType}`);
    } else if (targetLogicalType) {
      // Clear all entries with this target type
      for (const key of this.cache.keys()) {
        if (key.endsWith(`:${targetLogicalType}`)) {
          this.cache.delete(key);
        }
      }
    } else {
      this.cache.clear();
    }
  }

  /**
   * Invalidate all caches (call when schema is updated).
   */
  invalidateAll(): void {
    this.cache.clear();
    this.schemaValidator.clearCache();
  }
}
```

### Files Created
- `src/core/schemas/SchemaResolver.ts`

### Tests
- Test resolution precedence
- Test caching
- Test cache invalidation

---

## Task 5: Update RecordService to Validate on Add/Update

### Purpose

RecordService should validate records against schemas when adding/updating.

### Implementation

Modify `src/core/storage/RecordService.ts`:

```typescript
export class RecordService {
  constructor(
    private readonly storage: StorageProvider,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly embeddings?: EmbeddingProvider,
    private readonly relationships?: RelationshipService,
    private readonly schemaResolver?: SchemaResolver  // NEW
  ) {}

  async create(input: CreateRecordInput): Promise<CreateRecordResult> {
    // Existing validation...
    
    // NEW: Schema validation
    if (this.schemaResolver && input.logicalType) {
      const schema = await this.schemaResolver.resolve(input.logicalType, input.namespace);
      if (schema) {
        const recordData = {
          title: input.title,
          summary: input.summary,
          content: input.content,
          payload: input.payload,
          metadata: input.metadata,
        };
        const validation = this.schemaValidator.validate(schema.payload.jsonSchema, recordData);
        if (!validation.valid) {
          throw new ValidationError(`Schema validation failed: ${validation.errors.map(e => e.message).join(', ')}`);
        }
      }
    }
    
    // ... rest of create
  }
}
```

### Files Modified
- `src/core/storage/RecordService.ts`

### Tests
- Test validation passes with valid data
- Test validation fails with invalid data
- Test error message includes validation details

---

## Task 6-11: Add Schema Commands

### Command Files to Create

| Command | File | Description |
|---------|------|-------------|
| schema list | `src/commands/schema/list.command.ts` | List all schemas |
| schema show | `src/commands/schema/show.command.ts` | Show schema details |
| schema register | `src/commands/schema/register.command.ts` | Register new schema |
| schema validate | `src/commands/schema/validate.command.ts` | Validate data against schema |
| schema history | `src/commands/schema/history.command.ts` | Show schema version history |
| schema restore | `src/commands/schema/restore.command.ts` | Restore schema to version |

### Example: schema list command

```typescript
// src/commands/schema/list.command.ts
export const schemaListCommand = {
  name: 'schema list',
  describe: 'List all schemas',
  builder: (yargs) => yargs,
  async handler(args, context) {
    const schemas = await context.schemaService.list(args.namespace);
    return context.formatter.format(schemas);
  },
};
```

### Files Created
- `src/commands/schema/list.command.ts`
- `src/commands/schema/show.command.ts`
- `src/commands/schema/register.command.ts`
- `src/commands/schema/validate.command.ts`
- `src/commands/schema/history.command.ts`
- `src/commands/schema/restore.command.ts`
- `src/commands/schema/index.ts`

---

## Task 12: Seed Built-in Meta-Schemas

### Purpose

Seed default meta-schemas on `vdb init`.

### Meta-Schemas to Create

1. **schema** - For schema records themselves
2. **namespace** - For namespace records
3. **system-config** - For system configuration

### Implementation

Add to `src/commands/init.command.ts`:

```typescript
async function seedMetaSchemas(schemaService: SchemaService) {
  const metaSchemas = [
    {
      targetLogicalType: 'schema',
      schemaFormat: 'json-schema',
      schemaDialect: 'https://json-schema.org/draft/2020-12/schema',
      jsonSchema: {
        type: 'object',
        required: ['targetLogicalType', 'schemaFormat', 'jsonSchema'],
        properties: {
          targetLogicalType: { type: 'string' },
          schemaFormat: { type: 'string' },
          schemaDialect: { type: 'string' },
          jsonSchema: { type: 'object' },
        },
      },
    },
    // ... other meta-schemas
  ];

  for (const schema of metaSchemas) {
    try {
      await schemaService.create({
        namespace: 'system',
        title: `${schema.targetLogicalType} schema`,
        content: `Schema for ${schema.targetLogicalType} records`,
        payload: schema,
      });
    } catch (e) {
      // Schema already exists, skip
    }
  }
}
```

### Files Modified
- `src/commands/init.command.ts`

---

## Implementation Order

1. **Task 1**: Add ajv package (5 min)
2. **Task 2**: SchemaService (30 min)
3. **Task 3**: SchemaValidator (20 min)
4. **Task 4**: SchemaResolver (20 min)
5. **Task 5**: Update RecordService (15 min)
6. **Task 6-11**: Schema commands (60 min)
7. **Task 12**: Seed meta-schemas (15 min)

**Total estimated time: ~3 hours**

---

## Testing Strategy

Follow `.cline/skills/unit-testing/SKILL.md`.

1. Unit tests for each schema service and command, including successful and rejected paths.
2. CLI-routing regression test proving every `schema <subcommand>` dispatches to its own handler.
3. Test schema validation on add/update and prove rejected writes do not persist or mutate the current version.
4. Test cache invalidation and re-validation after schema change.
5. Run `npm run test:schema -- --strict`. The audit script must cover each schema command's help output, exact JSON result assertions, version history, restore semantics, and declared invariants.

---

## Dependencies Between Tasks

```
Task 1 (ajv)
    ↓
Task 3 (SchemaValidator uses ajv)
    ↓
Task 2 (SchemaService)
    ↓
Task 4 (SchemaResolver uses SchemaService + SchemaValidator)
    ↓
Task 5 (RecordService uses SchemaResolver)
    ↓
Task 6-11 (Commands use SchemaService)
    ↓
Task 12 (Init seeds schemas)
```

---

## Notes

- SchemaService reuses RecordService - schemas ARE records
- RecordService gets optional SchemaResolver dependency
- When schema is updated, SchemaResolver.invalidateAll() is called
- Re-validation of existing records is a background process (defer to later)