import type { StorageProvider } from '../contracts/StorageProvider.js';
import type { TemporalQueryScope, TemporalWatermark } from './contracts.js';
import { TemporalQueryService, type TemporalQueryRow } from './TemporalQueryService.js';

export interface TemporalDiff { readonly added: readonly string[]; readonly removed: readonly string[]; readonly changed: readonly string[]; readonly truncated: boolean; }
export interface TemporalDiffReceipt {
  readonly namespace: string;
  readonly before: TemporalQueryScope;
  readonly after: TemporalQueryScope;
  readonly sourceWatermark: TemporalWatermark;
  readonly limit: number;
  readonly truncated: boolean;
}
export interface TemporalScopeDiffResult { readonly diff: TemporalDiff; readonly receipt: TemporalDiffReceipt; }
const identity = (row: TemporalQueryRow) => `${row.segmentId}:${row.revisionId}`;
const fingerprint = (row: TemporalQueryRow) => JSON.stringify([row.state, row.supportStatus, row.sourceRecordId, row.targetRecordId, row.policyDigest]);
/** Bounded structural diff only; causal interpretation belongs to no generic layer. */
export function diffTemporalRows(before: readonly TemporalQueryRow[], after: readonly TemporalQueryRow[], limit = 1000): TemporalDiff {
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('TEMPORAL_SCOPE_INVALID');
  const truncated = before.length > limit || after.length > limit;
  const left = new Map(before.slice(0, limit).map((row) => [identity(row), row])); const right = new Map(after.slice(0, limit).map((row) => [identity(row), row]));
  const added = [...right.keys()].filter((key) => !left.has(key)).sort(); const removed = [...left.keys()].filter((key) => !right.has(key)).sort(); const changed = [...left.keys()].filter((key) => right.has(key) && fingerprint(left.get(key)!) !== fingerprint(right.get(key)!)).sort();
  return { added, removed, changed, truncated };
}

/** Generic canonical scope comparer. It delegates all cut validation and history reads. */
export class TemporalDiffService {
  private readonly queries: TemporalQueryService;

  constructor(storage: Pick<StorageProvider, 'query'>) {
    this.queries = new TemporalQueryService(storage);
  }

  async compare(
    namespace: string,
    before: TemporalQueryScope,
    after: TemporalQueryScope,
    limit = 100,
  ): Promise<TemporalScopeDiffResult> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('TEMPORAL_SCOPE_INVALID');
    const [left, right] = await Promise.all([
      this.queries.list(namespace, canonicalScope(before), limit + 1),
      this.queries.list(namespace, canonicalScope(after), limit + 1),
    ]);
    const diff = diffTemporalRows(left.matches, right.matches, limit);
    const sourceWatermark = maxWatermark(left.receipt.sourceWatermark, right.receipt.sourceWatermark);
    return {
      diff,
      receipt: { namespace, before: canonicalScope(before), after: canonicalScope(after), sourceWatermark, limit, truncated: diff.truncated },
    };
  }
}

function canonicalScope(scope: TemporalQueryScope): TemporalQueryScope {
  if (scope.recordedAt !== undefined && scope.validAt === undefined) throw new Error('TEMPORAL_SCOPE_INVALID');
  return { ...scope, consistency: 'canonical', includeIndeterminate: false };
}

function maxWatermark(left: TemporalWatermark, right: TemporalWatermark): TemporalWatermark {
  if (left.namespace !== right.namespace) throw new Error('TEMPORAL_SCOPE_INVALID');
  return BigInt(left.sourceSequence) >= BigInt(right.sourceSequence) ? left : right;
}