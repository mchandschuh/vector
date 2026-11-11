import { describe, expect, it, vi } from 'vitest';
import { assertTemporalPolicyOwnersCompatibleInTransaction } from '../../../src/core/temporal/TemporalPolicyOwnerCompatibility.js';
import { ModuleUnavailableError } from '../../../src/core/modules/moduleErrors.js';

const owner = { definitionLogicalId: 'policy_demo', definitionRecordId: 'definition_v1', moduleId: 'demo', moduleVersion: '1.0.0' };

describe('temporal policy owner compatibility', () => {
  it('permits core and standalone owners without a persisted installation projection', async () => {
    const query = vi.fn().mockResolvedValue([]);
    await expect(assertTemporalPolicyOwnersCompatibleInTransaction({ query } as never, 'work', [{ ...owner, moduleId: 'core' }, owner])).resolves.toBeUndefined();
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('permits an active persisted owner at the captured immutable version', async () => {
    const query = vi.fn().mockResolvedValue([{ module_version: '1.0.0', status: 'active' }]);
    await expect(assertTemporalPolicyOwnersCompatibleInTransaction({ query } as never, 'work', [owner])).resolves.toBeUndefined();
  });

  it.each([
    [{ module_version: '1.0.0', status: 'disabled' }, 'module-not-active'],
    [{ module_version: '2.0.0', status: 'active' }, 'module-version-mismatch'],
  ] as const)('rejects incompatible persisted owner state %o before transition writes', async (installation, reason) => {
    const query = vi.fn().mockResolvedValue([installation]);
    await expect(assertTemporalPolicyOwnersCompatibleInTransaction({ query } as never, 'work', [owner])).rejects.toMatchObject({
      name: ModuleUnavailableError.name,
      details: { namespace: 'work', definitionLogicalId: 'policy_demo', definitionRecordId: 'definition_v1', expectedModuleVersion: '1.0.0', actualModuleVersion: installation.module_version, reason },
    });
  });
});