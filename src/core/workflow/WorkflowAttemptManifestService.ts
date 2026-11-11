import { createHash, randomUUID } from 'node:crypto';
import type { WorkflowRunnerClaimReceipt } from './WorkflowRunnerControlService.js';
import type { WorkflowContextBundle, WorkflowContextCompilationStatus, WorkflowLeaseCapability, WorkflowTarget } from './contracts.js';
import { WorkflowTargetContractError } from './errors.js';
import type { AgentToolDefinition, AgentToolDocumentation } from '../modules/domainModule.js';

export interface WorkflowToolManifestEntry { readonly operationId: string; readonly moduleId: string; readonly moduleVersion: string; readonly sourceIntegrity?: `sha256:${string}`; readonly profileId: string; readonly profileDeclarationVersion: number; readonly requiredCapabilityIds: readonly string[]; readonly descriptorDigest: `sha256:${string}`; readonly description: string; readonly documentation?: AgentToolDocumentation; readonly systemPromptFragment: string; readonly mutability: 'read-only' | 'mutating'; readonly requestSchemaVersion: string; readonly resultSchemaVersion: string; readonly requestSchemaTitle: string; readonly resultSchemaTitle: string; readonly requestSchema?: Readonly<Record<string, unknown>>; readonly resultSchema?: Readonly<Record<string, unknown>>; readonly requestSchemaDigest?: `sha256:${string}`; readonly resultSchemaDigest?: `sha256:${string}`; readonly maxInputBytes: number; readonly maxOutputBytes: number; }
export type WorkflowManifestLease = Omit<WorkflowLeaseCapability, 'claimToken'>;
export interface WorkflowAttemptManifest {
  readonly manifestApiVersion: 1;
  readonly manifestId: string;
  readonly manifestDigest: `sha256:${string}`;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly correlationId: string;
  readonly sessionRequestId: string;
  readonly attemptId: string;
  readonly lease: WorkflowManifestLease;
  /** Host-only capability; deliberately non-enumerable and excluded from the manifest digest. */
  readonly hostCapability: WorkflowLeaseCapability;
  readonly workerInstance: string;
  readonly registrationGeneration: number;
  readonly registrationDigest: `sha256:${string}`;
  readonly profileId: string;
  readonly profileDeclarationVersion: number;
  readonly grantDigest: `sha256:${string}`;
  readonly target: WorkflowTarget;
  readonly context: { readonly status: WorkflowContextCompilationStatus; readonly bundleId?: string; readonly inputDigest?: `sha256:${string}`; readonly renderedPromptDigest?: `sha256:${string}`; readonly redactions: readonly string[]; readonly omissions: readonly string[] };
  readonly tools: readonly WorkflowToolManifestEntry[];
}
export interface AssembleWorkflowAttemptManifestRequest { readonly claim: WorkflowRunnerClaimReceipt; readonly registrationGeneration: number; readonly registrationDigest: `sha256:${string}`; readonly profileId: string; readonly profileDeclarationVersion: number; readonly grantDigest: `sha256:${string}`; readonly context: { readonly status: WorkflowContextCompilationStatus; readonly bundle?: WorkflowContextBundle; readonly redactions?: readonly string[]; readonly omissions?: readonly string[] }; readonly tools: readonly WorkflowToolManifestEntry[]; }

/** Projects only the exact selected descriptors into safe model-facing manifest DTOs. */
export function projectSelectedWorkflowToolManifestEntries(definitions: readonly AgentToolDefinition[], selectedOperationIds: ReadonlySet<string>): readonly WorkflowToolManifestEntry[] {
  const selected = definitions.filter((definition) => selectedOperationIds.has(definition.operationId));
  if (selected.length !== selectedOperationIds.size) throw new WorkflowTargetContractError('WORKFLOW_MANIFEST_TOOL_SELECTION_INVALID', 'Every selected tool operation must resolve to one trusted descriptor.');
  return Object.freeze(selected.sort((left, right) => left.operationId.localeCompare(right.operationId)).map((definition) => Object.freeze({
    operationId: definition.operationId, moduleId: definition.moduleId, moduleVersion: definition.moduleVersion, sourceIntegrity: definition.sourceIntegrity,
    profileId: definition.profileId, profileDeclarationVersion: definition.profileDeclarationVersion, requiredCapabilityIds: Object.freeze([...definition.requiredCapabilityIds]),
    descriptorDigest: definition.descriptorDigest, description: definition.description, documentation: definition.documentation ? Object.freeze({ ...definition.documentation, usages: Object.freeze([...definition.documentation.usages]), relatedOperationIds: Object.freeze([...definition.documentation.relatedOperationIds]) }) : undefined, systemPromptFragment: definition.systemPromptFragment, mutability: definition.mutability,
    requestSchemaVersion: '1', resultSchemaVersion: '1', requestSchemaTitle: String(definition.requestSchema.title), resultSchemaTitle: String(definition.resultSchema.title),
    requestSchema: definition.requestSchema, resultSchema: definition.resultSchema, requestSchemaDigest: digest(definition.requestSchema), resultSchemaDigest: digest(definition.resultSchema),
    maxInputBytes: definition.redactionPolicy.maxInputBytes, maxOutputBytes: definition.redactionPolicy.maxOutputBytes,
  })));
}

