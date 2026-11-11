import { createHash } from 'node:crypto';
import { WORKFLOW_PROFILE_AGENT_IDENTIFIER_MAX_LENGTH, WORKFLOW_PROFILE_SYSTEM_PROMPT_MAX_LENGTH } from './contracts.js';
import type { DeclareWorkflowProfileRequest, WorkflowProfileAgentSettings, WorkflowProfileDeclaration, WorkflowProfileFacade, WorkflowProfileLifecycleRequest, WorkflowProfileModelSelection, WorkflowProfileReceipt, WorkflowProfileRepository } from './contracts.js';
import { WorkflowProfileContractError } from './errors.js';

const SECRET_KEY = /password|secret|token|api[_-]?key|credential|private[_-]?key|connection|string|authorization|cookie|header/i;

/** Core façade for immutable generic execution-profile policy metadata. */
export class WorkflowProfileService implements WorkflowProfileFacade {
  constructor(private readonly repository: WorkflowProfileRepository) {}

  async declare(request: DeclareWorkflowProfileRequest): Promise<WorkflowProfileReceipt> {
    const normalized = normalize(request);
    const descriptorDigest = `sha256:${sha256(canonicalJson(descriptor(normalized)))}` as `sha256:${string}`;
    return this.repository.declare({ ...normalized, descriptorDigest });
  }

  getExact(profileId: string, declarationVersion: number): Promise<WorkflowProfileDeclaration | null> {
    validateLookup(profileId, declarationVersion);
    return this.repository.getExact(profileId, declarationVersion);
  }

  getEnabled(profileId: string): Promise<WorkflowProfileDeclaration | null> {
    if (!profileId.trim()) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_ID_INVALID', 'Profile ID is required.');
    return this.repository.getEnabled(profileId.trim());
  }

  disable(request: WorkflowProfileLifecycleRequest): Promise<WorkflowProfileDeclaration> {
    validateLookup(request.profileId, request.declarationVersion);
    if (!request.sourceAuthority.trim() || !request.sourceIdempotencyKey.trim()) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_SOURCE_INVALID', 'Lifecycle source authority and idempotency key are required.');
    return this.repository.disable({ ...request, profileId: request.profileId.trim(), sourceAuthority: request.sourceAuthority.trim(), sourceIdempotencyKey: request.sourceIdempotencyKey.trim() });
  }
}

