import { createHash } from 'node:crypto';
import type { WorkflowProfileDefinition } from './domainModule.js';
import type { RuntimeModuleIdentity } from './moduleIdentity.js';

const SECRET_KEY = /password|secret|token|api[_-]?key|credential|private[_-]?key|authorization|cookie/i;
const AUTHORITY_KEYS = ['canAnswerHumanQuestion', 'canApprove', 'canAccept', 'canExecute', 'canDispatch', 'canMutateWorkflow', 'canAccessStorage'] as const;

export function validateWorkflowProfileDefinitions(definitions: readonly WorkflowProfileDefinition[] | undefined, source: RuntimeModuleIdentity): void {
  const values = definitions ?? [];
  const ids = new Set<string>();
  for (const definition of values) {
    if (ids.has(definition.profileId)) throw new Error(`WORKFLOW_PROFILE_DUPLICATE_ID:${definition.profileId}`);
    ids.add(definition.profileId);
    if (definition.moduleId !== source.moduleId || definition.moduleVersion !== source.moduleVersion) throw new Error(`WORKFLOW_PROFILE_MODULE_IDENTITY_MISMATCH:${definition.profileId}`);
    if (!definition.profileId.trim() || !definition.roleId.trim() || !Number.isInteger(definition.declarationVersion) || definition.declarationVersion < 1 || !definition.outputContractId.trim()) throw new Error(`WORKFLOW_PROFILE_IDENTITY_INVALID:${definition.profileId}`);
    validateIds(definition.capabilityIds, 'capability', definition.profileId, true);
    validateIds(definition.allowedToolOperationIds, 'tool operation', definition.profileId, false);
    validateAgentSettings(definition.agentSettings, definition.profileId);
    validateObject(definition.runnerConstraints, `${definition.profileId}:runnerConstraints`);
    rejectSecrets(definition.agentSettings, `${definition.profileId}:agentSettings`);
    rejectSecrets(definition.runnerConstraints, `${definition.profileId}:runnerConstraints`);
    if (!definition.filesystemPosture.trim() || !definition.networkPosture.trim()) throw new Error(`WORKFLOW_PROFILE_POSTURE_INVALID:${definition.profileId}`);
    if (!/^sha256:[0-9a-f]{64}$/.test(definition.descriptorDigest) || definition.descriptorDigest !== digestWithoutDigest(definition)) throw new Error(`WORKFLOW_PROFILE_DIGEST_INVALID:${definition.profileId}`);
    validateAuthority(definition.deniedAuthority, definition.profileId);
    validateSuccessorPolicy(definition.successorPackagePolicy, definition.profileId);
  }
}

function validateAuthority(value: Readonly<Record<string, boolean>>, profileId: string): void {
  if (!value || typeof value !== 'object' || Array.isArray(value) || AUTHORITY_KEYS.some((key) => value[key] !== false) || Object.keys(value).some((key) => !AUTHORITY_KEYS.includes(key as typeof AUTHORITY_KEYS[number]))) throw new Error(`WORKFLOW_PROFILE_AUTHORITY_INVALID:${profileId}`);
}
function validateSuccessorPolicy(value: WorkflowProfileDefinition['successorPackagePolicy'], profileId: string): void {
  if (!value || !Array.isArray(value.predecessorLogicalTypes) || !value.predecessorLogicalTypes.length || !Array.isArray(value.successorLogicalTypes) || !value.successorLogicalTypes.length || !Array.isArray(value.requiredExactReferences) || !value.requiredExactReferences.length || !Array.isArray(value.dispositions) || !value.dispositions.length || value.humanAnswerRequired !== true || value.silentRetargetAllowed !== false || [...value.predecessorLogicalTypes, ...value.successorLogicalTypes, ...value.requiredExactReferences, ...value.dispositions].some((entry) => typeof entry !== 'string' || !entry.trim())) throw new Error(`WORKFLOW_PROFILE_SUCCESSOR_POLICY_INVALID:${profileId}`);
}
function validateIds(values: readonly string[], label: string, profileId: string, required: boolean): void { if (!Array.isArray(values) || (required && values.length === 0) || new Set(values).size !== values.length || values.some((value) => typeof value !== 'string' || !value.trim())) throw new Error(`WORKFLOW_PROFILE_${label.toUpperCase().replaceAll(' ', '_')}_INVALID:${profileId}`); }
function validateObject(value: unknown, path: string): void { if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`WORKFLOW_PROFILE_CONSTRAINTS_INVALID:${path}`); }
function validateAgentSettings(value: unknown, profileId: string): void {
  validateObject(value, `${profileId}:agentSettings`);
  const settings = value as { systemPrompt?: unknown; modelChain?: unknown };
  if (typeof settings.systemPrompt !== 'string' || !settings.systemPrompt.trim() || /\$\{|\{\{/.test(settings.systemPrompt)) throw new Error(`WORKFLOW_PROFILE_AGENT_SETTINGS_INVALID:${profileId}`);
  if (!Array.isArray(settings.modelChain) || settings.modelChain.length === 0 || settings.modelChain.some((selection) => !selection || typeof selection !== 'object' || Array.isArray(selection) || typeof (selection as { provider?: unknown }).provider !== 'string' || !(selection as { provider: string }).provider.trim() || typeof (selection as { model?: unknown }).model !== 'string' || !(selection as { model: string }).model.trim())) throw new Error(`WORKFLOW_PROFILE_AGENT_SETTINGS_INVALID:${profileId}`);
}
function rejectSecrets(value: unknown, path: string): void { if (Array.isArray(value)) return value.forEach((item, index) => rejectSecrets(item, `${path}[${index}]`)); if (!value || typeof value !== 'object') return; for (const [key, child] of Object.entries(value)) { if (SECRET_KEY.test(key)) throw new Error(`WORKFLOW_PROFILE_SECRET_FIELD:${path}.${key}`); rejectSecrets(child, `${path}.${key}`); } }
function digestWithoutDigest(definition: WorkflowProfileDefinition): string { const { descriptorDigest: _descriptorDigest, ...value } = definition; return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value: unknown): string { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`; }