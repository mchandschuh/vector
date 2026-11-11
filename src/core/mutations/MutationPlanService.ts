import type { QualifiedRecordVersionRef } from '../relationships/references.js';
import { StorageUnitOfWork } from '../storage/UnitOfWork.js';
import type { StorageProvider } from '../contracts/StorageProvider.js';
import { createHash } from 'node:crypto';
import type { CreateAssertionPlanInput, CreateDirectRelationshipPlanInput, MutationPlan, MutationPlanOperation, MutationPlanOperationExecutor, MutationPlanPreview, MutationPlanReceipt, MutationPlanRecordReference, MutationPlanIdempotencyRepository, ResolvedAssertionPlanInput, ResolvedDirectRelationshipPlanInput } from './contracts.js';
import { MutationPlanConflictError, MutationPlanValidationError } from './errors.js';
import { TemporalLifecycleService } from '../temporal/TemporalLifecycleService.js';

/** Public domain-neutral façade for one declarative, atomic core mutation plan. */
export class MutationPlanService {
  private readonly unitOfWork: StorageUnitOfWork;
  constructor(storage: Pick<StorageProvider, 'withTransaction'>, private readonly executor: MutationPlanOperationExecutor, private readonly idempotency?: MutationPlanIdempotencyRepository) { this.unitOfWork = new StorageUnitOfWork(storage); }

  async validate(plan: MutationPlan): Promise<MutationPlanPreview> {
    validatePlan(plan);
    return Object.freeze({ operationRefs: Object.freeze(plan.operations.map((operation) => operation.ref)), operationCount: plan.operations.length });
  }

  async execute(plan: MutationPlan): Promise<MutationPlanReceipt> {
    await this.validate(plan);
    if (plan.temporalTransition) new TemporalLifecycleService().assertTransitionAllowed(plan.temporalTransition);
    return this.unitOfWork.run(async ({ tx }) => {
      const fingerprint = plan.idempotency?.canonicalPlanFingerprint ?? fingerprintPlan(plan);
      if (plan.idempotency) {
        if (!this.idempotency) throw new MutationPlanValidationError(['idempotency is unavailable because no durable repository was configured.']);
        const existing = await this.idempotency.findInTransaction(tx, plan.idempotency);
        if (existing) {
          if (existing.fingerprint !== fingerprint) throw new MutationPlanConflictError();
          return existing.receipt;
        }
      }
      const preparedAliases = new Map<string, ReturnType<MutationPlanOperationExecutor['prepareCreateRecord']>>();
      const aliases = new Map<string, QualifiedRecordVersionRef>();
      for (const operation of plan.operations) {
        if (operation.op === 'create-record') {
          const prepared = this.executor.prepareCreateRecord(operation.input);
          preparedAliases.set(operation.ref, prepared);
          aliases.set(operation.ref, prepared);
        }
      }
      const operationReceipts = [];
      for (const operation of plan.operations) {
        if (operation.op === 'create-record') {
          const prepared = preparedAliases.get(operation.ref);
          if (!prepared) throw new MutationPlanValidationError([`alias "${operation.ref}" was not preallocated.`]);
          const input = operation.input.payload === undefined
            ? operation.input
            : { ...operation.input, payload: resolvePayloadRecord(operation.input.payload, aliases, operation.ref) };
          const record = await this.executor.createRecord(tx, input, prepared);
          aliases.set(operation.ref, Object.freeze({ namespace: record.namespace, logicalId: record.logicalId, recordId: record.recordId, version: record.version }));
          operationReceipts.push(Object.freeze({ ref: operation.ref, op: operation.op, resultId: record.recordId }));
        } else if (operation.op === 'update-record') {
          const record = await this.executor.updateRecord(tx, operation.logicalId, operation.input, operation.namespace);
          aliases.set(operation.ref, Object.freeze({ namespace: record.namespace, logicalId: record.logicalId, recordId: record.recordId, version: record.version }));
          operationReceipts.push(Object.freeze({ ref: operation.ref, op: operation.op, resultId: record.recordId }));
        } else if (operation.op === 'create-relationship') {
          const relationship = await this.executor.createDirectRelationship(tx, resolveDirect(operation.input, aliases));
          operationReceipts.push(Object.freeze({ ref: operation.ref, op: operation.op, resultId: relationship.relationshipId }));
        } else {
          const assertion = await this.executor.createAssertion(tx, resolveAssertion(operation.input, aliases));
          operationReceipts.push(Object.freeze({ ref: operation.ref, op: operation.op, resultId: assertion.receipt.assertionId }));
        }
      }
      const receipt: MutationPlanReceipt = Object.freeze({ operationReceipts: Object.freeze(operationReceipts) });
      if (plan.idempotency) await this.idempotency!.saveInTransaction(tx, plan.idempotency, fingerprint, receipt);
      return receipt;
    });
  }
}

