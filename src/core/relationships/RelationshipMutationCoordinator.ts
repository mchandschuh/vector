import type { Clock } from '../contracts/Clock.js';
import { classifyPostgresError } from '../contracts/ErrorMapper.js';
import type { IdGenerator } from '../contracts/IdGenerator.js';
import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import type { DomainValidationRunner, RelationshipContractValidator } from './validators.js';
import { RelationshipContractValidationError } from './RelationshipContractValidator.js';
import { DomainValidationError } from './domainErrors.js';
import { PostgresActiveRelationshipDefinitionRepository, PostgresDomainValidationTransactionFactory, PostgresValidationRecordRepository } from './postgresRepositories.js';
import type { ResolvedRelationshipDefinition } from './relationshipDefinitionResolver.js';
import type { DomainValidationTransaction, DomainViolation, ProposedRelationship } from './validation.js';
import type { RelationshipCategory } from './relationshipDefinition.js';
import { RelationshipService, type Relationship } from '../storage/RelationshipService.js';
import { StorageUnitOfWork } from '../storage/UnitOfWork.js';
import { TemporalLifecycleService, type TemporalTransitionRequest } from '../temporal/TemporalLifecycleService.js';
import { digestDefinitionCarryPolicy, resolveEffectiveCarryPolicy, type EffectiveCarryPolicy } from '../temporal/EffectiveCarryPolicy.js';
import { policyDigest, TemporalPostgresRepository } from '../temporal/TemporalPostgresRepository.js';
import type { CarryPolicy } from './relationshipDefinition.js';
import type { GraphChangeJournalEmitter } from '../journal/GraphChangeJournal.js';

export interface GovernedRelationshipCreateInput { readonly namespace: string; readonly fromLogicalId: string; readonly toLogicalId: string; readonly predicate: string; readonly category: RelationshipCategory; readonly actorId: string; readonly reason?: string; readonly metadata?: Readonly<Record<string, unknown>>; readonly carryPolicyOverride?: CarryPolicy; readonly dryRun?: boolean; readonly inheritedCrossNamespace?: 'allow' | 'deny'; /** Core-only temporal opt-in; unavailable lifecycle work fails before endpoint reads or writes. */ readonly temporalTransition?: TemporalTransitionRequest; }
export interface GovernedMutationReceipt {
  readonly correlationId: string;
  readonly relationshipId: string;
  readonly definitionLogicalId: string;
  readonly definitionRecordId: string;
  readonly definitionSource: string;
  readonly moduleId: string;
  readonly moduleVersion: string;
  readonly effectiveCarryPolicy: EffectiveCarryPolicy;
  readonly source: { readonly logicalId: string; readonly recordId: string; readonly version: number };
  readonly target: { readonly logicalId: string; readonly recordId: string; readonly version: number };
  readonly warnings: readonly DomainViolation[];
}
export interface GovernedRelationshipCreateResult { readonly relationship: Relationship; readonly violations: readonly DomainViolation[]; readonly executedValidatorIds: readonly string[]; readonly definition: ResolvedRelationshipDefinition; readonly receipt: GovernedMutationReceipt; }

/**
 * Public core façade that owns one candidate insert, read-only policy validation,
 * and its commit/rollback boundary. Its transaction-aware helpers remain private so
 * callers cannot split the governed write across independent units of work.
 */
export class RelationshipMutationCoordinator {
  private readonly unitOfWork: StorageUnitOfWork;
  private readonly relationships: RelationshipService;
  private readonly temporalRepository: TemporalPostgresRepository;

