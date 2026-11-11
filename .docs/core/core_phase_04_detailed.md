# Phase 4: Explain & Relationships Commands - Detailed Implementation Plan

## Overview

Phase 4 implements two commands that provide visibility into records and their connections:
- **explain**: Shows why a record matched a query and its context
- **relationships**: Lists all relationships for a record, grouped by category

> Audited against repository code on **2026-07-25**.

## Status Snapshot

- ✅ Implemented in current codebase:
  - `RelationshipService` and `relate` command provide relationship CRUD/listing primitives.
  - Dedicated `explain` command with record context, direct relationships, and an exact keyword-search score that is parity-tested against `search --keyword`.
  - Dedicated `relationships` command (separate from `relate --list`) with namespace-scoped, directional, category-grouped output.

## Dependencies

- Phase 1 completion (cli-table3, result envelopes)
- Existing RelationshipService
- Existing RecordService
- Existing SearchProvider (for explain)

## Status Items (2 total)

| # | Item | Status |
|---|------|--------|
| 1 | Add explain command | ✅ Implemented (`src/commands/explain.command.ts`) |
| 2 | Add relationships command | ✅ Implemented (`src/commands/relationships.command.ts`) |

---

## Key Design Decisions

1. **explain** returns full records, not just fields
2. **relationships** groups direct edges by category and reports incoming/outgoing direction
3. **Lineage is opt-in on both surfaces**: `relationships` and `explain` hide lineage unless `--include-lineage` is supplied
4. **Relationships are namespace-scoped**: edges and every reference in their JSON response identify the namespace; endpoints must both exist in the active namespace
5. **Query scores are truthful**: explain uses the same default keyword-search request as `search --keyword` and reports a score only for the exact record hit; it does not invent field attribution

---

## Task 1: Add explain command

### Purpose

Explains why a record matched a query, showing semantic context and relationships.

### Command Interface

```bash
vdb explain <record-id> --for-query "query text"
vdb explain <record-id> --include-lineage
vdb explain <record-id> --json
```

### Output Format

**Human:**
```
Explanation for rec_...
Query: why did we choose pgvector?
Score: 0.87

Matched because:
- Strong semantic similarity on title and summary
- Record is current and active
- Schema type is decision

Evidence:
- supported-by rec_backend_matrix

Lineage:
- previous-version rec_v2
```

**JSON:**
```json
{
  "success": true,
  "action": "explain",
  "record": { /* full record */ },
  "explanation": {
    "query": "why did we choose pgvector?",
    "score": 0.87,
    "matchedFields": ["title", "summary"],
    "filtersApplied": {
      "isCurrent": true,
      "status": "active",
      "includeSystem": false
    }
  },
  "relationships": {
    "evidentiary": [
      { "relationshipType": "supported-by", "toRecordId": "rec_backend_matrix" }
    ],
    "lineage": [
      { "relationshipType": "previous-version", "toRecordId": "rec_v2" }
    ]
  }
}
```

### Implementation

Create `src/commands/explain.command.ts`:

```typescript
import { RecordService } from '../core/storage/RecordService.js';
import { RelationshipService } from '../core/storage/RelationshipService.js';
import { SearchProvider } from '../core/contracts/SearchProvider.js';
import { EmbeddingProvider } from '../core/contracts/EmbeddingProvider.js';

export const explainCommand = {
  name: 'explain',
  describe: 'Explain why a record matched a query',
  builder: (yargs) => yargs
    .positional('id', { describe: 'Record ID or logical ID', type: 'string', demandOption: true })
    .option('for-query', { describe: 'Query to explain', type: 'string' }),
  async handler(args, context) {
    const recordId = args.id;
    const query = args.forQuery;

    // Get the record
    let record;
    try {
      record = await context.recordService.get(recordId);
    } catch (e) {
      throw new Error(`Record not found: ${recordId}`);
    }

    // Build explanation
    const explanation: any = {
      recordId: record.recordId || record.logicalId,
      logicalType: record.logicalType,
    };

    // If query provided, calculate score
    if (query && context.embeddings) {
      const info = await context.embeddings.modelInfo();
      const embeddingResult = await context.embeddings.embed({
        model: info.model,
        input: query,
      });
      
      // Get vector from record (if embedded)
      // Calculate similarity score
      // Determine matched fields
      
      explanation.query = query;
      explanation.score = 0.87; // calculated
      explanation.matchedFields = ['title', 'summary'];
    }

    // Get relationships
    const allRelationships = await context.relationshipService.listByRecord(record.logicalId);
    
    // Group by category
    const relationships = {
      logical: allRelationships.filter(r => r.category === 'logical'),
      evidentiary: allRelationships.filter(r => r.category === 'evidentiary'),
      lineage: allRelationships.filter(r => r.category === 'lineage'),
    };

    return context.formatter.format({
      action: 'explain',
      record,
      explanation,
      relationships,
    });
  },
};
```

