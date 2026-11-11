import { describe, expect, it, vi } from 'vitest';
import type { StorageProviderTx } from '../../../src/core/contracts/StorageProvider.js';
import { StorageUnitOfWork } from '../../../src/core/storage/UnitOfWork.js';

describe('StorageUnitOfWork', () => {
  it('exposes the exact transaction supplied by one storage boundary', async () => {
    const tx: StorageProviderTx = { query: vi.fn(), execute: vi.fn() };
    const withTransaction = vi.fn(async (work: (provided: StorageProviderTx) => Promise<string>) => work(tx));
    const runner = new StorageUnitOfWork({ withTransaction });

    await expect(runner.run(async (unit) => {
      expect(unit.tx).toBe(tx);
      return 'committed';
    })).resolves.toBe('committed');

    expect(withTransaction).toHaveBeenCalledOnce();
  });

  it('propagates callback failures to the storage transaction for rollback', async () => {
    const expected = new Error('rollback this unit');
    const tx: StorageProviderTx = { query: vi.fn(), execute: vi.fn() };
    const withTransaction = vi.fn(async (work: (provided: StorageProviderTx) => Promise<never>) => work(tx));
    const runner = new StorageUnitOfWork({ withTransaction });

    await expect(runner.run(async () => { throw expected; })).rejects.toBe(expected);
    expect(withTransaction).toHaveBeenCalledOnce();
  });
});