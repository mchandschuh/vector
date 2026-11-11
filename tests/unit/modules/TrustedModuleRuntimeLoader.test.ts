import { describe, expect, it, vi } from 'vitest';
import { TrustedModuleRuntimeLoader, distinctActiveRuntimeIdentities } from '../../../src/core/modules/TrustedModuleRuntimeLoader.js';
import { ModuleConflictError, ModuleIntegrityError } from '../../../src/core/modules/moduleErrors.js';
import type { InstalledModule } from '../../../src/core/modules/moduleIdentity.js';

const install: InstalledModule = { namespace: 'test', moduleId: 'fixture-module', installationLogicalId: 'install-1', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: '/fixture', canonicalSourceLocation: '/fixture', entrypoint: 'index.mjs', sourceIntegrity: 'sha256:expected', apiVersion: 1, installedInNamespace: 'test', installedAt: 'now', installedBy: 'test', status: 'active' };
const policy = { trustedLocalRoots: ['/fixture'], allowPackageResolution: false, requiredIntegrity: true };

describe('TrustedModuleRuntimeLoader', () => {
  it('does not import when verification returns a different persisted runtime identity', async () => {
    const verify = vi.fn().mockResolvedValue({ ...install, sourceIntegrity: 'sha256:actual', verifiedAt: 'now', discovery: 'bootstrap-configured' }); const loadVerified = vi.fn();
    const loader = new TrustedModuleRuntimeLoader({ verify }, { loadVerified }, policy);
    await expect(loader.loadInstalled([install])).rejects.toBeInstanceOf(ModuleIntegrityError);
    expect(loadVerified).not.toHaveBeenCalled();
  });

  it('reports a stable namespace-sorted conflict before a verifier or importer can run', () => {
    const alpha = { ...install, namespace: 'alpha', installedInNamespace: 'alpha', installationLogicalId: 'install-alpha', moduleVersion: '2.0.0' };
    const zeta = { ...install, namespace: 'zeta', installedInNamespace: 'zeta', installationLogicalId: 'install-zeta' };
    const details = (items: readonly InstalledModule[]) => {
      try { distinctActiveRuntimeIdentities(items); throw new Error('expected conflict'); }
      catch (error) { expect(error).toBeInstanceOf(ModuleConflictError); return (error as ModuleConflictError).details; }
    };
    const forward = details([zeta, alpha]); const reverse = details([alpha, zeta]);
    expect(forward).toEqual(reverse);
    expect(forward).toMatchObject({ moduleId: 'fixture-module', conflictingFields: ['moduleVersion'], repairHint: expect.stringContaining('Align every active installation') });
    expect(forward.identities.map((identity) => identity.namespace)).toEqual(['alpha', 'zeta']);
  });
});