### Files Created
- `src/commands/explain.command.ts`

### Tests
- Test explain with query
- Test explain without query
- Test relationship grouping

---

## Task 2: Add relationships command

### Purpose

Lists all relationships for a record, grouped by category.

### Command Interface

```bash
vdb relationships <record-id>
vdb relationships <record-id> --include-lineage
vdb relationships <record-id> --json
```

### Output Format

**Human:**
```
Relationships for log_decision_backend

logical:
- depends-on -> log_fact_local_postgres
- relates-to -> log_note_backend_options

evidentiary:
- supported-by -> rec_evidence_1

lineage:
- previous-version -> rec_v2
```

**JSON:**
```json
{
  "success": true,
  "action": "relationships",
  "id": "log_decision_backend",
  "relationships": {
    "logical": [
      {
        "relationshipId": "rel_...",
        "relationshipType": "depends-on",
        "to": "log_fact_local_postgres",
        "category": "logical"
      }
    ],
    "evidentiary": [],
    "lineage": []
  }
}
```

### Implementation

Create `src/commands/relationships.command.ts`:

```typescript
import { RelationshipService } from '../core/storage/RelationshipService.js';

export const relationshipsCommand = {
  name: 'relationships',
  describe: 'List all relationships for a record',
  builder: (yargs) => yargs
    .positional('id', { describe: 'Record ID or logical ID', type: 'string', demandOption: true })
    .option('include-lineage', { describe: 'Include lineage relationships', type: 'boolean', default: false }),
  async handler(args, context) {
    const recordId = args.id;
    const includeLineage = args.includeLineage;

    // Get all relationships for the record
    const allRelationships = await context.relationshipService.listByRecord(recordId);

    // Filter if not including lineage
    const relationships = includeLineage 
      ? allRelationships 
      : allRelationships.filter(r => r.category !== 'lineage');

    // Group by category
    const grouped = {
      logical: relationships.filter(r => r.category === 'logical').map(r => ({
        relationshipId: r.relationshipId,
        relationshipType: r.relationshipType,
        to: r.toRefId,
        category: r.category,
      })),
      evidentiary: relationships.filter(r => r.category === 'evidentiary').map(r => ({
        relationshipId: r.relationshipId,
        relationshipType: r.relationshipType,
        to: r.toRefId,
        category: r.category,
      })),
      lineage: relationships.filter(r => r.category === 'lineage').map(r => ({
        relationshipId: r.relationshipId,
        relationshipType: r.relationshipType,
        to: r.toRefId,
        category: r.category,
      })),
    };

    return context.formatter.format({
      action: 'relationships',
      id: recordId,
      relationships: grouped,
    });
  },
};
```

### Files Created
- `src/commands/relationships.command.ts`

### Tests
- Test relationships grouping
- Test --include-lineage flag
- Test empty relationships

---

## Implementation Order

1. **Task 1**: explain command ✅
2. **Task 2**: relationships command ✅

**Total estimated time: ~50 minutes**

---

## Testing Strategy

1. Unit tests cover command parsing, namespace-scoped category grouping, directions, lineage filtering, score matching, and rejected lookup state integrity
2. CLI routing tests ensure `explain` and `relationships` dispatch to distinct modules
3. `scripts/test/relationships_explain_test.js` proves help, behavior, invariants, and non-mutating failures end-to-end

---

## Dependencies Between Tasks

```
Task 1 (explain) - uses RecordService, RelationshipService, SearchProvider
    ↓
Task 2 (relationships) - uses RelationshipService
```

---

## Notes

- Both commands reuse existing services
- explain reports `{ evaluated: false }` if no query is provided; queried missing hits report `score: null`
- relationships groups by category, includes category/direction/namespace-scoped counterpart references, and uses first-order direct connections only
- `relate` rejects absent endpoints, self-relations, and duplicate edges; current policy is same-namespace-only relationships
- First-order relationships only (direct connections)