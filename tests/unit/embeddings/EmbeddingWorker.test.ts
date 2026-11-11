import { describe, expect, it, vi } from 'vitest';

import { EmbeddingWorker, sanitizeEmbeddingError, type ClaimedEmbeddingRow } from '../../../src/core/embeddings/EmbeddingWorker.js';
import type { StorageProvider, StorageProviderTx } from '../../../src/core/contracts/StorageProvider.js';
import { embeddingTextHash } from '../../../src/core/embeddings/EmbeddingIdentity.js';

const row: ClaimedEmbeddingRow = {
  recordId: 'rec_1', namespace: 'worker-test', logicalId: 'logical_1', attemptCount: 0,
};
const result = {
  vector: Array.from({ length: 1536 }, (_, index) => index === 0 ? 1 : 0),
  provider: 'test-provider', model: 'test-model', dimensions: 1536, embeddedAt: '2026-09-14T00:00:00.000Z',
};

function workerWith(tx: StorageProviderTx): EmbeddingWorker {
  const storage = { withTransaction: vi.fn(async (fn) => fn(tx)) } as unknown as StorageProvider;
  const embeddings = { modelInfo: vi.fn(), embed: vi.fn() };
  return new EmbeddingWorker({ storage, embeddings: embeddings as never, workerId: 'worker_1' });
}

describe('EmbeddingWorker durable owned outcomes', () => {
  it('can fence claims to an explicit record-id set', async () => {
    const tx = {
      query: vi.fn().mockResolvedValue([]),
      execute: vi.fn(),
    } as unknown as StorageProviderTx;
    const storage = { withTransaction: vi.fn(async (fn) => fn(tx)) } as unknown as StorageProvider;
    const worker = new EmbeddingWorker({ storage, embeddings: { modelInfo: vi.fn(), embed: vi.fn() } as never, workerId: 'worker_1' });

    await expect(worker.run({ recordIds: ['recompute-1'], once: true })).resolves.toMatchObject({ processed: 0, emptyClaims: 1 });
    expect(tx.query).toHaveBeenCalledWith(expect.stringContaining('record_id = ANY($2::text[])'), [1, ['recompute-1']]);
  });

  it('sanitizes credentials and bounds provider error text before persistence', () => {
    const sanitized = sanitizeEmbeddingError(new Error('Authorization: Bearer secret-token api_key=private-key ' + 'x'.repeat(1200)));
    expect(sanitized).not.toContain('secret-token');
    expect(sanitized).not.toContain('private-key');
    expect(sanitized).toContain('[REDACTED]');
    expect(sanitized.length).toBeLessThanOrEqual(1001);
  });

  it('atomically persists the full result before completing its owned queue row', async () => {
    const tx = {
      query: vi.fn().mockResolvedValue([{ record_id: row.recordId }]),
      execute: vi.fn().mockResolvedValue(1),
    } as unknown as StorageProviderTx;

    const text = 'namespace: worker-test\nlogical_id: logical_1\nContent: durable identity';
    await expect(workerWith(tx).markComplete({ workerId: 'worker_1', row, result, text })).resolves.toBe(true);

    expect(tx.query).toHaveBeenCalledWith(expect.stringContaining("status = 'in_progress' AND claimed_by = $4"), [row.recordId, row.namespace, row.logicalId, 'worker_1']);
    expect(tx.execute).toHaveBeenNthCalledWith(1, expect.stringContaining("embedding_state = 'completed'"), expect.any(Array));
    const successParams = (tx.execute as ReturnType<typeof vi.fn>).mock.calls[0]![1] as unknown[];
    expect(successParams[0]).toEqual(expect.stringMatching(/^\[1,0,0/));
    expect(successParams.slice(1)).toEqual([
      text,
      embeddingTextHash(text),
      result.provider,
      result.model,
      result.dimensions,
      result.embeddedAt,
      row.recordId,
      row.namespace,
      row.logicalId,
    ]);
    expect(tx.execute).toHaveBeenNthCalledWith(2, expect.stringContaining("status = 'completed'"), [row.recordId, row.namespace, row.logicalId, 'worker_1']);
  });

  it('does not mutate a queue or version row after losing the completion lease', async () => {
    const tx = {
      query: vi.fn().mockResolvedValue([]),
      execute: vi.fn(),
    } as unknown as StorageProviderTx;

    await expect(workerWith(tx).markComplete({ workerId: 'worker_1', row, result, text: 'unused' })).resolves.toBe(false);

    expect(tx.execute).not.toHaveBeenCalled();
  });

  it('fences retry and terminal failure by the current queue lease', async () => {
    const retryTx = {
      query: vi.fn(),
      execute: vi.fn().mockResolvedValue(0),
    } as unknown as StorageProviderTx;
    await expect(workerWith(retryTx).markRetry({ workerId: 'worker_1', row, attemptCount: 0, error: 'provider failed' })).resolves.toBe(false);
    expect(retryTx.execute).toHaveBeenCalledWith(expect.stringContaining("status = 'in_progress' AND claimed_by = $6"), expect.arrayContaining([
      row.recordId, row.namespace, row.logicalId, 'worker_1',
    ]));

    const failedTx = {
      query: vi.fn().mockResolvedValue([]),
      execute: vi.fn(),
    } as unknown as StorageProviderTx;
    await expect(workerWith(failedTx).markFailed({ workerId: 'worker_1', row, attemptCount: 4, error: 'provider failed' })).resolves.toBe(false);
    expect(failedTx.execute).not.toHaveBeenCalled();
  });

  it('marks exact queue and version rows failed only while the worker owns the terminal lease', async () => {
    const tx = {
      query: vi.fn().mockResolvedValue([{ record_id: row.recordId }]),
      execute: vi.fn().mockResolvedValue(1),
    } as unknown as StorageProviderTx;

    await expect(workerWith(tx).markFailed({ workerId: 'worker_1', row, attemptCount: 4, error: 'provider failed' })).resolves.toBe(true);

    expect(tx.execute).toHaveBeenNthCalledWith(1, expect.stringContaining("embedding_state = 'failed'"), [row.recordId, row.namespace, row.logicalId]);
    expect(tx.execute).toHaveBeenNthCalledWith(2, expect.stringContaining("status = 'failed'"), ['provider failed', row.recordId, row.namespace, row.logicalId, 'worker_1']);
  });
});