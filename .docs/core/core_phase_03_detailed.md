# Phase 3: Namespace System & Default Record Types - Detailed Implementation Plan

## Overview

Phase 3 implements the namespace system and defines the default record type schemas that ship with the CLI.

> Audited against repository code on **2026-07-25**.

## Status Snapshot

- ✅ Implemented in current codebase:
  - Namespace persistence exists at the database layer (`namespaces` table + auto-create behavior in `RecordService.create()`).
  - `init` reconciles the protected core bootstrap schema catalog idempotently through `DefaultSchemaInstaller`.
  - Core bootstrap schemas cover only domain-neutral infrastructure: `schema`, `module-installation`, `relationship-type-definition`, and `relationship-assertion`. Domain record schemas are module-owned or explicitly namespace-local.
  - System-owned `metadata.timestamp` is injected before schema validation and persistence on create/update/schema writes.

## Dependencies

- Phase 1 completion (cli-table3, result envelopes)
- Phase 2 completion (SchemaService, SchemaValidator, SchemaResolver)

## Status Items (7 total)

| # | Item | Status |
|---|------|--------|
| 1 | Add NamespaceService | ✅ Implemented (`src/core/namespaces/NamespaceService.ts`) |
| 2 | Add namespace create command | ✅ Implemented |
| 3 | Add namespace use command | ✅ Implemented (outputs `VDB_NAMESPACE` export instruction) |
| 4 | Add namespace list command | ✅ Implemented |
| 5 | Create default record type schemas | ✅ Implemented (`src/core/schemas/defaultSchemas.ts`) |
| 6 | Update init to load default schemas | ✅ Implemented (`DefaultSchemaInstaller`, idempotent reconciliation) |
| 7 | Add timestamp field to all records | ✅ Implemented (`metadata.timestamp`, system-owned) |

---

## Key Design Decisions

1. **Default namespace: `default`** - The shipped fallback and global built-in schema namespace
2. **Namespace use = environment variable** - `VDB_NAMESPACE` for session-only isolation
3. **All records require `metadata.timestamp`** - System-injected at write time
4. **Notes have `metadata.note_time`** - Additional caller-provided note-specific time
5. **Default schemas in repo** - Reconciled by `init` without version churn

---

## Task 1: Add NamespaceService

### Purpose

Provides namespace CRUD operations. Namespaces are stored in the `namespaces` table.

### Implementation

Create `src/core/namespaces/NamespaceService.ts`:

