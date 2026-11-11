import type { AssertionActor, AssertionMutationResult, TransactionalAssertionRepository } from '../assertions/contracts.js';
import { RelationshipAssertionService } from '../assertions/RelationshipAssertionService.js';
import type { IdGenerator } from '../contracts/IdGenerator.js';
import type { StorageProvider } from '../contracts/StorageProvider.js';
import type { RelationshipCategory } from '../relationships/relationshipDefinition.js';
import type { RelationshipDefinitionResolver } from '../relationships/relationshipDefinitionResolver.js';
import type { RecordOutput, RecordService } from '../storage/RecordService.js';

export const SEMANTIC_LINK_PROPOSAL_LOGICAL_TYPE = 'semantic-link-proposal';
export const SEMANTIC_LINK_PROPOSAL_STATUSES = ['proposed', 'accepted', 'rejected'] as const;
export type SemanticLinkProposalStatus = (typeof SEMANTIC_LINK_PROPOSAL_STATUSES)[number];

export interface SemanticLinkProposalRef {
  readonly namespace: string;
  readonly logicalId: string;
  readonly recordId: string;
  readonly version: number;
}

export interface SemanticLinkProposalPayload {
  readonly status: SemanticLinkProposalStatus;
  readonly source: SemanticLinkProposalRef;
  readonly target: SemanticLinkProposalRef;
  readonly similarity: number;
  readonly predicate: string;
  readonly category: Exclude<RelationshipCategory, 'lineage'>;
  readonly proposedBy: AssertionActor;
  readonly proposedAt: string;
  readonly reviewedBy?: AssertionActor;
  readonly reviewedAt?: string;
  readonly acceptedAssertionId?: string;
}

export interface ProposeSemanticLinkInput {
  readonly namespace: string;
  readonly sourceLogicalId: string;
  readonly targetLogicalId: string;
  readonly predicate: string;
  readonly category: Exclude<RelationshipCategory, 'lineage'>;
  readonly threshold: number;
  readonly actor: AssertionActor;
}

export interface SemanticLinkProposal {
  readonly logicalId: string;
  readonly recordId: string;
  readonly version: number;
  readonly namespace: string;
  readonly payload: SemanticLinkProposalPayload;
}

export interface AcceptedSemanticLinkProposal {
  readonly proposal: SemanticLinkProposal;
  readonly assertion: AssertionMutationResult;
}

/** A generic, operator-triggered proposal lifecycle; it never treats similarity as a relationship fact. */
export class SemanticLinkProposalService {
  constructor(
    private readonly storage: Pick<StorageProvider, 'query' | 'withTransaction'>,
    private readonly records: RecordService,
    private readonly assertions: RelationshipAssertionService,
    private readonly assertionRepository: TransactionalAssertionRepository,
    private readonly definitions: RelationshipDefinitionResolver,
    private readonly ids: IdGenerator,
    private readonly now: () => string,
  ) {}

