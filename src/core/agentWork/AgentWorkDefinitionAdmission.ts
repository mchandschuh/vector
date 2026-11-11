import { createHash } from 'node:crypto';
import type { AgentWorkDefinitionContribution, AgentWorkDefinitionDescriptor, AgentWorkAdmissionGeneration, AgentWorkAdmissionModule, AgentWorkAdmissionRegistry, AdmittedAgentWorkDefinition, AgentWorkLocalComponent, AgentWorkReadinessProviderBody, AgentWorkTargetProviderBody } from './contracts.js';
import type { WorkflowReadinessProvider, WorkflowTargetProvider } from '../workflow/contracts.js';
import type { LoadedModule } from '../modules/moduleLoader.js';
import { SchemaValidator } from '../schemas/SchemaValidator.js';

const DIGEST = /^sha256:[0-9a-f]{64}$/;
const EVENTS = new Set(['record-created', 'record-version-created']);
const RELATIONSHIP_EVENTS = new Set(['relationship-created', 'relationship-retired']);
const OUTCOMES = new Set(['proposal', 'finding', 'recommendation', 'question', 'blocked', 'no-op']);
const RECHECKS = new Set(['queue-admission', 'claim', 'context', 'materialization']);
const MIME_TYPE = /^[a-z][a-z0-9!#$&^_.+-]*\/[a-z0-9!#$&^_.+-]+$/u;
const FORBIDDEN_FILE_NAME = /^(?:\.env(?:\..*)?|credentials|secrets)$/iu;

export class AgentWorkDefinitionAdmission implements AgentWorkAdmissionRegistry {
  private current: AgentWorkAdmissionGeneration = Object.freeze({ generation: 0, definitions: Object.freeze([]), targetProviders: Object.freeze([]), readinessProviders: Object.freeze([]) });

  get generation(): AgentWorkAdmissionGeneration { return this.current; }

  admit(module: AgentWorkAdmissionModule): AgentWorkAdmissionGeneration {
    validateModule(module);
    const directTargetKeys = providerKeys(module.directTargetProviders, 'target');
    const directReadinessKeys = providerKeys(module.directReadinessProviders, 'readiness');
    const staged = module.definitions.map((contribution) => normalize(module, contribution, directTargetKeys, directReadinessKeys));
    validateProviderPublication(this.current, module, staged);
    const targetProviders = [...this.current.targetProviders, ...module.directTargetProviders];
    const readinessProviders = [...this.current.readinessProviders, ...module.directReadinessProviders];
    for (const item of staged) {
      const contribution = module.definitions.find((candidate) => candidate.definition.definitionId === item.descriptor.definitionId && candidate.definition.definitionVersion === item.descriptor.definitionVersion)!;
      if (contribution.workflow.targetProvider.kind === 'definition-local') targetProviders.push(adaptLocalTargetProvider({ providerId: item.descriptor.workflow.providerId, providerVersion: item.descriptor.workflow.providerVersion }, contribution.workflow.targetProvider.component.implementation));
      if (contribution.workflow.readinessProvider.kind === 'definition-local') readinessProviders.push(adaptLocalReadinessProvider({ providerId: item.descriptor.workflow.providerId, providerVersion: item.descriptor.workflow.providerVersion }, contribution.workflow.readinessProvider.component.implementation));
    }
    const identities = new Set<string>();
    for (const item of staged) {
      const key = `${item.descriptor.definitionId}:${item.descriptor.definitionVersion}`;
      if (identities.has(key) || this.current.definitions.some((existing) => `${existing.descriptor.definitionId}:${existing.descriptor.definitionVersion}` === key)) throw invalid('AGENT_WORK_DEFINITION_IDENTITY_COLLISION', item.descriptor.definitionId);
      identities.add(key);
    }
    const next = Object.freeze({ generation: this.current.generation + 1, definitions: Object.freeze([...this.current.definitions, ...staged]), targetProviders: Object.freeze(targetProviders), readinessProviders: Object.freeze(readinessProviders) });
    this.current = next;
    return next;
  }

  resolve(definitionId: string, definitionVersion: string): AdmittedAgentWorkDefinition {
    const found = this.current.definitions.find((entry) => entry.descriptor.definitionId === definitionId && entry.descriptor.definitionVersion === definitionVersion);
    if (!found) throw invalid('AGENT_WORK_DEFINITION_UNAVAILABLE', definitionId);
    return found;
  }
}

function validateProviderPublication(current: AgentWorkAdmissionGeneration, module: AgentWorkAdmissionModule, staged: readonly AdmittedAgentWorkDefinition[]): void {
  const activeDefinitions = [...current.definitions, ...staged];
  const definitionProviderKeys = new Set<string>();
  for (const definition of activeDefinitions.filter((item) => item.descriptor.workflow.targetProvider.kind === 'definition-local' || item.descriptor.workflow.readinessProvider.kind === 'definition-local')) {
    const key = `${definition.descriptor.workflow.providerId}@${definition.descriptor.workflow.providerVersion}`;
    if (definitionProviderKeys.has(key)) throw invalid('AGENT_WORK_PROVIDER_IDENTITY_COLLISION', definition.descriptor.definitionId);
    definitionProviderKeys.add(key);
  }
  const currentTargetKeys = new Set(current.targetProviders.map((provider) => `${provider.providerId}@${provider.version}`));
  const currentReadinessKeys = new Set(current.readinessProviders.map((provider) => `${provider.providerId}@${provider.version}`));
  for (const provider of module.directTargetProviders) if (currentTargetKeys.has(`${provider.providerId}@${provider.version}`)) throw invalid('AGENT_WORK_TARGET_PROVIDER_COLLISION', provider.providerId);
  for (const provider of module.directReadinessProviders) if (currentReadinessKeys.has(`${provider.providerId}@${provider.version}`)) throw invalid('AGENT_WORK_READINESS_PROVIDER_COLLISION', provider.providerId);
}

export function normalizeAgentWorkDefinition(module: AgentWorkAdmissionModule, contribution: AgentWorkDefinitionContribution): AdmittedAgentWorkDefinition {
  return normalize(module, contribution, providerKeys(module.directTargetProviders, 'target'), providerKeys(module.directReadinessProviders, 'readiness'));
}

export function admissionModuleFromLoadedModule(loaded: LoadedModule): AgentWorkAdmissionModule {
  if (!loaded.source.sourceIntegrity || !DIGEST.test(loaded.source.sourceIntegrity)) throw invalid('AGENT_WORK_SOURCE_INTEGRITY_REQUIRED', loaded.module.id);
  const profiles = loaded.module.workflowProfileDefinitions ?? [];
  return {
    moduleId: loaded.module.id,
    moduleVersion: loaded.module.version,
    sourceIntegrity: loaded.source.sourceIntegrity as `sha256:${string}`,
    definitions: loaded.module.agentWorkDefinitions ?? [],
    directTargetProviders: loaded.module.workflowTargetProviders ?? [],
    directReadinessProviders: loaded.module.workflowReadinessProviders ?? [],
    availableProfileKeys: profiles.length > 0 ? new Set(profiles.map((profile) => `${profile.profileId}:${profile.declarationVersion}`)) : undefined,
    allowedToolOperationIds: profiles.length > 0 ? new Set(profiles.flatMap((profile) => profile.allowedToolOperationIds)) : undefined,
  };
}

function normalize(module: AgentWorkAdmissionModule, contribution: AgentWorkDefinitionContribution, directTargetKeys = new Set<string>(), directReadinessKeys = new Set<string>()): AdmittedAgentWorkDefinition {
  const definition = contribution.definition;
  if (!nonEmpty(definition.definitionId) || !nonEmpty(definition.definitionVersion)) throw invalid('AGENT_WORK_DEFINITION_IDENTITY_INVALID', definition.definitionId);
  if (!nonEmpty(contribution.workflow.providerId) || !nonEmpty(contribution.workflow.providerVersion)) throw invalid('AGENT_WORK_PROVIDER_IDENTITY_INVALID', contribution.workflow.providerId);
  if (definition.modelSelection.mode !== 'profile-primary' || definition.modelSelection.modelIndex !== 0) throw invalid('AGENT_WORK_UNSUPPORTED_MODEL_SELECTION', definition.definitionId);
  if (definition.targets.requireExactVersion !== true || definition.output.materializationMode !== 'final-output-only') throw invalid('AGENT_WORK_UNSUPPORTED_POLICY', definition.definitionId);
  if (!Array.isArray(definition.triggers.recordEvents) || definition.triggers.recordEvents.some((event) => !EVENTS.has(event)) || !Array.isArray(definition.triggers.relationshipEvents) || definition.triggers.relationshipEvents.some((event) => !RELATIONSHIP_EVENTS.has(event))) throw invalid('AGENT_WORK_TRIGGER_POLICY_INVALID', definition.definitionId);
  if (!Array.isArray(definition.output.allowedOutcomeKinds) || definition.output.allowedOutcomeKinds.length === 0 || definition.output.allowedOutcomeKinds.some((kind) => !OUTCOMES.has(kind))) throw invalid('AGENT_WORK_OUTPUT_CONTRACT_INVALID', definition.definitionId);
  if (!Array.isArray(definition.freshness.recheckAt) || definition.freshness.recheckAt.some((value) => !RECHECKS.has(value))) throw invalid('AGENT_WORK_FRESHNESS_POLICY_INVALID', definition.definitionId);
  validateBounds(definition.bounds, definition.definitionId);
  validatePolicies(definition, definition.definitionId);
  const components = new Map<string, unknown>();
  const add = (component: AgentWorkLocalComponent<unknown> | undefined, required = true): string | undefined => {
    if (!component && required) throw invalid('AGENT_WORK_COMPONENT_MISSING', definition.definitionId);
    if (!component) return undefined;
    if (!nonEmpty(component.componentId) || !component.componentId.startsWith(`${module.moduleId}.`) || typeof component.implementation !== 'function') throw invalid('AGENT_WORK_COMPONENT_INVALID', component.componentId);
    if (components.has(component.componentId)) throw invalid('AGENT_WORK_COMPONENT_COLLISION', component.componentId);
    components.set(component.componentId, component.implementation);
    return component.componentId;
  };
  const context = add(contribution.context)!;
  const systemPrompt = add(contribution.systemPrompt)!;
  const prompt = add(contribution.prompt)!;
  const targetDiscovery = add(contribution.targetDiscovery, false);
  const validate = add(contribution.validate, false);
  const materialization = add(contribution.materialize, false);
  const questionRoute = add(contribution.questionRoute, false);
  if (definition.questionRoute && (!questionRoute || definition.questionRoute.materializerId !== contribution.materialize?.componentId)) throw invalid('AGENT_WORK_QUESTION_ROUTE_INVALID', definition.definitionId);
  const targetProvider = bindTarget(contribution, components, directTargetKeys, module.moduleId);
  const readinessProvider = bindReadiness(contribution, components, directReadinessKeys, module.moduleId);
  if (module.availableProfileKeys && !module.availableProfileKeys.has(`${definition.profile.profileId}:${definition.profile.declarationVersion}`)) throw invalid('AGENT_WORK_PROFILE_UNAVAILABLE', definition.definitionId);
  if (module.allowedToolOperationIds && definition.toolOperationIds.some((operationId) => !module.allowedToolOperationIds!.has(operationId))) throw invalid('AGENT_WORK_TOOL_NOT_PERMITTED', definition.definitionId);
  const descriptorWithoutDigest = {
    definitionApiVersion: 7 as const,
    definitionId: definition.definitionId,
    definitionVersion: definition.definitionVersion,
    moduleRelease: { moduleId: module.moduleId, moduleVersion: module.moduleVersion, sourceIntegrity: module.sourceIntegrity, releaseAvailability: 'resident-until-drained' as const },
    workflow: { providerId: contribution.workflow.providerId, providerVersion: contribution.workflow.providerVersion, targetProvider, readinessProvider },
    profile: definition.profile, modelSelection: definition.modelSelection, triggers: definition.triggers, targets: definition.targets, graphAccess: definition.graphAccess, bounds: definition.bounds,
    targetDiscovery: targetDiscovery ? { componentId: targetDiscovery } : undefined,
    context: { componentId: context }, prompts: { systemPromptComponentId: systemPrompt, promptComponentId: prompt }, toolOperationIds: definition.toolOperationIds,
    workspace: definition.workspace, freshness: definition.freshness, scheduling: definition.scheduling, output: definition.output,
    completion: normalizeCompletion(definition.completion, definition.bounds, definition.definitionId),
    validation: validate ? { componentId: validate } : undefined, materialization: materialization ? { componentId: materialization } : undefined,
    questionRoute: definition.questionRoute, loopControl: definition.loopControl ?? { requireMaterialDiscoveryChangeForSelfReevaluation: true as const },
  };
  const descriptor = Object.freeze({ ...descriptorWithoutDigest, descriptorDigest: digest(descriptorWithoutDigest) }) as AgentWorkDefinitionDescriptor;
  return Object.freeze({ descriptor, components: new Map(components) });
}

function bindTarget(contribution: AgentWorkDefinitionContribution, components: Map<string, unknown>, directKeys: ReadonlySet<string>, moduleId: string): AgentWorkDefinitionDescriptor['workflow']['targetProvider'] {
  if (contribution.workflow.targetProvider.kind === 'existing-provider') {
    if (!directKeys.has(`${contribution.workflow.providerId}@${contribution.workflow.providerVersion}`)) throw invalid('AGENT_WORK_TARGET_PROVIDER_UNAVAILABLE', contribution.workflow.providerId);
    return Object.freeze({ kind: 'existing-provider' });
  }
  const component = contribution.workflow.targetProvider.component;
  addProviderComponent(components, component, contribution.workflow.providerId, contribution.workflow.providerVersion, directKeys, 'target', moduleId);
  return Object.freeze({ kind: 'definition-local', componentId: component.componentId });
}
function bindReadiness(contribution: AgentWorkDefinitionContribution, components: Map<string, unknown>, directKeys: ReadonlySet<string>, moduleId: string): AgentWorkDefinitionDescriptor['workflow']['readinessProvider'] {
  if (contribution.workflow.readinessProvider.kind === 'existing-provider') {
    if (!directKeys.has(`${contribution.workflow.providerId}@${contribution.workflow.providerVersion}`)) throw invalid('AGENT_WORK_READINESS_PROVIDER_UNAVAILABLE', contribution.workflow.providerId);
    return Object.freeze({ kind: 'existing-provider' });
  }
  const component = contribution.workflow.readinessProvider.component;
  addProviderComponent(components, component, contribution.workflow.providerId, contribution.workflow.providerVersion, directKeys, 'readiness', moduleId);
  return Object.freeze({ kind: 'definition-local', componentId: component.componentId });
}
function addProviderComponent(components: Map<string, unknown>, component: AgentWorkLocalComponent<unknown>, providerId: string, providerVersion: string, directKeys: ReadonlySet<string>, kind: string, moduleId: string): void {
  if (!nonEmpty(component.componentId) || !component.componentId.startsWith(`${moduleId}.`) || !component.implementation || typeof component.implementation !== 'object') throw invalid('AGENT_WORK_PROVIDER_BODY_INVALID', providerId);
  if (directKeys.has(`${providerId}@${providerVersion}`)) throw invalid(`AGENT_WORK_${kind.toUpperCase()}_PROVIDER_COLLISION`, providerId);
  if (components.has(component.componentId)) throw invalid('AGENT_WORK_COMPONENT_COLLISION', component.componentId);
  components.set(component.componentId, component.implementation);
}
function providerKeys(providers: readonly ({ readonly providerId: string; readonly version: string })[], kind: string): Set<string> {
  const keys = new Set<string>();
  for (const provider of providers) {
    if (!nonEmpty(provider.providerId) || !nonEmpty(provider.version)) throw invalid(`AGENT_WORK_${kind.toUpperCase()}_PROVIDER_IDENTITY_INVALID`, provider.providerId);
    const key = `${provider.providerId}@${provider.version}`;
    if (keys.has(key)) throw invalid(`AGENT_WORK_${kind.toUpperCase()}_PROVIDER_COLLISION`, provider.providerId);
    keys.add(key);
  }
  return keys;
}
function validateModule(module: AgentWorkAdmissionModule): void { if (!nonEmpty(module.moduleId) || !nonEmpty(module.moduleVersion) || !DIGEST.test(module.sourceIntegrity) || !Array.isArray(module.definitions)) throw invalid('AGENT_WORK_MODULE_IDENTITY_INVALID', module.moduleId); }
function validateBounds(bounds: AgentWorkDefinitionContribution['definition']['bounds'], id: string): void { if (!bounds || Object.entries(bounds).some(([key, value]) => !Number.isInteger(value) || value < (key === 'maxToolCount' ? 0 : 1))) throw invalid('AGENT_WORK_BOUNDS_INVALID', id); }
function validatePolicies(definition: AgentWorkDefinitionContribution['definition'], id: string): void { if (!Array.isArray(definition.toolOperationIds) || new Set(definition.toolOperationIds).size !== definition.toolOperationIds.length || definition.toolOperationIds.some((value) => !nonEmpty(value)) || !Array.isArray(definition.targets.logicalTypes) || !Array.isArray(definition.graphAccess.exactLogicalTypes) || definition.graphAccess.maxTraversalDepth > 1 || !nonEmpty(definition.output.outputContractId) || !definition.output.resultSchema || !nonEmpty(definition.scheduling.priorityClass) || !nonEmpty(definition.workspace.mode) || !nonEmpty(definition.freshness.mode)) throw invalid('AGENT_WORK_DEFINITION_POLICY_INVALID', id); }
function normalizeCompletion(completion: AgentWorkDefinitionContribution['definition']['completion'], bounds: AgentWorkDefinitionContribution['definition']['bounds'], id: string): AgentWorkDefinitionDescriptor['completion'] {
  if (completion === undefined) return undefined;
  if (!Number.isInteger(completion.maxFileBytes) || completion.maxFileBytes < 1 || !Number.isInteger(completion.maxTotalFileBytes) || completion.maxTotalFileBytes < completion.maxFileBytes || completion.maxTotalFileBytes > bounds.maxContextBytes) throw invalid('AGENT_WORK_COMPLETION_FILE_BOUNDS_INVALID', id);
  if (!Array.isArray(completion.referenceFiles) || completion.referenceFiles.length > bounds.maxContextRefs || new Set(completion.referenceFiles.map((file) => file.path)).size !== completion.referenceFiles.length) throw invalid('AGENT_WORK_COMPLETION_FILES_INVALID', id);
  if (completion.taskSchema !== undefined) {
    if (!isRecord(completion.taskSchema)) throw invalid('AGENT_WORK_COMPLETION_TASK_SCHEMA_INVALID', id);
    try { new SchemaValidator().assertCompilable(completion.taskSchema); } catch { throw invalid('AGENT_WORK_COMPLETION_TASK_SCHEMA_INVALID', id); }
  }
  const files = completion.referenceFiles.map((file) => {
    if (!nonEmpty(file.name) || file.name.length > 256 || !safeRelativePath(file.path) || !nonEmpty(file.purpose) || file.purpose.length > 2_000 || !MIME_TYPE.test(file.type) || (file.encoding !== undefined && file.encoding !== 'utf8' && file.encoding !== 'base64')) throw invalid('AGENT_WORK_COMPLETION_FILE_DECLARATION_INVALID', id);
    return Object.freeze({ ...file });
  });
  return Object.freeze({
    ...(completion.taskSchema ? { taskSchema: deepFreeze(completion.taskSchema) } : {}),
    referenceFiles: Object.freeze(files),
    maxFileBytes: completion.maxFileBytes,
    maxTotalFileBytes: completion.maxTotalFileBytes,
  });
}
function safeRelativePath(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !value.startsWith('/') && !value.startsWith('\\') && !/^[A-Za-z]:[\\/]/u.test(value) && !value.split(/[\\/]/u).some((segment) => segment === '..' || FORBIDDEN_FILE_NAME.test(segment));
}
function isRecord(value: unknown): value is Record<string, unknown> { return Boolean(value && typeof value === 'object' && !Array.isArray(value)); }
function deepFreeze<T>(value: T): T { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child); } return value; }
function nonEmpty(value: unknown): value is string { return typeof value === 'string' && value.trim().length > 0; }
function digest(value: unknown): `sha256:${string}` { return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function canonical(value: unknown): string { if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value); if (typeof value === 'number') { if (!Number.isFinite(value)) throw invalid('AGENT_WORK_DESCRIPTOR_NON_FINITE_NUMBER'); return JSON.stringify(value); } if (typeof value === 'bigint') throw invalid('AGENT_WORK_DESCRIPTOR_EXECUTABLE_VALUE'); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; if (typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>).filter(([, child]) => child !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`; throw invalid('AGENT_WORK_DESCRIPTOR_EXECUTABLE_VALUE'); }
function invalid(reason: string, definitionId?: string): Error { return new Error(`${reason}${definitionId ? `:${definitionId}` : ''}`); }

export function adaptLocalTargetProvider(identity: { providerId: string; providerVersion: string }, body: AgentWorkTargetProviderBody): WorkflowTargetProvider { return Object.freeze({ providerId: identity.providerId, version: identity.providerVersion, resolveTarget: body.resolveTarget }); }
export function adaptLocalReadinessProvider(identity: { providerId: string; providerVersion: string }, body: AgentWorkReadinessProviderBody): WorkflowReadinessProvider { return Object.freeze({ providerId: identity.providerId, version: identity.providerVersion, evaluateReadiness: body.evaluateReadiness, findDirtyTargets: body.findDirtyTargets }); }