function validatePlan(plan: MutationPlan): void {
  const issues: string[] = []; const known = new Set<string>();
  if (!Array.isArray(plan.operations) || plan.operations.length === 0) issues.push('operations must contain at least one operation.');
  if (plan.idempotency && (!plan.idempotency.namespace.trim() || !plan.idempotency.sourceAuthority.trim() || !plan.idempotency.key.trim())) issues.push('idempotency namespace, sourceAuthority, and key are required.');
  if (plan.idempotency?.canonicalPlanFingerprint !== undefined && !plan.idempotency.canonicalPlanFingerprint.trim()) issues.push('canonical idempotency fingerprint must not be blank.');
  const createRecordRefs = new Set((plan.operations ?? []).filter((operation) => operation.op === 'create-record').map((operation) => operation.ref));
  for (const operation of plan.operations ?? []) {
    if (!operation.ref?.trim()) issues.push('operation ref is required.');
    else if (known.has(operation.ref)) issues.push(`operation ref "${operation.ref}" is duplicated.`);
    validateReferences(operation, known, createRecordRefs, issues); known.add(operation.ref);
    if (operation.op === 'update-record') {
      if (!operation.namespace?.trim() || !operation.logicalId?.trim()) issues.push(`operation "${operation.ref}" requires namespace and logicalId.`);
      const expectedVersion = operation.input.expectedVersion;
      if (expectedVersion === undefined || !Number.isInteger(expectedVersion) || expectedVersion < 1) issues.push(`operation "${operation.ref}" requires a positive expectedVersion.`);
    }
  }
  if (issues.length) throw new MutationPlanValidationError(Object.freeze(issues));
}
function validateReferences(operation: MutationPlanOperation, known: ReadonlySet<string>, createRecordRefs: ReadonlySet<string>, issues: string[]): void {
  const refs = operation.op === 'create-relationship' ? [operation.input.source, operation.input.target] : operation.op === 'create-assertion' ? [operation.input.source, operation.input.target, ...(operation.input.evidenceRefs ?? []), ...(operation.input.snapshotRef ? [operation.input.snapshotRef] : [])] : [];
  for (const ref of refs) if (isAlias(ref) && !known.has(ref.ref)) issues.push(`operation "${operation.ref}" references unknown or forward alias "${ref.ref}".`);
  if (operation.op === 'create-record' && operation.input.payload !== undefined) validatePayloadReferences(operation.input.payload, createRecordRefs, operation.ref, issues);
}
function validatePayloadReferences(value: unknown, known: ReadonlySet<string>, operationRef: string, issues: string[], path = '/payload'): void {
  if (Array.isArray(value)) return value.forEach((child, index) => validatePayloadReferences(child, known, operationRef, issues, `${path}/${index}`));
  if (!value || typeof value !== 'object') return;
  const object = value as Record<string, unknown>;
  if ('$planRef' in object) {
    if (Object.keys(object).length !== 1 || typeof object.$planRef !== 'string' || !object.$planRef.trim()) issues.push(`operation "${operationRef}" has malformed payload alias at ${path}.`);
    else if (!known.has(object.$planRef)) issues.push(`operation "${operationRef}" references unknown payload alias "${object.$planRef}" at ${path}.`);
    return;
  }
  for (const [key, child] of Object.entries(object)) validatePayloadReferences(child, known, operationRef, issues, `${path}/${escapeJsonPointer(key)}`);
}
function resolveDirect(input: CreateDirectRelationshipPlanInput, aliases: ReadonlyMap<string, QualifiedRecordVersionRef>): ResolvedDirectRelationshipPlanInput { return { ...input, source: resolve(input.source, aliases), target: resolve(input.target, aliases) }; }
function resolveAssertion(input: CreateAssertionPlanInput, aliases: ReadonlyMap<string, QualifiedRecordVersionRef>): ResolvedAssertionPlanInput { return { ...input, source: resolve(input.source, aliases), target: resolve(input.target, aliases), evidenceRefs: input.evidenceRefs?.map((ref) => resolve(ref, aliases)), snapshotRef: input.snapshotRef ? resolve(input.snapshotRef, aliases) : undefined }; }
function resolve(ref: MutationPlanRecordReference, aliases: ReadonlyMap<string, QualifiedRecordVersionRef>): QualifiedRecordVersionRef { if (!isAlias(ref)) return ref; const resolved = aliases.get(ref.ref); if (!resolved) throw new MutationPlanValidationError([`alias "${ref.ref}" was not resolved.`]); return resolved; }
function isAlias(ref: MutationPlanRecordReference): ref is { readonly ref: string } { return 'ref' in ref; }
function resolvePayload(value: unknown, aliases: ReadonlyMap<string, QualifiedRecordVersionRef>, operationRef: string, path = '/payload'): unknown {
  if (Array.isArray(value)) return value.map((child, index) => resolvePayload(child, aliases, operationRef, `${path}/${index}`));
  if (!value || typeof value !== 'object') return value;
  const object = value as Record<string, unknown>;
  if ('$planRef' in object) {
    if (Object.keys(object).length !== 1 || typeof object.$planRef !== 'string' || !object.$planRef.trim()) throw new MutationPlanValidationError([`operation "${operationRef}" has malformed payload alias at ${path}.`]);
    const resolved = aliases.get(object.$planRef);
    if (!resolved) throw new MutationPlanValidationError([`operation "${operationRef}" references unknown payload alias "${object.$planRef}" at ${path}.`]);
    return resolved;
  }
  return Object.fromEntries(Object.entries(object).map(([key, child]) => [key, resolvePayload(child, aliases, operationRef, `${path}/${escapeJsonPointer(key)}`)]));
}
function resolvePayloadRecord(value: Record<string, unknown>, aliases: ReadonlyMap<string, QualifiedRecordVersionRef>, operationRef: string): Record<string, unknown> {
  return resolvePayload(value, aliases, operationRef) as Record<string, unknown>;
}
function escapeJsonPointer(value: string): string { return value.replaceAll('~', '~0').replaceAll('/', '~1'); }
function fingerprintPlan(plan: MutationPlan): string {
  return createHash('sha256').update(canonicalJson({ operations: plan.operations })).digest('hex');
}
function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') { if (!Number.isFinite(value)) throw new MutationPlanValidationError(['plan must contain finite JSON numbers.']); return JSON.stringify(value); }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, item]) => item !== undefined).sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
  }
  throw new MutationPlanValidationError(['plan must contain JSON-compatible values only.']);
}