  async propose(input: ProposeSemanticLinkInput, options: { readonly dryRun?: boolean } = {}): Promise<SemanticLinkProposal> {
    const namespace = nonBlank(input.namespace, 'namespace');
    const sourceLogicalId = nonBlank(input.sourceLogicalId, 'source logical ID');
    const targetLogicalId = nonBlank(input.targetLogicalId, 'target logical ID');
    const predicate = nonBlank(input.predicate, 'predicate');
    if (sourceLogicalId === targetLogicalId) throw new SemanticLinkProposalError('Semantic link candidates must have distinct logical IDs.');
    if (!Number.isFinite(input.threshold) || input.threshold < 0 || input.threshold > 1) throw new SemanticLinkProposalError('similarity threshold must be between 0 and 1.');

    const candidates = await this.storage.query<CandidateRow>(
      `SELECT source.record_id AS source_record_id, source.logical_id AS source_logical_id, source.version AS source_version,
              target.record_id AS target_record_id, target.logical_id AS target_logical_id, target.version AS target_version,
              1 - (source.embedding <=> target.embedding) AS similarity
         FROM record_versions source
         JOIN record_versions target ON target.namespace = source.namespace
        WHERE source.namespace = $1
          AND source.logical_id = $2 AND source.is_current = true AND source.status = 'active' AND source.embedding IS NOT NULL
          AND target.logical_id = $3 AND target.is_current = true AND target.status = 'active' AND target.embedding IS NOT NULL`,
      [namespace, sourceLogicalId, targetLogicalId],
    );
    const candidate = candidates[0];
    if (!candidate) throw new SemanticLinkProposalError('Both candidate records must be current, active, and embedded in the proposal namespace.');
    const similarity = Number(candidate.similarity);
    if (!Number.isFinite(similarity) || similarity < input.threshold) throw new SemanticLinkProposalError(`Candidate similarity ${similarity.toFixed(4)} is below the required threshold ${input.threshold.toFixed(4)}.`);

    const payload: SemanticLinkProposalPayload = Object.freeze({
      status: 'proposed',
      source: Object.freeze({ namespace, logicalId: candidate.source_logical_id, recordId: candidate.source_record_id, version: candidate.source_version }),
      target: Object.freeze({ namespace, logicalId: candidate.target_logical_id, recordId: candidate.target_record_id, version: candidate.target_version }),
      similarity,
      predicate,
      category: input.category,
      proposedBy: Object.freeze({ ...input.actor }),
      proposedAt: this.now(),
    });
    const logicalId = this.ids.generate('semantic_link_proposal_');
    if (options.dryRun) return { logicalId, recordId: 'dry-run', version: 1, namespace, payload };
    const created = await this.records.create({
      namespace,
      logicalType: SEMANTIC_LINK_PROPOSAL_LOGICAL_TYPE,
      logicalId,
      recordKind: 'internal',
      title: `Semantic link proposal: ${sourceLogicalId} → ${targetLogicalId}`,
      summary: `Similarity ${similarity.toFixed(4)} proposes ${predicate}.`,
      payload: payload as unknown as Record<string, unknown>,
    });
    return { logicalId: created.logicalId, recordId: created.recordId, version: created.version, namespace, payload };
  }

  async review(logicalId: string, namespace: string): Promise<SemanticLinkProposal> {
    return this.toProposal(await this.records.get(logicalId, namespace));
  }

  async reject(logicalId: string, namespace: string, actor: AssertionActor, options: { readonly dryRun?: boolean } = {}): Promise<SemanticLinkProposal> {
    const proposal = await this.review(logicalId, namespace);
    this.assertProposed(proposal);
    const payload: SemanticLinkProposalPayload = { ...proposal.payload, status: 'rejected', reviewedBy: Object.freeze({ ...actor }), reviewedAt: this.now() };
    if (options.dryRun) return { ...proposal, payload };
    const updated = await this.records.update(logicalId, { expectedVersion: proposal.version, payload: payload as unknown as Record<string, unknown>, changeReason: 'semantic link proposal rejected' }, namespace);
    return { logicalId: updated.logicalId, recordId: updated.recordId, version: updated.version, namespace, payload };
  }

