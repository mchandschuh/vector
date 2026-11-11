import type { ModuleRegistry } from '../modules/moduleRegistry.js';
import type { WorkflowContextProvider } from './contracts.js';
import { WorkflowCapabilityUnavailableError } from './errors.js';

/** Deterministically selects one declared finalized-context provider from verified modules. */
export class WorkflowContextProviderRegistry {
  constructor(private readonly modules: ModuleRegistry) {}

  resolve(providerId: string, providerVersion?: string): WorkflowContextProvider {
    const providers = this.modules.getAll().flatMap((loaded) => loaded.module.workflowContextProviders ?? [])
      .filter((provider) => provider.providerId === providerId && (providerVersion === undefined || provider.version === providerVersion))
      .sort((left, right) => left.providerId.localeCompare(right.providerId) || left.version.localeCompare(right.version));
    if (providers.length === 0) throw new WorkflowCapabilityUnavailableError(providerVersion === undefined ? 'WORKFLOW_CONTEXT_PROVIDER_UNAVAILABLE' : 'WORKFLOW_CONTEXT_PROVIDER_VERSION_UNAVAILABLE');
    if (providers.length !== 1) throw new WorkflowCapabilityUnavailableError('WORKFLOW_CONTEXT_PROVIDER_AMBIGUOUS');
    return providers[0];
  }
}