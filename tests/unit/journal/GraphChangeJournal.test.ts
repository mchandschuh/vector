import { describe, expect, it, vi } from 'vitest';
import { PostgresGraphChangeJournal } from '../../../src/core/journal/GraphChangeJournal.js';
import type { StorageProviderTx } from '../../../src/core/contracts/StorageProvider.js';

const ref = (logicalId: string, version = 1) => ({ namespace: 'work', logicalId, recordId: `${logicalId}-v${version}`, version });

describe('PostgresGraphChangeJournal', () => {
  it('allocates a namespace sequence under the caller transaction and preserves causation', async () => {
    const tx = { query: vi.fn().mockResolvedValue([]), execute: vi.fn().mockResolvedValue(1) } as unknown as StorageProviderTx;
    const journal = new PostgresGraphChangeJournal({ query: vi.fn() });
    const change = await journal.appendInTransaction(tx, { namespace: 'work', transactionId: 'tx-1', kind: 'record-created', recordRef: ref('task'), causation: { kind: 'core-operation' } });
    expect(change.sequence).toBe(1n);
    expect(tx.execute).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO graph_change_journal'), expect.arrayContaining(['1', 'work', 'tx-1']));
  });

  it('returns a contiguous bounded result with an explicit through sequence', async () => {
    const query = vi.fn().mockResolvedValue([{ sequence: '2', namespace: 'work', transaction_id: 'tx-2', committed_at: '2026-09-24T00:00:00.000Z', kind: 'record-version-created', record_ref: ref('task', 2), relationship: null, causation: null }]);
    const journal = new PostgresGraphChangeJournal({ query });
    const result = await journal.readContiguous({ namespace: 'work', afterSequence: 1n, limit: 10 });
    expect(result).toMatchObject({ namespace: 'work', afterSequence: 1n, throughSequence: 2n, rows: [{ sequence: 2n, transactionId: 'tx-2' }] });
    expect(query).toHaveBeenCalledWith(expect.stringContaining('ORDER BY sequence ASC LIMIT $3'), ['work', '1', 10]);
  });
});