  async accept(logicalId: string, namespace: string, actor: AssertionActor, options: { readonly dryRun?: boolean } = {}): Promise<AcceptedSemanticLinkProposal> {
    const proposal = await this.review(logicalId, namespace);
    this.assertProposed(proposal);
    const definition = await this.definitions.resolve({
      namespace,
      predicate: proposal.payload.predicate,
      category: proposal.payload.category,
      source: { namespace, logicalId: proposal.payload.source.logicalId },
      sourceLogicalType: await this.logicalType(proposal.payload.source),
      target: { namespace, logicalId: proposal.payload.target.logicalId },
      targetLogicalType: await this.logicalType(proposal.payload.target),
      operation: 'create',
    });
    if (definition.definition.storageMode !== 'asserted') throw new SemanticLinkProposalError(`The active '${proposal.payload.predicate}' policy does not permit governed assertions.`);
    const assertionInput = {
      namespace,
      predicate: proposal.payload.predicate,
      category: proposal.payload.category,
      source: proposal.payload.source,
      target: proposal.payload.target,
      definition: definition.source,
      confidence: proposal.payload.similarity,
      reason: `Accepted semantic-link proposal ${proposal.logicalId}.`,
      actor,
      metadata: { semanticLinkProposalLogicalId: proposal.logicalId, semanticSimilarity: proposal.payload.similarity },
    } as const;
    if (options.dryRun) {
      return { proposal: { ...proposal, payload: { ...proposal.payload, status: 'accepted', reviewedBy: actor, reviewedAt: this.now(), acceptedAssertionId: 'dry-run' } }, assertion: { assertion: { ...assertionInput, assertionId: 'dry-run', state: 'active', createdAt: this.now() }, receipt: { assertionId: 'dry-run', state: 'active', source: assertionInput.source, target: assertionInput.target, definition: assertionInput.definition, created: true } } };
    }
    // Core-only transaction seams make the governed assertion and its retained accepted
    // proposal provenance one atomic unit: either both persist or neither does.
    const { assertion, updated, payload } = await this.storage.withTransaction(async (tx) => {
      const assertion = await this.assertions.createInTransaction(tx, assertionInput, this.assertionRepository);
      const payload: SemanticLinkProposalPayload = { ...proposal.payload, status: 'accepted', reviewedBy: Object.freeze({ ...actor }), reviewedAt: this.now(), acceptedAssertionId: assertion.assertion.assertionId };
      const updated = await this.records.updateInTransaction(tx, logicalId, { expectedVersion: proposal.version, payload: payload as unknown as Record<string, unknown>, changeReason: 'semantic link proposal accepted' }, namespace, false);
      return { assertion, updated, payload };
    });
    return { proposal: { logicalId: updated.logicalId, recordId: updated.recordId, version: updated.version, namespace, payload }, assertion };
  }

  private async logicalType(ref: SemanticLinkProposalRef): Promise<string> {
    const record = await this.records.get(ref.logicalId, ref.namespace);
    return record.logicalType;
  }

  private async toProposal(record: RecordOutput): Promise<SemanticLinkProposal> {
    if (record.logicalType !== SEMANTIC_LINK_PROPOSAL_LOGICAL_TYPE) throw new SemanticLinkProposalError(`Record '${record.logicalId}' is not a semantic-link proposal.`);
    const payload = parsePayload(record.payload);
    const rows = await this.storage.query<{ record_id: string }>(
      'SELECT record_id FROM record_versions WHERE namespace = $1 AND logical_id = $2 AND is_current = true',
      [record.namespace, record.logicalId],
    );
    if (!rows[0]) throw new SemanticLinkProposalError(`Current proposal version is unavailable: ${record.logicalId}.`);
    return { logicalId: record.logicalId, recordId: rows[0].record_id, version: record.currentVersion, namespace: record.namespace, payload };
  }

  private assertProposed(proposal: SemanticLinkProposal): void {
    if (proposal.payload.status !== 'proposed') throw new SemanticLinkProposalError(`Semantic-link proposal '${proposal.logicalId}' is already ${proposal.payload.status}.`);
  }
}

export class SemanticLinkProposalError extends Error {
  readonly code = 'SEMANTIC_LINK_PROPOSAL_INVALID' as const;
  constructor(message: string) { super(message); this.name = 'SemanticLinkProposalError'; }
}

interface CandidateRow { source_record_id: string; source_logical_id: string; source_version: number; target_record_id: string; target_logical_id: string; target_version: number; similarity: number | string; }
function nonBlank(value: string, name: string): string { const normalized = value.trim(); if (!normalized) throw new SemanticLinkProposalError(`${name} is required.`); return normalized; }
function parsePayload(value: Record<string, unknown> | undefined): SemanticLinkProposalPayload {
  const payload = value as Partial<SemanticLinkProposalPayload> | undefined;
  if (!payload || !SEMANTIC_LINK_PROPOSAL_STATUSES.includes(payload.status as SemanticLinkProposalStatus) || !payload.source || !payload.target || !Number.isFinite(payload.similarity) || typeof payload.predicate !== 'string' || (payload.category !== 'logical' && payload.category !== 'evidentiary')) throw new SemanticLinkProposalError('Semantic-link proposal payload is invalid.');
  return payload as SemanticLinkProposalPayload;
}