  constructor(storage: StorageProvider, private readonly ids: IdGenerator, clock: Clock, private readonly contracts: RelationshipContractValidator, private readonly runner: DomainValidationRunner, private readonly validationTransactions = new PostgresDomainValidationTransactionFactory(), journal?: GraphChangeJournalEmitter) {
    this.unitOfWork = new StorageUnitOfWork(storage);
    this.relationships = new RelationshipService(storage, ids, clock, journal);
    this.temporalRepository = new TemporalPostgresRepository(storage);
  }
  async create(input: GovernedRelationshipCreateInput): Promise<GovernedRelationshipCreateResult> {
    try { return await this.unitOfWork.run((unit) => this.createInTransaction(unit.tx, input)); }
    catch (error) { if (isUniqueViolation(error)) throw new RelationshipContractValidationError([{ severity: 'error', code: 'RELATIONSHIP_DUPLICATE', message: 'An identical relationship already exists.' }]); throw error; }
  }
  /** @internal Core composition seam for a caller-owned atomic unit of work. */
  async createInTransaction(tx: StorageProviderTx, input: GovernedRelationshipCreateInput): Promise<GovernedRelationshipCreateResult> {
    if (input.temporalTransition) new TemporalLifecycleService().assertTransitionAllowed(input.temporalTransition);
    const records = new PostgresValidationRecordRepository(tx); const sourceRecord = await records.get({ namespace: input.namespace, logicalId: input.fromLogicalId }); const targetRecord = await records.get({ namespace: input.namespace, logicalId: input.toLogicalId });
    if (!sourceRecord || !targetRecord) throw new Error('Relationship endpoint record was not found.');
    // Generated logical relationship IDs distinguish intentional conceptual edges, so
    // the database exact-version index alone cannot serialize two simultaneous first
    // authors. Lock this exact captured endpoint identity before candidate insertion;
    // a successor record version receives a different lock key and remains permitted.
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`relationship-exact-identity:${input.namespace}:${input.category}:${input.predicate}:${sourceRecord.recordId}:${targetRecord.recordId}`]);
    const definition = await this.resolveInTransaction(tx, input);
    const effectiveCarryPolicy = resolveEffectiveCarryPolicy({ definitionRecordId: definition.definitionRecordId ?? definition.source.definitionLogicalId, definitionPolicy: definition.definition.carryPolicy ?? 'never', definitionPolicyDigest: digestDefinitionCarryPolicy(definition.definition.carryPolicy ?? 'never'), override: input.carryPolicyOverride });
    const proposed: ProposedRelationship = { predicate: input.predicate, category: input.category, source: { namespace: sourceRecord.namespace, logicalId: sourceRecord.logicalId, recordId: sourceRecord.recordId, version: sourceRecord.version }, sourceLogicalType: sourceRecord.logicalType, target: { namespace: targetRecord.namespace, logicalId: targetRecord.logicalId, recordId: targetRecord.recordId, version: targetRecord.version }, targetLogicalType: targetRecord.logicalType, reason: input.reason, metadata: input.metadata, effectiveDefinition: definition.definition, definitionSource: definition.source };
    const relationship = await this.relationships.createDirectInTransaction(tx, {
      category: input.category, relationshipType: input.predicate, fromRefType: 'record', fromRefId: sourceRecord.logicalId,
      toRefType: 'record', toRefId: targetRecord.logicalId, reason: input.reason, metadata: { ...input.metadata, temporalCarryPolicy: effectiveCarryPolicy },
      fromLogicalId: sourceRecord.logicalId, toLogicalId: targetRecord.logicalId,
      fromRecordId: sourceRecord.recordId, toRecordId: targetRecord.recordId,
      definitionLogicalId: definition.source.definitionLogicalId,
      definitionRecordId: definition.definitionRecordId ?? definition.source.definitionLogicalId,
      definitionSource: definition.source.kind, moduleId: definition.source.moduleId, endpointResolution: 'resolved',
    }, input.namespace, input.actorId);
    const correlationId = this.ids.generate('mut_');
    const raw = this.validationTransactions.create(tx); const coreValidation = withoutCandidate(raw, relationship.relationshipId);
    const core = await this.contracts.validateCreate({ relationship: proposed, actor: 'public', inheritedCrossNamespace: input.inheritedCrossNamespace }, coreValidation);
    // Domain validators receive the transaction's actual read view, including this candidate.
    const domain = await this.runner.validateMutation(raw, { operation: 'relationship-create', actorId: input.actorId, namespace: input.namespace, correlationId, dryRun: input.dryRun ?? false, relationship: proposed });
    const violations = [...core, ...domain.violations];
    if (violations.some((violation) => violation.severity === 'error')) {
      if (core.some((violation) => violation.severity === 'error')) throw new RelationshipContractValidationError(violations);
      throw new DomainValidationError({ violations, executedValidatorIds: domain.executedValidatorIds, operation: 'relationship-create' });
    }
    await this.captureAuthoredTemporalSegment(tx, {
      relationship,
      definition,
      effectiveCarryPolicy,
      namespace: input.namespace,
      actorId: input.actorId,
      correlationId,
    });
    return { relationship, violations, executedValidatorIds: domain.executedValidatorIds, definition, receipt: { correlationId, relationshipId: relationship.relationshipId, definitionLogicalId: definition.source.definitionLogicalId, definitionRecordId: definition.definitionRecordId ?? definition.source.definitionLogicalId, definitionSource: definition.source.kind, moduleId: definition.source.moduleId, moduleVersion: definition.source.moduleVersion, effectiveCarryPolicy, source: { logicalId: sourceRecord.logicalId, recordId: sourceRecord.recordId, version: sourceRecord.version }, target: { logicalId: targetRecord.logicalId, recordId: targetRecord.recordId, version: targetRecord.version }, warnings: violations.filter((violation) => violation.severity === 'warning') } };
  }
  /** Captures authored direct provenance; inherited successors remain lifecycle-service owned. */
  private async captureAuthoredTemporalSegment(
    tx: StorageProviderTx,
    input: {
      readonly relationship: Relationship;
      readonly definition: ResolvedRelationshipDefinition & { readonly definitionRecordId?: string };
      readonly effectiveCarryPolicy: EffectiveCarryPolicy;
      readonly namespace: string;
      readonly actorId: string;
      readonly correlationId: string;
    },
  ): Promise<void> {
    const relationship = input.relationship;
    if (!relationship.fromRecordId || !relationship.toRecordId || !relationship.definitionRecordId) {
      throw new Error('TEMPORAL_DIRECT_PROVENANCE_INVALID');
    }
    const segmentId = this.ids.generate('seg_');
    const revisionId = this.ids.generate('trev_');
    const eventId = this.ids.generate('tev_');
    const now = new Date(relationship.createdAt).toISOString();
    const policy = {
      carryPolicy: input.effectiveCarryPolicy.effectivePolicy,
      definitionRecordId: input.effectiveCarryPolicy.definitionRecordId,
      definitionPolicy: input.effectiveCarryPolicy.definitionPolicy,
      definitionPolicyDigest: input.effectiveCarryPolicy.definitionPolicyDigest,
      carryPolicyOverride: input.effectiveCarryPolicy.override,
      effectivePolicyDigest: input.effectiveCarryPolicy.effectivePolicyDigest,
    };
    await this.temporalRepository.createSegmentInTransaction(tx, {
      segmentId,
      canonicalRelationshipId: relationship.relationshipId,
      representation: 'direct',
      namespace: input.namespace,
      predicate: relationship.relationshipType,
      category: relationship.category,
      sourceRecordId: relationship.fromRecordId,
      targetRecordId: relationship.toRecordId,
      definitionRecordId: relationship.definitionRecordId,
      policy,
      policyDigest: policyDigest(policy),
    });
    await this.temporalRepository.appendRevisionInTransaction(tx, {
      revisionId,
      segmentId,
      ordinal: 1,
      state: 'active',
      supportStatus: 'direct',
      validTime: { kind: 'unknown', reason: 'authored-without-valid-time', provenance: 'governed-direct-create' },
      txFrom: now,
      actor: { kind: 'human', id: input.actorId },
    });
    await this.temporalRepository.appendEventInTransaction(tx, {
      eventId,
      namespace: input.namespace,
      segmentId,
      revisionId,
      kind: 'transition',
      actor: { kind: 'human', id: input.actorId },
      correlationId: input.correlationId,
      createdAt: now,
      receipt: { kind: 'authored-direct', relationshipId: relationship.relationshipId, logicalRelationshipId: relationship.logicalRelationshipId, effectivePolicyDigest: input.effectiveCarryPolicy.effectivePolicyDigest },
    });
  }
  private async resolveInTransaction(tx: StorageProviderTx, input: GovernedRelationshipCreateInput): Promise<ResolvedRelationshipDefinition & { definitionRecordId?: string }> {
    const repo = new PostgresActiveRelationshipDefinitionRepository(tx); const exact = await repo.findExact(input.namespace, input.predicate); const local = exact ?? await repo.findDefault(input.namespace, input.category); const core = local ?? await repo.findDefault('default', input.category); if (!core) throw new Error(`Protected core ${input.category} relationship definition is unavailable.`);
    const kind = exact ? 'namespace-exact' : local ? 'namespace-default' : 'core-default'; return { definition: core.definition, definitionRecordId: core.definitionRecordId, source: { ...core.source, kind }, resolutionTrace: [{ kind, outcome: 'selected', definitionLogicalId: core.definition.logicalId }] };
  }
}
function withoutCandidate(inner: DomainValidationTransaction, relationshipId: string): DomainValidationTransaction { return { getRecord: (ref) => inner.getRecord(ref), listAssertions: (query) => inner.listAssertions(query), getModuleInstallation: (namespace, moduleId) => inner.getModuleInstallation(namespace, moduleId), listRelationships: async (query) => { const rows = await inner.listRelationships(query.limit === undefined ? query : { ...query, limit: query.limit + 1 }); const without = rows.filter((relationship) => relationship.relationshipId !== relationshipId); return query.limit === undefined ? without : without.slice(0, query.limit); } }; }
function isUniqueViolation(error: unknown): boolean { const postgres = classifyPostgresError(error); return postgres?.kind === 'unique' && postgres.constraint === 'uq_relationships_identity'; }
