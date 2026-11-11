import { describe, expect, it, vi } from 'vitest';
import { relateCommand } from '../../../src/commands/relate.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';
const governed = vi.fn();
const context = (): VdbCommandContext => ({ namespace: 'work', dryRun: false, relationships: { listByRecord: vi.fn().mockResolvedValue([]), listIncoming: vi.fn(), listOutgoing: vi.fn() }, relationshipMutations: { create: governed } } as unknown as VdbCommandContext);
describe('relate command governance routing', () => {
  it('routes creation to the coordinator and returns definition provenance plus warnings', async () => {
    governed.mockResolvedValueOnce({ relationship: { relationshipId: 'rel_1', namespace: 'work', category: 'logical', relationshipType: 'dependsOn', fromRefType: 'record', fromRefId: 'a', toRefType: 'record', toRefId: 'b', systemManaged: false, metadata: {}, createdAt: 'now', createdBy: 'cli' }, violations: [{ severity: 'warning', code: 'REQUIRED', message: 'warn' }], definition: { source: { definitionLogicalId: 'policy', namespace: 'work', definitionVersion: 2, kind: 'namespace-exact', moduleId: 'demo' } } });
    const result = await relateCommand.run({ fromId: 'a', toId: 'b', type: 'dependsOn', category: 'logical' }, context());
    expect(governed).toHaveBeenCalledWith(expect.objectContaining({ fromLogicalId: 'a', toLogicalId: 'b', predicate: 'dependsOn', category: 'logical' }));
    expect(result).toMatchObject({ action: 'create', warnings: [{ code: 'REQUIRED' }], definition: { logicalId: 'policy', source: 'namespace-exact', version: 2, moduleId: 'demo' } });
  });
  it('retains list routing and rejects user-selected lineage', async () => {
    const c = context(); await relateCommand.run({ fromId: 'a', list: true }, c); expect(c.relationships.listByRecord).toHaveBeenCalledWith('a', 'work');
    await expect(relateCommand.run({ fromId: 'a', toId: 'b', category: 'lineage' }, context())).rejects.toThrow('system-managed'); expect(governed).toHaveBeenCalledTimes(1);
  });
});
