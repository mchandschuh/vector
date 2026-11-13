import type { Argv } from 'yargs';
import type { MappedError } from '../core/contracts/ErrorMapper.js';
import type { VdbCommandModule } from '../core/contracts/VdbCommandModule.js';
import type { ModuleDiagnostic } from '../core/modules/moduleInstallation.js';

export interface ModuleDiagnoseInput { readonly namespace?: string; }
export interface ModuleDiagnoseResult { readonly diagnostics: readonly ModuleDiagnostic[]; readonly runtime: 'active' | 'startup-failed'; readonly startupFailure?: MappedError; }
export const moduleDiagnoseCommand: VdbCommandModule<ModuleDiagnoseInput, ModuleDiagnoseResult> = {
  apiVersion: 1, name: 'module diagnose', command: 'module diagnose', describe: 'Diagnose unavailable, incompatible, and inactive domain modules', examples: ['vector module diagnose --json'], authorityClass: 'maintenance', supportsCommandFile: true,
  builder(yargs: Argv): Argv { return yargs; },
  parse(argv: unknown): ModuleDiagnoseInput { const args = argv as { namespace?: string }; return { namespace: args.namespace }; },
  async run(input, context) {
    const diagnostics = await context.moduleInstallations.diagnose(input.namespace).catch((error): ModuleDiagnostic[] => [{ moduleId: 'module-runtime', severity: 'error', code: 'MODULE_DIAGNOSTIC_READ_FAILED', message: error instanceof Error ? error.message : String(error) }]);
    const startup = context.moduleStartupFailure ? [{ moduleId: 'module-runtime', severity: 'error' as const, code: context.moduleStartupFailure.code, message: context.moduleStartupFailure.message, details: { error: context.moduleStartupFailure } }] : [];
    const phase2: ModuleDiagnostic[] = (context.moduleRegistry?.getAll() ?? []).flatMap<ModuleDiagnostic>(({ module }) => {
      const assertedDefinitions = module.relationshipDefinitions.filter(({ definition }) => definition.storageMode === 'asserted').map(({ definition }) => definition.logicalId);
      if (assertedDefinitions.length && !module.applicabilityProviders?.length) return [{ moduleId: module.id, severity: 'warning' as const, code: 'MODULE_PHASE2_APPLICABILITY_MISSING', message: `Module '${module.id}' contributes asserted policies without an applicability provider.`, details: { assertedDefinitionLogicalIds: assertedDefinitions } }];
      if (assertedDefinitions.length) return [{ moduleId: module.id, severity: 'info', code: 'MODULE_PHASE2_CAPABLE', message: `Module '${module.id}' contributes asserted policies and applicability evaluation.`, details: { assertedDefinitionLogicalIds: assertedDefinitions, applicabilityPolicyIds: module.applicabilityProviders!.map((provider) => provider.policyId).sort() } }];
      return [];
    });
    return { diagnostics: [...startup, ...diagnostics, ...phase2].sort((left, right) => left.code.localeCompare(right.code) || left.moduleId.localeCompare(right.moduleId)), runtime: context.moduleStartupFailure ? 'startup-failed' : 'active', startupFailure: context.moduleStartupFailure };
  },
};