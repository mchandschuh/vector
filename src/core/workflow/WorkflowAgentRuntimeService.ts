import type { WorkflowAgentRuntimeConfiguration, WorkflowAgentRuntimeSummary, ResolveWorkflowAgentRuntimeRequest, WorkflowProfileFacade } from './contracts.js';
import { normalizeWorkflowProfileAgentSettings } from './WorkflowProfileService.js';
import { WorkflowAgentRuntimeConfigurationError } from './errors.js';

/** Resolves profile-owned settings into an in-memory runner configuration. */
export class WorkflowAgentRuntimeService {
  constructor(private readonly profiles: Pick<WorkflowProfileFacade, 'getExact'>) {}

  async resolve(request: ResolveWorkflowAgentRuntimeRequest): Promise<WorkflowAgentRuntimeConfiguration> {
    if (!request.profileId.trim() || !request.roleId.trim() || !Number.isInteger(request.declarationVersion) || request.declarationVersion < 1) {
      throw new WorkflowAgentRuntimeConfigurationError('WORKFLOW_AGENT_RUNTIME_IDENTITY_INVALID', 'Runtime profile identity is incomplete.');
    }
    if (request.apiKey !== undefined && (typeof request.apiKey !== 'string' || !request.apiKey.trim())) {
      throw new WorkflowAgentRuntimeConfigurationError('WORKFLOW_AGENT_RUNTIME_CREDENTIAL_INVALID', 'An injected API key must be a non-empty string when provided.');
    }
    const profile = await this.profiles.getExact(request.profileId.trim(), request.declarationVersion);
    if (!profile || profile.lifecycle !== 'enabled') throw new WorkflowAgentRuntimeConfigurationError('WORKFLOW_AGENT_RUNTIME_PROFILE_UNAVAILABLE', 'The exact runtime profile is not enabled.');
    if (profile.roleId !== request.roleId.trim()) throw new WorkflowAgentRuntimeConfigurationError('WORKFLOW_AGENT_RUNTIME_ROLE_MISMATCH', 'The runtime role does not match the exact profile declaration.');
    let agentSettings;
    try { agentSettings = normalizeWorkflowProfileAgentSettings(profile.agentSettings); } catch { throw new WorkflowAgentRuntimeConfigurationError('WORKFLOW_AGENT_RUNTIME_SETTINGS_INVALID', 'The exact profile agent settings are malformed.'); }
    return Object.freeze({ profileId: profile.profileId, declarationVersion: profile.declarationVersion, roleId: profile.roleId, agentSettings, ...(request.apiKey !== undefined ? { apiKey: request.apiKey } : {}) });
  }

  summarize(configuration: WorkflowAgentRuntimeConfiguration): WorkflowAgentRuntimeSummary {
    const selected = configuration.agentSettings.modelChain[0];
    if (!selected) throw new WorkflowAgentRuntimeConfigurationError('WORKFLOW_AGENT_RUNTIME_SETTINGS_INVALID', 'Runtime agent settings contain no selectable model.');
    return Object.freeze({ profileId: configuration.profileId, declarationVersion: configuration.declarationVersion, roleId: configuration.roleId, providerId: selected.provider, modelId: selected.model, apiKeyConfigured: configuration.apiKey !== undefined });
  }
}