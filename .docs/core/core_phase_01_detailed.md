# Phase 1: Error Handling & Output - Detailed Implementation Plan

## Overview

Phase 1 establishes the foundation for consistent CLI output and error handling. All commands will use these utilities for standardized responses.

> Audited against repository code on **2026-07-25**.

## Status Snapshot

- ✅ Implemented in current codebase:
  - `VdbErrorCode` constants
  - `DefaultErrorMapper`
  - `JsonOutputFormatter`
  - `HumanOutputFormatter` with `cli-table3` table rendering
  - result envelope module (`src/core/output/envelopes.ts`)
- ⏳ Still pending:
  - dedicated `VdbError` class (`src/core/errors/VdbError.ts`) if this architectural split is still desired

## Open Items (0)

| # | Item | Status |
|---|------|--------|
| 1 | Add `cli-table3` package | ✅ Complete |
| 2 | Update HumanOutputFormatter to use cli-table3 | ✅ Complete |
| 3 | Add result envelopes (`src/core/output/envelopes.ts`) | ✅ Complete |

## Already Complete

- ✅ Error codes (`VdbErrorCode`) - `src/core/contracts/ErrorMapper.ts`
- ✅ ErrorMapper interface + DefaultErrorMapper - `src/core/contracts/ErrorMapper.ts`
- ✅ OutputFormatter interface - `src/core/contracts/OutputFormatter.ts`
- ✅ JsonOutputFormatter - `src/core/contracts/OutputFormatter.ts`
- ✅ HumanOutputFormatter (basic) - `src/core/contracts/OutputFormatter.ts`
- ℹ️ Note: there is no dedicated `src/core/errors/VdbError.ts` class in the current implementation.

---

## Task 1: Add cli-table3 Package

### Steps

1. **Add dependency to package.json:**
   ```bash
   npm install cli-table3
   ```

2. **Verify installation:**
   - Check `package.json` dependencies include `"cli-table3": "^0.6.5"`
   - Check `package-lock.json` is updated

### Files Modified
- `package.json`
- `package-lock.json`

---

## Task 2: Update HumanOutputFormatter

### Current Implementation

The current `formatTable()` method in `src/core/contracts/OutputFormatter.ts` uses manual string padding:

```typescript
formatTable(headers: string[], rows: string[][]): string {
  const widths = headers.map((h, i) => 
    Math.max(h.length, ...rows.map(r => (r[i] || '').length))
  );
  const headerRow = headers.map((h, i) => h.padEnd(widths[i])).join(' | ');
  const separator = widths.map(w => '-'.repeat(w)).join('-+-');
  const dataRows = rows.map(row => 
    row.map((cell, i) => (cell || '').padEnd(widths[i])).join(' | ')
  );
  return [headerRow, separator, ...dataRows].join('\n');
}
```

### New Implementation

Replace with cli-table3:

```typescript
import Table from 'cli-table3';

formatTable(headers: string[], rows: string[][]): string {
  const table = new Table({
    head: headers,
    style: { head: [], border: [] },
  });
  for (const row of rows) {
    table.push(row);
  }
  return table.toString();
}
```

### Files Modified
- `src/core/contracts/OutputFormatter.ts`

### Tests
- Update existing tests for `formatTable()` to verify cli-table3 output
- Add tests for various table sizes (empty, single row, many rows)

---

## Task 3: Add Result Envelopes

### Envelope Format

**Success:**
```json
{
  "success": true,
  "action": "search",
  "result": {}
}
```

**Failure:**
```json
{
  "success": false,
  "action": "search",
  "error": {
    "code": "RECORD_SCHEMA_VALIDATION_FAILED",
    "message": "Record failed schema validation.",
    "details": {},
    "hint": "Run vdb schema show decision to inspect the current schema."
  }
}
```

### Implementation

Create `src/core/output/envelopes.ts`:

```typescript
/**
 * Result envelope types for CLI output.
 */

export interface ErrorDetail {
  code: string;
  message: string;
  details?: unknown;
  hint?: string;
}

export interface SuccessEnvelope<T = unknown> {
  success: true;
  action: string;
  result: T;
}

export interface FailureEnvelope {
  success: false;
  action: string;
  error: ErrorDetail;
}

export type Envelope<T = unknown> = SuccessEnvelope<T> | FailureEnvelope;

/**
 * Create a success envelope.
 */
export function success<T>(action: string, result: T): SuccessEnvelope<T> {
  return { success: true, action, result };
}

/**
 * Create a failure envelope.
 */
export function failure(action: string, error: ErrorDetail): FailureEnvelope {
  return { success: false, action, error };
}
```

### Files Created
- `src/core/output/envelopes.ts`

### Tests
- Test `success()` creates correct envelope
- Test `failure()` creates correct envelope
- Test type guards work correctly

---

## Implementation Order

1. **Task 1**: Add cli-table3 package (5 min)
2. **Task 2**: Update HumanOutputFormatter (15 min)
3. **Task 3**: Add result envelopes (20 min)

**Total estimated time: ~40 minutes**

---

## Testing Strategy

Each task should include:
1. Unit tests for the new/changed functionality
2. Verify existing tests still pass
3. Manual testing via CLI commands

---

## Dependencies

- None (cli-table3 is a runtime dependency only)

---

## Notes

- The formatters should use these envelope types internally
- Commands will construct envelopes and pass to formatters
- JSON formatter outputs the envelope as-is
- Human formatter renders the envelope appropriately (success = print result, failure = print error message)