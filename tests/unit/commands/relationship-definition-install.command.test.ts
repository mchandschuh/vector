import { describe, expect, it, vi } from 'vitest';
import { relationshipDefinitionInstallCommand } from '../../../src/commands/relationship-definition-install.command.js';

const definition = JSON.stringify({ logicalId: 'policy-always', predicate: 'carries', category: 'logical', carryPolicy: 'always', ownerModuleId: 'audit', ownerModuleVersion: '1' });

describe('relationship definition install command', () => {
  it('forwards a complete JSON definition to the core lifecycle service', async () => {
    const relationshipDefinitions = { install: vi.fn().mockResolvedValue({ logicalId: 'policy-always', recordId: 'rec_policy', version: 1, namespace: 'work', outcome: 'installed' }) };
    const result = await relationshipDefinitionInstallCommand.run({ definition }, { namespace: 'work', dryRun: false, relationshipDefinitions } as never);
    expect(relationshipDefinitions.install).toHaveBeenCalledWith(expect.objectContaining({ namespace: 'work', installedBy: 'cli', definition: expect.objectContaining({ carryPolicy: 'always' }) }));
    expect(result).toMatchObject({ outcome: 'installed' });
  });
  it('rejects malformed definition JSON before service invocation', async () => {
    const relationshipDefinitions = { install: vi.fn() };
    await expect(relationshipDefinitionInstallCommand.run({ definition: '{bad' }, { namespace: 'work', dryRun: false, relationshipDefinitions } as never)).rejects.toThrow('definition must be valid JSON');
    expect(relationshipDefinitions.install).not.toHaveBeenCalled();
  });
  it('does not treat an unrecognized carry policy as a valid command definition', async () => {
    const relationshipDefinitions = { install: vi.fn().mockRejectedValue(new Error('INVALID_CARRY_POLICY')) };
    await expect(relationshipDefinitionInstallCommand.run({ definition: JSON.stringify({ logicalId: 'bad-policy', predicate: 'rejects', category: 'logical', carryPolicy: 'invented', ownerModuleId: 'audit', ownerModuleVersion: '1' }) }, { namespace: 'work', dryRun: false, relationshipDefinitions } as never)).rejects.toThrow('INVALID_CARRY_POLICY');
  });
});