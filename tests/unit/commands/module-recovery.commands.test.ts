import { describe, expect, it, vi } from 'vitest';
import { moduleDiagnoseCommand } from '../../../src/commands/module-diagnose.command.js';
import { moduleListCommand } from '../../../src/commands/module-list.command.js';
import { moduleShowCommand } from '../../../src/commands/module-show.command.js';
import { moduleValidateCommand } from '../../../src/commands/module-validate.command.js';
import type { VdbCommandContext } from '../../../src/core/contracts/VdbCommandContext.js';

function context(overrides: Partial<VdbCommandContext> = {}): VdbCommandContext {
  return {
    namespace: 'default',
    moduleStartupFailure: { code: 'MODULE_CONFLICT', message: 'conflicting runtime identity', details: { moduleId: 'fixture' } },
    moduleInstallations: {
      listReports: vi.fn().mockResolvedValue([
        { installation: { namespace: 'zeta', moduleId: 'z-module', moduleVersion: '1.0.0', status: 'active' }, runtime: { state: 'loaded', sourceVerified: true, identityMatchesInstallation: true }, registration: { currentModuleSchemas: 1, activeDefinitionProjections: 1, activeGovernedRelationships: 0 } },
        { installation: { namespace: 'alpha', moduleId: 'a-module', moduleVersion: '2.0.0', status: 'disabled' }, runtime: { state: 'not-applicable', sourceVerified: false, identityMatchesInstallation: false }, registration: { currentModuleSchemas: 0, activeDefinitionProjections: 0, activeGovernedRelationships: 0 } },
      ]),
      show: vi.fn().mockResolvedValue(undefined),
      validate: vi.fn().mockResolvedValue({ moduleId: 'fixture', namespace: 'default', valid: false, checks: [] }),
      diagnose: vi.fn().mockResolvedValue([{ moduleId: 'z-module', severity: 'warning', code: 'MODULE_NOT_ACTIVE', message: 'Module is disabled.' }]),
    },
    ...overrides,
  } as unknown as VdbCommandContext;
}

describe('module recovery commands', () => {
  it('lists persisted installations deterministically and labels failed activation', async () => {
    const result = await moduleListCommand.run({}, context());
    expect(result.runtime).toBe('startup-failed');
    expect(result.modules.map((item) => item.installation.namespace)).toEqual(['alpha', 'zeta']);
    expect(result.modules[1]?.registration).toMatchObject({ currentModuleSchemas: 1, activeDefinitionProjections: 1 });
    expect(result.startupFailure).toMatchObject({ code: 'MODULE_CONFLICT' });
  });

  it('reports installation-read failure instead of treating it as an empty successful list', async () => {
    const result = await moduleListCommand.run({}, context({ moduleInstallations: { listReports: vi.fn().mockRejectedValue(new Error('installed_modules unavailable')) } as never }));
    expect(result.modules).toEqual([]);
    expect(result.diagnostics).toEqual([{ code: 'MODULE_INSTALLATION_READ_FAILED', message: 'installed_modules unavailable' }]);
  });

  it('includes the typed startup failure and sorts diagnostics', async () => {
    const result = await moduleDiagnoseCommand.run({}, context());
    expect(result.runtime).toBe('startup-failed');
    expect(result.diagnostics[0]).toMatchObject({ code: 'MODULE_CONFLICT', moduleId: 'module-runtime' });
    expect(result.startupFailure).toMatchObject({ details: { moduleId: 'fixture' } });
  });

  it('retains a read failure as a diagnostic result', async () => {
    const result = await moduleDiagnoseCommand.run({}, context({ moduleInstallations: { diagnose: vi.fn().mockRejectedValue(new Error('metadata unavailable')) } as never }));
    expect(result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'MODULE_DIAGNOSTIC_READ_FAILED', message: 'metadata unavailable' })]));
  });

  it('reports generic Phase 2 capability without a domain-specific branch', async () => {
    const phase2Module = { id: 'generic-evidence', relationshipDefinitions: [{ definition: { logicalId: 'supports', storageMode: 'asserted' } }], applicabilityProviders: [{ policyId: 'generic-applicability-v1' }] };
    const phase1Module = { id: 'direct-only', relationshipDefinitions: [{ definition: { logicalId: 'relates', storageMode: 'direct' } }] };
    const result = await moduleDiagnoseCommand.run({}, context({ moduleStartupFailure: undefined, moduleRegistry: { getAll: () => [{ module: phase2Module }, { module: phase1Module }] } as never }));
    expect(result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({ moduleId: 'generic-evidence', code: 'MODULE_PHASE2_CAPABLE', details: { assertedDefinitionLogicalIds: ['supports'], applicabilityPolicyIds: ['generic-applicability-v1'] } })]));
    expect(result.diagnostics).not.toEqual(expect.arrayContaining([expect.objectContaining({ moduleId: 'direct-only', code: expect.stringContaining('PHASE2') })]));
  });

  it('warns when an asserted policy lacks the generic applicability contribution', async () => {
    const module = { id: 'incomplete-evidence', relationshipDefinitions: [{ definition: { logicalId: 'supports', storageMode: 'asserted' } }] };
    const result = await moduleDiagnoseCommand.run({}, context({ moduleRegistry: { getAll: () => [{ module }] } as never }));
    expect(result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({ moduleId: 'incomplete-evidence', code: 'MODULE_PHASE2_APPLICABILITY_MISSING', severity: 'warning' })]));
  });

  it('shows an explicit not-installed result with a repair action', async () => {
    await expect(moduleShowCommand.run({ moduleId: 'missing' }, context())).resolves.toMatchObject({ moduleId: 'missing', namespace: 'default', diagnostics: [{ code: 'MODULE_NOT_INSTALLED', repairHint: expect.any(String) }] });
  });

  it('routes module validation through the context service and selected namespace', async () => {
    const validate = vi.fn().mockResolvedValue({ moduleId: 'fixture', namespace: 'work', valid: true, checks: [] });
    await expect(moduleValidateCommand.run({ moduleId: 'fixture', namespace: 'work' }, context({ moduleInstallations: { validate } as never }))).resolves.toMatchObject({ valid: true });
    expect(validate).toHaveBeenCalledWith({ moduleId: 'fixture', namespace: 'work' });
  });
});