/** Binds only safe, attempt-scoped DTOs into an immutable manifest; no payload or executor is retained. */
export class WorkflowAttemptManifestService {
  assemble(request: AssembleWorkflowAttemptManifestRequest): WorkflowAttemptManifest {
    if (request.claim.attempt.attemptId !== request.claim.capability.attemptId || request.claim.attempt.workerInstance !== request.claim.capability.workerInstance) throw new WorkflowTargetContractError('WORKFLOW_MANIFEST_ATTEMPT_IDENTITY_INVALID', 'Manifest claim and lease identities must match.');
    if (!Number.isInteger(request.registrationGeneration) || request.registrationGeneration < 1 || !request.profileId.trim() || !Number.isInteger(request.profileDeclarationVersion) || request.profileDeclarationVersion < 1 || !/^sha256:[0-9a-f]{64}$/.test(request.registrationDigest) || !/^sha256:[0-9a-f]{64}$/.test(request.grantDigest)) throw new WorkflowTargetContractError('WORKFLOW_MANIFEST_PROVENANCE_INVALID', 'Manifest worker/profile/grant provenance is incomplete.');
    const target = request.claim.attempt.target;
    if (!target) throw new WorkflowTargetContractError('WORKFLOW_MANIFEST_TARGET_MISSING', 'Manifest claim must include the exact target DTO.');
    const expiresAt = request.claim.capability.expiresAt;
    if (!Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= Date.now()) throw new WorkflowTargetContractError('WORKFLOW_MANIFEST_EXPIRED', 'Manifest claim lease is expired.');
    const tools = request.tools.slice().sort((left, right) => left.operationId.localeCompare(right.operationId)).map((tool) => Object.freeze({ ...tool }));
    const safe = Object.freeze({ status: request.context.status, ...(request.context.bundle ? { bundleId: request.context.bundle.bundleId, inputDigest: request.context.bundle.inputDigest, renderedPromptDigest: request.context.bundle.renderedPromptDigest } : {}), redactions: Object.freeze(request.context.redactions ?? request.context.bundle?.redactions.map((redaction) => redaction.reasonCode) ?? []), omissions: Object.freeze(request.context.omissions ?? request.context.bundle?.omissions.map((omission) => omission.reasonCode) ?? []) });
    const manifest = { manifestApiVersion: 1 as const, manifestId: `manifest-${request.claim.attempt.attemptId}`, createdAt: new Date().toISOString(), expiresAt, correlationId: `workflow:${request.claim.attempt.attemptId}:${request.claim.attempt.sourceIdempotencyKey}`, sessionRequestId: `session-request-${randomUUID()}`, attemptId: request.claim.attempt.attemptId, lease: safeLease(request.claim.capability), workerInstance: request.claim.capability.workerInstance, registrationGeneration: request.registrationGeneration, registrationDigest: request.registrationDigest, profileId: request.profileId, profileDeclarationVersion: request.profileDeclarationVersion, grantDigest: request.grantDigest, target, context: safe, tools };
    const result = { ...manifest, manifestDigest: digest(stableManifest(manifest)) } as unknown as WorkflowAttemptManifest;
    Object.defineProperty(result, 'hostCapability', { value: request.claim.capability, enumerable: false, writable: false, configurable: false });
    return Object.freeze(result);
  }
}
type WorkflowAttemptManifestCore = Omit<WorkflowAttemptManifest, 'manifestDigest' | 'hostCapability'>;
function stableManifest(value: WorkflowAttemptManifestCore): unknown { const { createdAt: _createdAt, sessionRequestId: _sessionRequestId, ...stable } = value; return stable; }
function digest(value: unknown): `sha256:${string}` { return `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`; }
function safeLease(capability: WorkflowLeaseCapability): WorkflowManifestLease { const { claimToken: _claimToken, ...safe } = capability; return Object.freeze(safe); }
function canonical(value: unknown): string { if (value === null || value === undefined || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value as Record<string, unknown>).filter(([, child]) => child !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`; }
