import { describe, expect, it, vi } from 'vitest';
import { relationshipsCommand } from '../../../src/commands/relationships.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';

function makeContext(): VdbCommandContext {
  return {
    namespace: 'project-alpha',
    records: { get: vi.fn().mockResolvedValue({ logicalId: 'log_source' }) },
    relationships: { listByRecord: vi.fn().mockResolvedValue([]) },
  } as unknown as VdbCommandContext;
}

describe('relationships command', () => {
  it('parses --include-lineage and groups direct relationships', async () => {
    const context = makeContext();
    context.relationships.listByRecord = vi.fn().mockResolvedValue([
      { relationshipId: 'rel_out', namespace: 'project-alpha', category: 'logical', relationshipType: 'depends-on', fromRefType: 'record', fromRefId: 'log_source', toRefType: 'record', toRefId: 'log_target', systemManaged: false, metadata: {}, createdAt: '2024-01-01T00:00:00Z', createdBy: 'cli' },
      { relationshipId: 'rel_lineage', namespace: 'project-alpha', category: 'lineage', relationshipType: 'previous-version', fromRefType: 'record', fromRefId: 'log_source', toRefType: 'version', toRefId: 'rec_old', systemManaged: true, metadata: {}, createdAt: '2024-01-01T00:00:00Z', createdBy: 'system' },
    ]);
    const input = relationshipsCommand.parse({ 'logical-id': 'log_source', includeLineage: true });
    const result = await relationshipsCommand.run(input, context);

    expect(context.records.get).toHaveBeenCalledWith('log_source', 'project-alpha');
    expect(context.relationships.listByRecord).toHaveBeenCalledWith('log_source', 'project-alpha');
    expect(result.namespace).toBe('project-alpha');
    expect(result.total).toBe(2);
    expect(result.relationships.logical[0]).toMatchObject({ counterpartRef: { logicalId: 'log_target' } });
    expect(result.relationships.lineage[0]).toMatchObject({ counterpartRef: { type: 'version' } });
  });

  it('excludes lineage by default', async () => {
    const context = makeContext();
    context.relationships.listByRecord = vi.fn().mockResolvedValue([{ relationshipId: 'rel_1', namespace: 'project-alpha', category: 'lineage', relationshipType: 'previous-version', fromRefType: 'record', fromRefId: 'log_source', toRefType: 'record', toRefId: 'log_old', systemManaged: true, metadata: {}, createdAt: '2024-01-01T00:00:00Z', createdBy: 'system' }]);
    const result = await relationshipsCommand.run({ logicalId: 'log_source', includeLineage: false }, context);
    expect(result).toMatchObject({ total: 0, relationships: { lineage: [] } });
  });

  it('does not query relationships when the record is absent', async () => {
    const context = makeContext();
    context.records.get = vi.fn().mockRejectedValue(new Error('Record not found: missing'));
    await expect(relationshipsCommand.run({ logicalId: 'missing', includeLineage: false }, context)).rejects.toThrow('Record not found');
    expect(context.relationships.listByRecord).not.toHaveBeenCalled();
  });
});