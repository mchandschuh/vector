# Phase 5: Lineage Command - Detailed Implementation Plan

## Overview

Phase 5 implements the `vdb lineage` command, which reconstructs and displays the
**lineage graph** of a record: its version chain plus any branching/merging lineage
edges. Unlike `history` (a flat list of a single record's versions), `lineage` models a
**directed acyclic graph (DAG)** of nodes (record versions) and typed edges
(`previous-version`, `restored-from`, `split-from`, `merged-from`) so the result contract
is stable even when branching/merging lineage is produced.

> Audited against repository code on **2026-07-25**.

## Status Snapshot

- ✅ Implemented in current codebase:
  - `RecordService.getHistory()` and lineage-category relationships are already present.
  - `RecordService.update()` writes lineage relationships (currently using legacy type/value conventions discussed below).
- ✅ Implemented and verified:
  - `RecordService.getLineage()` and stable lineage DAG output types.
  - Dedicated `lineage` command with `--depth` (default 20) and `--active-only`.
  - Canonical update writer edges (`previous-version`, new record-version ID → prior record-version ID).
  - Backward-compatible reads of historical `previous_version`/logical-ID relationship endpoints.
  - Focused unit coverage plus `npm run test:lineage` strict operator audit with isolated fixture teardown.

See `.docs/decisions.md` D3 for the governing decisions.

## Dependencies

- Phase 1 completion (result envelopes in `src/core/output/envelopes.ts`)
- Existing `RecordService` (version data in `record_versions`)
- Existing `RelationshipService` / `relationships` table (lineage category rows)

## Open Items (2)

| # | Item | Status |
|---|------|--------|
| 1 | Add `RecordService.getLineage()` + lineage types | ✅ Complete |
| 2 | Add `lineage` command | ✅ Complete |

---

## Key Design Decisions

1. **DAG result shape** — output is `{ logicalId, nodes[], edges[] }`, not a flat list.
2. **Stable edge-type enum (v1)** — `previous-version`, `restored-from`, `split-from`,
   `merged-from`. Fixed now even if some types are not yet emitted by services.
3. **Data source** — edges come from the `relationships` table (lineage category); node
   metadata (version, status, isCurrent) comes from `record_versions`. Lineage
   relationship rows exist to support graph traversal.
4. **Bounded cross-record traversal** — follow lineage edges across records; `--depth <n>`
   with a **default of 20**, plus cycle protection.
5. **Filters/ordering** — all statuses by default; `--active-only` filters to the active
   chain; nodes ordered ascending by version, then discovery order.
6. **`previousVersionId`** mapped onto nodes for convenience; **edges are authoritative**.
7. **Errors** — unknown record → failure envelope with `NOT_FOUND`.
8. **Result envelope** — `{ success, action: "lineage", result: {...} }` (see D1).
9. **Command-file handling** is generic at the runner level (see D2); the command does
   not implement it.

### Data model reference (existing schema)

- `record_versions`: `record_id` (PK), `logical_id`, `version`, `is_current`, `status`
  (`active|deleted|superseded|draft`), `previous_version_id`.
- `relationships`: `relationship_id`, `category` (`logical|evidentiary|lineage`),
  `relationship_type`, `from_ref_type`, `from_ref_id`, `to_ref_type`, `to_ref_id`,
  `system_managed`, `reason`, `metadata`.

### Known normalization note (to reconcile during implementation)

`RecordService.update()` currently creates the version lineage row as:
- `relationshipType: 'previous_version'` (underscore) — the stable enum uses the hyphen
  form `previous-version`.
- `fromRefId = logicalId` and `toRefId = current_record_id` (mixes a logical ID with a
  record ID).

**Resolution for Phase 5:** treat lineage **edges as endpoint-agnostic string IDs**, and
have `getLineage()` normalize `relationship_type` to the hyphenated enum
(map `previous_version` → `previous-version`). Do **not** silently drop unknown types;
surface them as-is but flag via a unit test so the write path can be corrected in a
follow-up. (A future migration/write-path fix should standardize on record-ID endpoints
and hyphenated types; tracked as a note, not part of this phase's required scope.)

---

## Task 1: Add `RecordService.getLineage()` + lineage types

### Purpose

Build the lineage DAG for a logical record: gather its versions as nodes, then traverse
lineage relationship edges (bounded by depth, cycle-safe) collecting connected nodes and
typed edges.

### Types

Add to `src/core/storage/RecordService.ts` (or a small `lineageTypes.ts` co-located in
`src/core/storage/`):

```typescript
/**
 * Stable set of lineage edge types (v1).
 */
export const LINEAGE_EDGE_TYPES = [
  'previous-version',
  'restored-from',
  'split-from',
  'merged-from',
] as const;
export type LineageEdgeType = (typeof LINEAGE_EDGE_TYPES)[number];

/**
 * A node in the lineage graph (a record version).
 */
export interface LineageNode {
  recordId: string;
  logicalId: string;
  version?: number;              // present when the node resolves to a known version row
  status?: 'active' | 'deleted' | 'superseded' | 'draft';
  isCurrent?: boolean;
  previousVersionId?: string;    // convenience; edges are authoritative
}

/**
 * A directed lineage edge (child -> parent, e.g. "from is derived from to").
 */
export interface LineageEdge {
  type: LineageEdgeType | string; // string fallback preserves unknown/legacy types
  from: string;                   // record/logical ref id
  to: string;                     // record/logical ref id
}

/**
 * Options for lineage traversal.
 */
export interface LineageOptions {
  depth?: number;      // default 20
  activeOnly?: boolean; // default false
}

/**
 * The lineage graph for a logical record.
 */
export interface LineageResult {
  logicalId: string;
  nodes: LineageNode[];
  edges: LineageEdge[];
}

export const DEFAULT_LINEAGE_DEPTH = 20;
```

### Implementation sketch

```typescript
async getLineage(
  logicalId: string,
  opts: LineageOptions = {}
): Promise<LineageResult> {
  if (!logicalId || logicalId.trim() === '') {
    throw new ValidationError('logical_id is required');
  }

  const depth = opts.depth ?? DEFAULT_LINEAGE_DEPTH;
  const activeOnly = opts.activeOnly ?? false;

  // 1. Confirm the record exists (throws RecordNotFoundError otherwise).
  const versions = await this.getHistory(logicalId); // ascending/desc handled below

  // 2. Seed nodes from this record's versions (respecting activeOnly).
  //    Build a nodesById map keyed by record_id.
  //    Each node: { recordId, logicalId, version, status, isCurrent, previousVersionId }.

  // 3. BFS over lineage relationship edges up to `depth` hops, cycle-safe:
  //    - frontier starts with this record's record_ids (and the logical_id, given the
  //      legacy from_ref_id == logical_id case).
  //    - at each hop query:
  //        SELECT relationship_type, from_ref_id, to_ref_id
  //        FROM relationships
  //        WHERE category = 'lineage'
  //          AND (from_ref_id = ANY($1) OR to_ref_id = ANY($1))
  //    - normalize relationship_type (previous_version -> previous-version).
  //    - dedupe edges by (type, from, to); dedupe nodes by recordId.
  //    - for newly discovered ref ids, resolve node metadata from record_versions
  //      (version/status/isCurrent) when available; otherwise emit a minimal node.
  //    - track a `visited` set to prevent revisiting; stop when depth reached or the
  //      frontier is empty.

  // 4. If activeOnly, drop nodes whose status !== 'active' and any edges that reference
  //    dropped nodes.

  // 5. Sort nodes ascending by (version ?? Infinity), then discovery order.

  return { logicalId, nodes, edges };
}
```

Notes:
- Reuse the existing `record_versions` query patterns; add a helper to resolve a batch of
  `record_id`s to `LineageNode` metadata in one query
  (`WHERE record_id = ANY($1)`).
- `previousVersionId` comes from `record_versions.previous_version_id` (currently not
  surfaced by `getHistory`; either extend the `RecordVersion` mapping to include it, or
  read it in the batch resolver). Extending `RecordVersion` with `previousVersionId` is
  acceptable and preferred for reuse.
- Cycle protection: a `visited` set of ref ids plus the depth bound guarantees
  termination even if the data contains a cycle.

### Files Modified / Created
- `src/core/storage/RecordService.ts` (add `getLineage`, extend `RecordVersion` mapping
  with `previousVersionId`, add lineage types — or a co-located `lineageTypes.ts`)

### Tests (`tests/unit/storage/RecordService.test.ts`)
- Linear chain: v1 ← v2 ← v3 via `previous-version` produces 3 nodes + 2 edges, ascending.
- Split: one parent with two `split-from` children yields both child nodes + edges.
- Merge: one child with two `merged-from` parents yields both parent nodes + edges.
- Legacy type normalization: `previous_version` mapped to `previous-version`.
- Depth bound: traversal stops at `--depth` (e.g. depth=1 returns only immediate neighbors).
- Cycle safety: a cyclic edge set terminates and does not duplicate nodes/edges.
- `activeOnly`: superseded/deleted nodes (and their dangling edges) removed.
- Not found: unknown `logicalId` throws `RecordNotFoundError`.
- Validation: empty `logicalId` throws `ValidationError`.

---

## Task 2: Add `lineage` command

### Command Interface

```bash
vdb lineage <logical-id>
vdb lineage <logical-id> --json
vdb lineage <logical-id> --depth 5
vdb lineage <logical-id> --active-only
```

### Output Format

**Human:**
```
Lineage for log_decision_backend
v1 rec_v1
v2 rec_v2 <- previous-version rec_v1
v3 rec_v3 <- previous-version rec_v2
     <- merged-from rec_other_v3
```
(Branch/merge points annotate the additional incoming edges; a purely linear chain
renders like the report's original example.)

**JSON (success envelope):**
```json
{
  "success": true,
  "action": "lineage",
  "result": {
    "logicalId": "log_decision_backend",
    "nodes": [
      { "recordId": "rec_v1", "logicalId": "log_decision_backend", "version": 1, "status": "superseded", "isCurrent": false },
      { "recordId": "rec_v2", "logicalId": "log_decision_backend", "version": 2, "status": "active", "isCurrent": true, "previousVersionId": "rec_v1" }
    ],
    "edges": [
      { "type": "previous-version", "from": "rec_v2", "to": "rec_v1" }
    ]
  }
}
```

### Implementation

Create `src/commands/lineage.command.ts` following the `VdbCommandModule` pattern used by
`history.command.ts`:

```typescript
import type { Argv } from 'yargs';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { VdbCommandContext } from '../core/contracts/VdbCommandContext.js';
import { DEFAULT_LINEAGE_DEPTH } from '../core/storage/RecordService.js';

export interface LineageInput {
  logicalId: string;
  depth: number;
  activeOnly: boolean;
}

export interface LineageResultOutput {
  logicalId: string;
  nodes: /* LineageNode[] */ unknown[];
  edges: /* LineageEdge[] */ unknown[];
}

export const lineageCommand: VdbCommandModule<LineageInput, LineageResultOutput> = {
  apiVersion: 1,
  name: 'lineage',
  command: 'lineage <logical-id>',
  describe: 'Show the lineage graph (version chain + branch/merge edges) for a record',
  examples: [
    'vector lineage log_abc123',
    'vector lineage log_abc123 --depth 5 --json',
    'vector lineage log_abc123 --active-only',
  ],

  builder(yargs: Argv): Argv {
    return yargs
      .positional('logical-id', {
        type: 'string',
        description: 'Logical ID of the record',
        demandOption: 'Logical ID is required',
      })
      .option('depth', {
        type: 'number',
        description: 'Maximum lineage traversal depth',
        default: DEFAULT_LINEAGE_DEPTH,
      })
      .option('active-only', {
        type: 'boolean',
        description: 'Only include active-status versions',
        default: false,
      })
      .check((argv) => {
        if (!argv.logicalId || (typeof argv.logicalId === 'string' && argv.logicalId.trim() === '')) {
          throw new Error('Logical ID is required');
        }
        if (typeof argv.depth === 'number' && argv.depth < 1) {
          throw new Error('depth must be >= 1');
        }
        return true;
      });
  },

  parse(argv: unknown): LineageInput {
    const args = argv as { 'logical-id'?: string; depth?: number; 'active-only'?: boolean };
    return {
      logicalId: args['logical-id'] || '',
      depth: args.depth ?? DEFAULT_LINEAGE_DEPTH,
      activeOnly: args['active-only'] ?? false,
    };
  },

  async run(input: LineageInput, context: VdbCommandContext): Promise<LineageResultOutput> {
    const { records: recordService } = context;
    const result = await recordService.getLineage(input.logicalId, {
      depth: input.depth,
      activeOnly: input.activeOnly,
    });
    return {
      logicalId: result.logicalId,
      nodes: result.nodes,
      edges: result.edges,
    };
  },
};
```

Register in `src/core/cli/commandRegistry.ts` alongside the other command modules.

### Files Created / Modified
- `src/commands/lineage.command.ts` (new)
- `src/core/cli/commandRegistry.ts` (register `lineageCommand`)

### Tests (`tests/unit/commands/lineage.command.test.ts`)
- `parse` maps `logical-id`, `depth` (default 20), and `active-only`.
- `builder` rejects empty logical id and `depth < 1`.
- `run` delegates to `recordService.getLineage` with the parsed options and returns
  `{ logicalId, nodes, edges }`.
- Not-found propagation surfaces `RecordNotFoundError` (mapped to `NOT_FOUND` envelope by
  the runner).
- Registration test asserts `lineage` is present in the command registry.

---

## Implementation Order

1. **Task 1**: `getLineage()` + types + unit tests (service-first).
2. **Task 2**: `lineage` command + registration + command tests.

**Implementation status: Complete; verify with `npm run test:lineage`.**

---

## Testing Strategy

1. Unit-test `getLineage()` against a mocked `StorageProvider` returning crafted
   `record_versions` and `relationships` rows (linear, split, merge, cycle, depth, legacy
   type, active-only, not-found).
2. Unit-test the command's `parse`/`builder`/`run` and registry registration.
3. Manual/integration check with a record that has an update chain (produces
   `previous-version` lineage rows) once wired.

---

## Dependencies Between Tasks

```
Task 1 (RecordService.getLineage + types)
    ↓
Task 2 (lineage command + registration)
```

---

## Notes

- Edges are authoritative for relationships; nodes carry `previousVersionId` only as a
  convenience mirror of `record_versions.previous_version_id`.
- The edge-type enum is fixed for v1; `split-from`/`merged-from` may have no producers yet
  but the read path and result contract already support them.
- Traversal is bounded (`--depth`, default 20) and cycle-safe; unknown/legacy relationship
  types are preserved as strings and normalized where a known mapping exists.
- `update()` now writes hyphenated, record-version-ID endpoints. The reader additionally
  normalizes older underscore/logical-ID rows so existing lineage data remains visible.
