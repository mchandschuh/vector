import { describe, expect, it } from 'vitest';
import { embeddingsReconcileCommand } from '../../../src/commands/embeddings-reconcile.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';

describe('embeddingsReconcileCommand', () => {
  it('normalizes repeatable scope and explicit policy flags', () => {
    expect(embeddingsReconcileCommand.parse({
      namespace: [' alpha ', 'alpha', '', 'beta'],
      'all-records': true,
      'all-record-versions': true,
    })).toEqual({ namespaces: ['alpha', 'beta'], allRecords: true, allRecordVersions: true });
    expect(embeddingsReconcileCommand.parse({})).toEqual({ namespaces: undefined, allRecords: false, allRecordVersions: false });
  });

  it('passes dry-run and explicit scopes into the reconciliation service contract', async () => {
    const context = {
      dryRun: true,
      storage: { query: async () => [] },
      embeddings: { modelInfo: async () => ({ provider: 'test', model: 'model', dimensions: 1536, supportsBatch: false }) },
    } as unknown as VdbCommandContext;
    await expect(embeddingsReconcileCommand.run({ namespaces: ['alpha'], allRecords: true, allRecordVersions: true }, context)).resolves.toMatchObject({
      dryRun: true,
      namespaces: ['alpha'],
      allRecords: true,
      allRecordVersions: true,
      scanned: 0,
      requeued: 0,
    });
  });
});