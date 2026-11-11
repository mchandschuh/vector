import type { ModuleRegistry } from '../modules/moduleRegistry.js';
import type { WorkflowReadinessProvider } from './contracts.js';
import { WorkflowCapabilityUnavailableError } from './errors.js';

/** Deterministically selects one declared readiness provider from verified runtime modules. */
export class WorkflowReadinessProviderRegistry {
  constructor(private readonly modules: ModuleRegistry) {}

  resolve(providerId: string, providerVersion?: string): WorkflowReadinessProvider {
    const all = this.modules.getAll()
      .flatMap((loaded) => loaded.module.workflowReadinessProviders ?? [])
      .filter((provider) => provider.providerId === providerId);
    if (all.length === 0) throw new WorkflowCapabilityUnavailableError('WORKFLOW_READINESS_PROVIDER_UNAVAILABLE');
    const providers = all.filter((provider) => providerVersion === undefined || provider.version === providerVersion)
      .sort((left, right) => left.providerId.localeCompare(right.providerId) || left.version.localeCompare(right.version));
    if (providers.length === 0) throw new WorkflowCapabilityUnavailableError('WORKFLOW_READINESS_PROVIDER_VERSION_UNAVAILABLE');
    if (providers.length !== 1) throw new WorkflowCapabilityUnavailableError('WORKFLOW_READINESS_PROVIDER_AMBIGUOUS');
    return providers[0];
  }
}