```typescript
import { StorageProvider } from '../contracts/StorageProvider.js';
import { IdGenerator } from '../contracts/IdGenerator.js';
import { Clock } from '../contracts/Clock.js';

export interface Namespace {
  name: string;
  description?: string;
  createdAt: string;
}

export class NamespaceService {
  constructor(
    private storage: StorageProvider,
    private ids: IdGenerator,
    private clock: Clock
  ) {}

  /**
   * Create a new namespace.
   */
  async create(name: string, description?: string): Promise<Namespace> {
    const now = this.clock.now();
    await this.storage.execute(
      `INSERT INTO namespaces (namespace_id, name, description, created_at) 
       VALUES ($1, $2, $3, $4) 
       ON CONFLICT (name) DO NOTHING`,
      [this.ids.generateNamespaceId(), name, description || name, now]
    );
    return { name, description, createdAt: now };
  }

  /**
   * Get namespace by name.
   */
  async get(name: string): Promise<Namespace | null> {
    const results = await this.storage.query<{
      name: string;
      description: string | null;
      created_at: string;
    }>(
      `SELECT name, description, created_at FROM namespaces WHERE name = $1`,
      [name]
    );
    if (results.length === 0) return null;
    const r = results[0];
    return { name: r.name, description: r.description || undefined, createdAt: r.created_at };
  }

  /**
   * List all namespaces.
   */
  async list(): Promise<Namespace[]> {
    const results = await this.storage.query<{
      name: string;
      description: string | null;
      created_at: string;
    }>(
      `SELECT name, description, created_at FROM namespaces ORDER BY name`
    );
    return results.map(r => ({
      name: r.name,
      description: r.description || undefined,
      createdAt: r.created_at,
    }));
  }

  /**
   * Check if namespace exists.
   */
  async exists(name: string): Promise<boolean> {
    const result = await this.storage.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM namespaces WHERE name = $1`,
      [name]
    );
    return parseInt(result[0]?.count || '0', 10) > 0;
  }
}
```

### Files Created
- `src/core/namespaces/NamespaceService.ts`
- `src/core/namespaces/index.ts`

### Tests
- Test create namespace
- Test get namespace
- Test list namespaces
- Test exists check

---

## Task 2-4: Add Namespace Commands

### Command Files to Create

| Command | File | Description |
|---------|------|-------------|
| namespace create | `src/commands/namespace/create.command.ts` | Create new namespace |
| namespace use | `src/commands/namespace/use.command.ts` | Set VDB_NAMESPACE env var |
| namespace list | `src/commands/namespace/list.command.ts` | List all namespaces |

### namespace create

```typescript
// src/commands/namespace/create.command.ts
export const namespaceCreateCommand = {
  name: 'namespace create',
  describe: 'Create a new namespace',
  builder: (yargs) => yargs
    .positional('name', { describe: 'Namespace name', type: 'string', demandOption: true })
    .option('description', { describe: 'Namespace description', type: 'string' }),
  async handler(args, context) {
    const namespace = await context.namespaceService.create(args.name, args.description);
    return context.formatter.format({
      action: 'namespace-create',
      namespace: namespace.name,
    });
  },
};
```

### namespace use

```typescript
// src/commands/namespace/use.command.ts
export const namespaceUseCommand = {
  name: 'namespace use',
  describe: 'Set the current namespace (sets VDB_NAMESPACE env var)',
  builder: (yargs) => yargs
    .positional('name', { describe: 'Namespace name', type: 'string', demandOption: true }),
  async handler(args, context) {
    const namespace = args.name;
    // Verify namespace exists
    const exists = await context.namespaceService.exists(namespace);
    if (!exists) {
      throw new Error(`Namespace '${namespace}' does not exist. Create it first with 'vdb namespace create ${namespace}'`);
    }
    // Output instructions to set env var
    return context.formatter.format({
      action: 'namespace-use',
      namespace,
      instructions: `Run: export VDB_NAMESPACE=${namespace}`,
    });
  },
};
```

### namespace list

```typescript
// src/commands/namespace/list.command.ts
export const namespaceListCommand = {
  name: 'namespace list',
  describe: 'List all namespaces',
  builder: (yargs) => yargs,
  async handler(args, context) {
    const namespaces = await context.namespaceService.list();
    return context.formatter.format({
      action: 'namespace-list',
      namespaces,
    });
  },
};
```

### Files Created
- `src/commands/namespace/create.command.ts`
- `src/commands/namespace/use.command.ts`
- `src/commands/namespace/list.command.ts`
- `src/commands/namespace/index.ts`

---

## Task 5: Create Protected Core Bootstrap Schemas

### Implemented protected core contracts

Definitions live in `src/core/schemas/defaultSchemas.ts` and validate the shape
stored and returned by `RecordService`.

| Record type | Required fields |
|-------------|-----------------|
| `schema` | `title`, `content`, `payload.targetLogicalType`, `payload.jsonSchema`, `metadata.timestamp` |
| `module-installation` | trusted source, version, integrity, and lifecycle metadata |
| `relationship-type-definition` | category, storage mode, and relationship policy contract |
| `relationship-assertion` | canonical qualified relationship assertion contract |

`SchemaValidator` registers and enforces the `date-time` format used by these
contracts. `metadata.timestamp` is overwritten with `Clock.now()` on record and
schema writes, so callers cannot provide an authoritative system timestamp.

### Installation and upgrades

`DefaultSchemaInstaller` runs after migrations in `init`. It installs missing protected
core catalog schemas, upgrades managed definitions when their contract differs, and
leaves equivalent definitions unchanged. The JSON result includes `schemas.installed`,
`schemas.upgraded`, and `schemas.unchanged`. It does not install generic domain
schemas such as `note` or `log_entry`; those belong to trusted modules or an explicit
namespace-local registration.

Migration `003_builtin_meta_schemas.sql` still provides backward-compatible
bootstrap records; its pointer updates are now limited to version-one records
so replayed migrations cannot reset an upgraded schema's current pointer.

---

## Implementation Order

1. **Task 1**: NamespaceService (20 min)
2. **Task 2-4**: Namespace commands (30 min)
3. **Task 5**: Create default schema files (30 min)
4. **Task 6**: Update init to load schemas (15 min)
5. **Task 7**: Add timestamp to records (15 min)

**Total estimated time: ~1.5 hours**

---

## Testing Strategy

1. Unit tests for NamespaceService
2. Test namespace commands
3. Verify default schemas load on init
4. Test system timestamp auto-population and caller-value replacement
5. Test note_time requirement for notes

### Namespace feature audit

Run `npm run test:namespace` (or `node scripts/test/namespace_test.js --strict`). The audit verifies help for all namespace commands, creation/listing, `namespace use`, and rejected-use state integrity.

### Default schema feature audit

Run `npm run test:default-schemas` (or `node scripts/test/default_schemas_test.js --strict`). The audit verifies help surfaces, idempotent initialization, complete schema catalog reconciliation, `metadata.timestamp` ownership, default-schema fallback, and rejected note/log-entry write integrity.

---

## Dependencies Between Tasks

```
Task 1 (NamespaceService)
    ↓
Task 2-4 (Namespace commands)
    ↓
Task 5 (Default schemas - can be parallel)
Task 6 (Init uses schemas)
    ↓
Task 7 (Timestamp in records)
```

---

## Notes

- Default namespace is `default`; it supplies global fallback schemas to other namespaces
- `namespace use` outputs instructions to set `VDB_NAMESPACE` env var
- All default contracts require the system-managed `metadata.timestamp` field
- Notes additionally require caller-supplied `metadata.note_time`
- Default schemas are TypeScript definitions reconciled idempotently by `init`