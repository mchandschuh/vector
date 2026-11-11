import type { ModuleRegistry } from '../modules/moduleRegistry.js';
import type { WorkflowTargetProvider } from './contracts.js';
import { WorkflowCapabilityUnavailableError } from './errors.js';

/** Deterministically selects one declared provider from verified runtime modules. */
export class WorkflowTargetProviderRegistry {
  constructor(private readonly modules: ModuleRegistry) {}

  resolve(providerId: string, providerVersion?: string): WorkflowTargetProvider {
    const all = this.modules.getAll()
      .flatMap((loaded) => loaded.module.workflowTargetProviders ?? [])
      .filter((provider) => provider.providerId === providerId);
    if (all.length === 0) throw new WorkflowCapabilityUnavailableError('WORKFLOW_TARGET_PROVIDER_UNAVAILABLE');
    const providers = all.filter((provider) => providerVersion === undefined || provider.version === providerVersion)
      .sort((left, right) => left.providerId.localeCompare(right.providerId) || left.version.localeCompare(right.version));
    if (providers.length === 0) throw new WorkflowCapabilityUnavailableError('WORKFLOW_TARGET_PROVIDER_VERSION_UNAVAILABLE');
    if (providers.length !== 1) throw new WorkflowCapabilityUnavailableError('WORKFLOW_TARGET_PROVIDER_AMBIGUOUS');
    return providers[0];
  }
}