function normalize(request: DeclareWorkflowProfileRequest): DeclareWorkflowProfileRequest {
  const strings = ['profileId', 'roleId', 'filesystemPosture', 'networkPosture', 'outputContractId', 'moduleId', 'moduleVersion', 'sourceAuthority', 'sourceIdempotencyKey'] as const;
  for (const key of strings) if (typeof request[key] !== 'string' || !request[key].trim()) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_FIELD_INVALID', `${key} is required.`);
  if (!Number.isInteger(request.declarationVersion) || request.declarationVersion < 1) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_VERSION_INVALID', 'Profile declaration version must be a positive integer.');
  if (!Array.isArray(request.capabilityIds) || request.capabilityIds.length === 0) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_CAPABILITIES_INVALID', 'At least one capability ID is required.');
  const capabilityIds = sortedUnique(request.capabilityIds, 'capability');
  const allowedToolOperationIds = sortedUnique(request.allowedToolOperationIds ?? [], 'tool operation');
  const agentSettings = normalizeWorkflowProfileAgentSettings(request.agentSettings);
  if (!request.runnerConstraints || typeof request.runnerConstraints !== 'object' || Array.isArray(request.runnerConstraints)) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_CONSTRAINTS_INVALID', 'Runner constraints must be an object.');
  rejectSecrets(request.runnerConstraints, 'runnerConstraints');
  const lifecycle = request.lifecycle ?? 'enabled';
  if (!['enabled', 'disabled', 'superseded'].includes(lifecycle)) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_LIFECYCLE_INVALID', 'Profile lifecycle is invalid.');
  if (request.supersedesVersion !== undefined && (!Number.isInteger(request.supersedesVersion) || request.supersedesVersion < 1 || request.supersedesVersion >= request.declarationVersion)) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_SUPERSESSION_INVALID', 'Superseded version must be a positive version lower than the new declaration.');
  if (request.instructionArtifact) {
    if (!request.instructionArtifact.id.trim() || !request.instructionArtifact.version.trim()) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_INSTRUCTION_INVALID', 'Instruction artifact identity is incomplete.');
    if (request.instructionArtifact.digest && !/^sha256:[0-9a-f]{64}$/.test(request.instructionArtifact.digest)) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_INSTRUCTION_INVALID', 'Instruction artifact digest is invalid.');
  }
  return { ...request, profileId: request.profileId.trim(), roleId: request.roleId.trim(), capabilityIds, allowedToolOperationIds, filesystemPosture: request.filesystemPosture.trim(), networkPosture: request.networkPosture.trim(), outputContractId: request.outputContractId.trim(), moduleId: request.moduleId.trim(), moduleVersion: request.moduleVersion.trim(), sourceAuthority: request.sourceAuthority.trim(), sourceIdempotencyKey: request.sourceIdempotencyKey.trim(), lifecycle, agentSettings, runnerConstraints: structuredClone(request.runnerConstraints) };
}
function descriptor(request: DeclareWorkflowProfileRequest): unknown { const { sourceAuthority: _sourceAuthority, sourceIdempotencyKey: _sourceIdempotencyKey, lifecycle: _lifecycle, supersedesVersion: _supersedesVersion, ...value } = request; return value; }
function sortedUnique(values: readonly string[], label: string): readonly string[] { if (values.some((value) => typeof value !== 'string' || !value.trim())) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_IDENTIFIERS_INVALID', `${label} IDs must be non-empty strings.`); const normalized = values.map((value) => value.trim()); if (new Set(normalized).size !== normalized.length) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_IDENTIFIERS_DUPLICATE', `${label} IDs must not be duplicated.`); return Object.freeze([...normalized].sort((left, right) => left.localeCompare(right))); }
function rejectSecrets(value: unknown, path: string): void { if (Array.isArray(value)) return value.forEach((item, index) => rejectSecrets(item, `${path}[${index}]`)); if (!value || typeof value !== 'object') return; for (const [key, child] of Object.entries(value)) { if (SECRET_KEY.test(key)) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_SECRET_FIELD', `Secret-like profile field '${path}.${key}' is prohibited.`); rejectSecrets(child, `${path}.${key}`); } }
export function normalizeWorkflowProfileAgentSettings(value: unknown): WorkflowProfileAgentSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_AGENT_SETTINGS_INVALID', 'Agent settings must be a JSON object.');
  validateJsonValue(value, 'agentSettings');
  rejectSecrets(value, 'agentSettings');
  const source = value as Record<string, unknown>;
  if (typeof source.systemPrompt !== 'string') throw new WorkflowProfileContractError('WORKFLOW_PROFILE_SYSTEM_PROMPT_INVALID', 'Agent settings systemPrompt must be a string.');
  const systemPrompt = source.systemPrompt.trim();
  if (!systemPrompt) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_SYSTEM_PROMPT_INVALID', 'Agent settings systemPrompt must be non-empty.');
  if (systemPrompt.length > WORKFLOW_PROFILE_SYSTEM_PROMPT_MAX_LENGTH) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_SYSTEM_PROMPT_TOO_LONG', `Agent settings systemPrompt must not exceed ${WORKFLOW_PROFILE_SYSTEM_PROMPT_MAX_LENGTH} characters.`);
  if (/\$\{|\{\{/.test(systemPrompt)) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_SYSTEM_PROMPT_TEMPLATE', 'Agent settings systemPrompt must be literal profile data without template syntax.');
  if (!Array.isArray(source.modelChain) || source.modelChain.length === 0) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_MODEL_CHAIN_INVALID', 'Agent settings modelChain must be a non-empty array.');
  const modelChain = source.modelChain.map((selection, index) => normalizeModelSelection(selection, index));
  const normalized = structuredClone(source) as Record<string, unknown>;
  normalized.systemPrompt = systemPrompt;
  normalized.modelChain = modelChain;
  return deepFreeze(normalized) as unknown as WorkflowProfileAgentSettings;
}
function normalizeModelSelection(value: unknown, index: number): WorkflowProfileModelSelection {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_MODEL_SELECTION_INVALID', `Agent settings modelChain[${index}] must be an object.`);
  const selection = value as Record<string, unknown>;
  const provider = normalizeAgentIdentifier(selection.provider, `modelChain[${index}].provider`);
  const model = normalizeAgentIdentifier(selection.model, `modelChain[${index}].model`);
  const normalized = structuredClone(selection) as Record<string, unknown>;
  normalized.provider = provider;
  normalized.model = model;
  return deepFreeze(normalized) as unknown as WorkflowProfileModelSelection;
}
function normalizeAgentIdentifier(value: unknown, path: string): string {
  if (typeof value !== 'string') throw new WorkflowProfileContractError('WORKFLOW_PROFILE_MODEL_SELECTION_INVALID', `Agent settings ${path} must be a string.`);
  const normalized = value.trim();
  if (!normalized || normalized.length > WORKFLOW_PROFILE_AGENT_IDENTIFIER_MAX_LENGTH || /\s/.test(normalized)) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_MODEL_SELECTION_INVALID', `Agent settings ${path} must be a bounded non-empty identifier without whitespace.`);
  return normalized;
}
function validateJsonValue(value: unknown, path: string): void {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_AGENT_SETTINGS_INVALID', `Profile JSON value at ${path} must be finite.`);
    return;
  }
  if (Array.isArray(value)) return value.forEach((item, index) => validateJsonValue(item, `${path}[${index}]`));
  if (typeof value === 'object') return Object.entries(value).forEach(([key, child]) => validateJsonValue(child, `${path}.${key}`));
  throw new WorkflowProfileContractError('WORKFLOW_PROFILE_AGENT_SETTINGS_INVALID', `Profile value at ${path} must be JSON-compatible.`);
}
function deepFreeze<T>(value: T): T { if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value; Object.freeze(value); for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child); return value; }
function validateLookup(profileId: string, declarationVersion: number): void { if (!profileId.trim()) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_ID_INVALID', 'Profile ID is required.'); if (!Number.isInteger(declarationVersion) || declarationVersion < 1) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_VERSION_INVALID', 'Profile declaration version must be a positive integer.'); }
function sha256(value: string): string { return createHash('sha256').update(value).digest('hex'); }
function canonicalJson(value: unknown): string { if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value); if (typeof value === 'number') { if (!Number.isFinite(value)) throw new WorkflowProfileContractError('WORKFLOW_PROFILE_CONSTRAINTS_INVALID', 'Profile descriptor contains a non-finite number.'); return JSON.stringify(value); } if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; if (typeof value === 'object') return `{${Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; throw new WorkflowProfileContractError('WORKFLOW_PROFILE_CONSTRAINTS_INVALID', 'Profile descriptor must contain JSON-compatible values.'); }
