import { createHash } from 'node:crypto';
import type { RegisterWorkflowWorkerRequest, RenewWorkflowWorkerRequest, RevokeWorkflowWorkerRequest, WorkflowProfileDeclaration, WorkflowProfileFacade, WorkflowWorkerRegistration, WorkflowWorkerRegistrationFacade } from './contracts.js';
import type { WorkflowWorkerRegistrationRepository } from './WorkflowWorkerRepository.js';
import { WorkflowWorkerContractError } from './errors.js';

const SECRET_KEY = /password|secret|token|api[_-]?key|credential|private[_-]?key|connection|string|authorization|cookie|header|endpoint|url/i;

/** Generic runner admission façade; registration is not a lease or claim authority. */
export class WorkflowWorkerService implements WorkflowWorkerRegistrationFacade {
  constructor(private readonly profiles: WorkflowProfileFacade, private readonly repository: WorkflowWorkerRegistrationRepository, private readonly now: () => Date = () => new Date()) {}

  async register(request: RegisterWorkflowWorkerRequest) {
    const normalized = normalizeRegistration(request);
    const profiles = await resolveProfiles(this.profiles, normalized.profileReferences);
    validateGrantSubset(normalized.grantedCapabilityIds, profiles);
    const generation = normalized.registrationGeneration ?? await this.repository.nextGeneration(normalized.workerInstance);
    const grantDigest = digest({ profiles: normalized.profileReferences, capabilities: normalized.grantedCapabilityIds });
    const registrationDigest = digest({ workerInstance: normalized.workerInstance, profiles: normalized.profileReferences, capabilities: normalized.grantedCapabilityIds, metadata: normalized.safeMetadata });
    return this.repository.register({ ...normalized, registrationGeneration: generation, grantDigest, registrationDigest, now: this.now() });
  }

  async renew(request: RenewWorkflowWorkerRequest): Promise<WorkflowWorkerRegistration> {
    validateRenewal(request);
    const active = await this.repository.getActive(request.workerInstance);
    if (!active || active.registrationGeneration !== request.registrationGeneration) throw new Error('WORKFLOW_WORKER_NOT_ACTIVE');
    if (new Date(active.expiresAt).getTime() <= this.now().getTime()) throw new Error('WORKFLOW_WORKER_EXPIRED');
    return this.repository.renew({ ...request, expiresAt: new Date(this.now().getTime() + request.expiresInMs).toISOString() });
  }

  revoke(request: RevokeWorkflowWorkerRequest): Promise<WorkflowWorkerRegistration> {
    validateRevoke(request);
    return this.repository.revoke(request, this.now());
  }
  getActive(workerInstance: string) { if (!workerInstance.trim()) throw new WorkflowWorkerContractError('WORKFLOW_WORKER_ID_INVALID', 'Worker instance is required.'); return this.repository.getActive(workerInstance.trim()); }
  reapExpired() { return this.repository.reapExpired(this.now()); }
}

async function resolveProfiles(profiles: WorkflowProfileFacade, refs: readonly { profileId: string; declarationVersion: number }[]): Promise<WorkflowProfileDeclaration[]> { const resolved = await Promise.all(refs.map((ref) => profiles.getExact(ref.profileId, ref.declarationVersion))); if (resolved.some((profile) => !profile || profile.lifecycle !== 'enabled')) throw new Error('WORKFLOW_WORKER_PROFILE_UNAVAILABLE'); return resolved as WorkflowProfileDeclaration[]; }
function validateGrantSubset(grants: readonly string[], profiles: readonly WorkflowProfileDeclaration[]): void { const declared = new Set(profiles.flatMap((profile) => profile.capabilityIds)); if (grants.some((grant) => !declared.has(grant))) throw new WorkflowWorkerContractError('WORKFLOW_WORKER_GRANT_NOT_DECLARED', 'Worker grant contains a capability not declared by its exact profile.'); }
function normalizeRegistration(request: RegisterWorkflowWorkerRequest): RegisterWorkflowWorkerRequest { if (!request.workerInstance?.trim() || !request.sourceAuthority?.trim() || !request.sourceIdempotencyKey?.trim()) throw new WorkflowWorkerContractError('WORKFLOW_WORKER_FIELD_INVALID', 'Worker, source authority, and idempotency key are required.'); if (!Array.isArray(request.profileReferences) || request.profileReferences.length === 0) throw new WorkflowWorkerContractError('WORKFLOW_WORKER_PROFILE_INVALID', 'At least one exact profile reference is required.'); if (!Number.isInteger(request.expiresInMs) || request.expiresInMs < 1000 || request.expiresInMs > 86_400_000) throw new WorkflowWorkerContractError('WORKFLOW_WORKER_EXPIRY_INVALID', 'Worker expiry must be between one second and one day.'); const refs = [...request.profileReferences].sort((a, b) => `${a.profileId}:${a.declarationVersion}`.localeCompare(`${b.profileId}:${b.declarationVersion}`)); if (new Set(refs.map((ref) => `${ref.profileId}:${ref.declarationVersion}`)).size !== refs.length) throw new WorkflowWorkerContractError('WORKFLOW_WORKER_PROFILE_DUPLICATE', 'Worker profile references must be unique.'); const grants = [...request.grantedCapabilityIds].map((value) => value.trim()).sort(); if (!grants.length || grants.some((value) => !value) || new Set(grants).size !== grants.length) throw new WorkflowWorkerContractError('WORKFLOW_WORKER_GRANT_INVALID', 'Worker grants must be non-empty, unique capability IDs.'); if (request.safeMetadata && containsSecret(request.safeMetadata)) throw new WorkflowWorkerContractError('WORKFLOW_WORKER_SECRET_METADATA', 'Worker metadata must not contain secret-like fields.'); return { ...request, workerInstance: request.workerInstance.trim(), sourceAuthority: request.sourceAuthority.trim(), sourceIdempotencyKey: request.sourceIdempotencyKey.trim(), profileReferences: refs, grantedCapabilityIds: grants, safeMetadata: request.safeMetadata ?? {}, replaceActive: request.replaceActive ?? false }; }
function containsSecret(value: unknown): boolean { if (Array.isArray(value)) return value.some(containsSecret); if (!value || typeof value !== 'object') return false; return Object.entries(value).some(([key, child]) => SECRET_KEY.test(key) || containsSecret(child)); }
function validateRenewal(request: RenewWorkflowWorkerRequest): void { if (!request.workerInstance.trim() || !request.sourceAuthority.trim() || !request.sourceIdempotencyKey.trim() || !Number.isInteger(request.registrationGeneration) || request.registrationGeneration < 1 || !Number.isInteger(request.expiresInMs) || request.expiresInMs < 1000 || request.expiresInMs > 86_400_000) throw new WorkflowWorkerContractError('WORKFLOW_WORKER_RENEW_INVALID', 'Worker renewal identity and bounded expiry are required.'); }
function validateRevoke(request: RevokeWorkflowWorkerRequest): void { if (!request.workerInstance.trim() || !request.sourceAuthority.trim() || !request.sourceIdempotencyKey.trim() || !Number.isInteger(request.registrationGeneration) || request.registrationGeneration < 1) throw new WorkflowWorkerContractError('WORKFLOW_WORKER_REVOKE_INVALID', 'Worker revocation identity is required.'); }
function digest(value: unknown): `sha256:${string}` { return `sha256:${createHash('sha256').update(canonicalJson(value)).digest('hex')}`; }
function canonicalJson(value: unknown): string { if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value); if (typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; if (typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; throw new Error('WORKFLOW_WORKER_CANONICAL_INVALID'); }
