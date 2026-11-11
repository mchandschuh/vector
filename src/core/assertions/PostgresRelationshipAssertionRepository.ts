import { createHash } from 'node:crypto';
import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import type { AssertionInput, RelationshipAssertion, RelationshipAssertionQuery, TransactionalAssertionRepository } from './contracts.js';
import { digestDefinitionCarryPolicy, resolveEffectiveCarryPolicy } from '../temporal/EffectiveCarryPolicy.js';
import { policyDigest, TemporalPostgresRepository } from '../temporal/TemporalPostgresRepository.js';
import { PostgresDerivedRetrievalDocumentRepository } from '../retrieval/PostgresDerivedRetrievalDocumentRepository.js';
import type { AssertionWriteObserver } from './contracts.js';

type AssertionRow = {
  assertion_id: string; namespace: string; predicate: string; category: RelationshipAssertion['category'];
  source_namespace: string; source_logical_id: string; source_record_id: string;
  target_namespace: string; target_logical_id: string; target_record_id: string;
  definition_logical_id: string; definition_record_id: string; owner_module_id: string; owner_module_version: string;
  snapshot_namespace: string | null; snapshot_logical_id: string | null; snapshot_record_id: string | null;
  reason: string | null; confidence: number | string | null; actor_kind: RelationshipAssertion['actor']['kind']; actor_id: string;
  metadata: Record<string, unknown>; created_at: string; cross_namespace: boolean;
};

/** Generic storage adapter: public reads/root writes and core-only transaction writes. */
export class PostgresRelationshipAssertionRepository implements TransactionalAssertionRepository {
  private readonly observer: AssertionWriteObserver;

  constructor(private readonly storage: Pick<StorageProvider, 'withTransaction' | 'query'>, observer?: AssertionWriteObserver) {
    this.observer = observer ?? new DerivedRetrievalDocumentInvalidator(new PostgresDerivedRetrievalDocumentRepository(storage));
  }

  async create(assertion: RelationshipAssertion): Promise<void> {
    await this.storage.withTransaction((tx) => this.createInTransaction(tx, assertion));
  }

  async createInTransaction(tx: StorageProviderTx, assertion: RelationshipAssertion): Promise<void> {
    await this.lock(tx, assertion);
    if (await this.hasDuplicateInTransaction(tx, assertion)) throw new Error('An identical assertion already exists.');
    const definitionRecordId = await exactRecordId(tx, assertion.definition.namespace, assertion.definition.definitionLogicalId, assertion.definition.definitionVersion);
    await tx.execute(
      `INSERT INTO relationship_assertions (
        assertion_id, namespace, predicate, category,
        source_namespace, source_logical_id, source_record_id, target_namespace, target_logical_id, target_record_id,
        definition_logical_id, definition_record_id, owner_module_id, owner_module_version,
        snapshot_namespace, snapshot_logical_id, snapshot_record_id, reason, confidence, actor_kind, actor_id, metadata, created_at, cross_namespace
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22::jsonb, $23, $24)`,
      [
        assertion.assertionId, assertion.namespace, assertion.predicate, assertion.category,
        assertion.source.namespace, assertion.source.logicalId, assertion.source.recordId,
        assertion.target.namespace, assertion.target.logicalId, assertion.target.recordId,
        assertion.definition.definitionLogicalId, definitionRecordId, assertion.definition.moduleId, assertion.definition.moduleVersion,
        assertion.snapshotRef?.namespace ?? null, assertion.snapshotRef?.logicalId ?? null, assertion.snapshotRef?.recordId ?? null,
        assertion.reason ?? null, assertion.confidence ?? null, assertion.actor.kind, assertion.actor.id, JSON.stringify(assertion.metadata ?? {}), assertion.createdAt,
        assertion.crossNamespace === true,
      ],
    );
    for (const [ordinal, evidence] of (assertion.evidenceRefs ?? []).entries()) {
      await tx.execute(
        'INSERT INTO assertion_evidence_refs (assertion_id, ordinal, evidence_namespace, evidence_logical_id, evidence_record_id, role) VALUES ($1, $2, $3, $4, $5, $6)',
        [assertion.assertionId, ordinal, evidence.namespace, evidence.logicalId, evidence.recordId, 'evidence'],
      );
    }
    await this.captureTemporalSegment(tx, assertion, definitionRecordId);
    await this.observer.afterCreateInTransaction(tx, assertion);
  }

  /** Materializes the generic canonical asserted history in the same assertion transaction. */
  private async captureTemporalSegment(tx: StorageProviderTx, assertion: RelationshipAssertion, definitionRecordId: string): Promise<void> {
    const definitions = await tx.query<{ payload: { carryPolicy?: unknown } }>('SELECT payload FROM record_versions WHERE record_id = $1', [definitionRecordId]);
    const definitionPolicy = definitions[0]?.payload?.carryPolicy;
    if (definitionPolicy !== 'always' && definitionPolicy !== 'untilInvalidated' && definitionPolicy !== 'revalidate' && definitionPolicy !== 'recompute' && definitionPolicy !== 'never') throw new Error('TEMPORAL_ASSERTION_POLICY_INVALID');
    const effective = resolveEffectiveCarryPolicy({ definitionRecordId, definitionPolicy, definitionPolicyDigest: digestDefinitionCarryPolicy(definitionPolicy) });
    const policy = { carryPolicy: effective.effectivePolicy, definitionRecordId: effective.definitionRecordId, definitionPolicy: effective.definitionPolicy, definitionPolicyDigest: effective.definitionPolicyDigest, effectivePolicyDigest: effective.effectivePolicyDigest };
    const segmentId = `seg_assert_${assertion.assertionId}`;
    const revisionId = `trev_assert_${assertion.assertionId}`;
    const eventId = `tev_assert_${assertion.assertionId}`;
    const temporal = new TemporalPostgresRepository(this.storage);
    await temporal.createSegmentInTransaction(tx, { segmentId, canonicalRelationshipId: assertion.assertionId, representation: 'asserted', assertionId: assertion.assertionId, namespace: assertion.namespace, predicate: assertion.predicate, category: assertion.category, sourceRecordId: assertion.source.recordId, targetRecordId: assertion.target.recordId, definitionRecordId, policy, policyDigest: policyDigest(policy) });
    await temporal.appendRevisionInTransaction(tx, { revisionId, segmentId, ordinal: 1, state: 'active', supportStatus: 'direct', validTime: { kind: 'unknown', reason: 'authored-without-valid-time', provenance: 'governed-assertion-create' }, txFrom: assertion.createdAt, actor: assertion.actor });
    await temporal.appendEventInTransaction(tx, { eventId, namespace: assertion.namespace, segmentId, revisionId, kind: 'transition', actor: assertion.actor, createdAt: assertion.createdAt, receipt: { kind: 'authored-assertion', assertionId: assertion.assertionId, effectivePolicyDigest: effective.effectivePolicyDigest } });
  }

  async hasDuplicateInTransaction(tx: StorageProviderTx, input: AssertionInput): Promise<boolean> {
    const rows = await tx.query<{ assertion_id: string }>(
      `SELECT assertion_id FROM relationship_assertions WHERE namespace = $1 AND predicate = $2 AND category = $3
        AND source_record_id = $4 AND target_record_id = $5 AND definition_logical_id = $6
        AND actor_kind = $7 AND actor_id = $8 AND reason IS NOT DISTINCT FROM $9
        AND confidence IS NOT DISTINCT FROM $10 AND metadata = $11::jsonb
        AND snapshot_record_id IS NOT DISTINCT FROM $12`,
      [input.namespace, input.predicate, input.category, input.source.recordId, input.target.recordId, input.definition.definitionLogicalId, input.actor.kind, input.actor.id, input.reason ?? null, input.confidence ?? null, JSON.stringify(input.metadata ?? {}), input.snapshotRef?.recordId ?? null],
    );
    if (rows.length !== 1) return rows.length > 1;
    const evidence = await tx.query<{ evidence_namespace: string; evidence_logical_id: string; evidence_record_id: string; ordinal: number }>(
      'SELECT evidence_namespace, evidence_logical_id, evidence_record_id, ordinal FROM assertion_evidence_refs WHERE assertion_id = $1 ORDER BY ordinal', [rows[0].assertion_id],
    );
    const expected = input.evidenceRefs ?? [];
    return evidence.length === expected.length && evidence.every((row, ordinal) => row.ordinal === ordinal && row.evidence_namespace === expected[ordinal].namespace && row.evidence_logical_id === expected[ordinal].logicalId && row.evidence_record_id === expected[ordinal].recordId);
  }

  async get(assertionId: string): Promise<RelationshipAssertion | null> {
    const rows = await this.storage.query<AssertionRow>('SELECT * FROM relationship_assertions WHERE assertion_id = $1', [assertionId]);
    return rows[0] ? this.load(rows[0], this.storage) : null;
  }

  async list(query: RelationshipAssertionQuery): Promise<readonly RelationshipAssertion[]> {
    const params: unknown[] = []; const where: string[] = []; const add = (sql: string, value: unknown) => { params.push(value); where.push(sql.replace('?', `$${params.length}`)); };
    if (query.namespace) add('namespace = ?', query.namespace); if (query.predicate) add('predicate = ?', query.predicate); if (query.category) add('category = ?', query.category);
    if (query.source) add('source_record_id = ?', query.source.recordId); if (query.target) add('target_record_id = ?', query.target.recordId); if (query.snapshotRef) add('snapshot_record_id = ?', query.snapshotRef.recordId);
    const rows = await this.storage.query<AssertionRow>(`SELECT * FROM relationship_assertions ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at, assertion_id` , params);
    const asserted = query.evidenceRef ? await Promise.all(rows.map(async (row) => (await this.hasEvidence(row.assertion_id, query.evidenceRef!.recordId)) ? this.load(row, this.storage) : null)) : await Promise.all(rows.map((row) => this.load(row, this.storage)));
    return asserted.filter((value): value is RelationshipAssertion => value !== null);
  }

  private async hasEvidence(assertionId: string, recordId: string): Promise<boolean> { return (await this.storage.query('SELECT 1 FROM assertion_evidence_refs WHERE assertion_id = $1 AND evidence_record_id = $2', [assertionId, recordId])).length > 0; }
  private async load(row: AssertionRow, reader: Pick<StorageProvider, 'query'>): Promise<RelationshipAssertion> {
    const evidence = await reader.query<{ evidence_namespace: string; evidence_logical_id: string; evidence_record_id: string; version: number }>(
      `SELECT e.evidence_namespace, e.evidence_logical_id, e.evidence_record_id, rv.version FROM assertion_evidence_refs e
       JOIN record_versions rv ON rv.record_id = e.evidence_record_id WHERE e.assertion_id = $1 ORDER BY e.ordinal`, [row.assertion_id],
    );
    const sourceVersion = await versionFor(reader, row.source_record_id); const targetVersion = await versionFor(reader, row.target_record_id);
    const snapshotVersion = row.snapshot_record_id ? await versionFor(reader, row.snapshot_record_id) : undefined;
    const definitionVersion = await versionFor(reader, row.definition_record_id);
    return Object.freeze({ assertionId: row.assertion_id, namespace: row.namespace, predicate: row.predicate, category: row.category, source: { namespace: row.source_namespace, logicalId: row.source_logical_id, recordId: row.source_record_id, version: sourceVersion }, target: { namespace: row.target_namespace, logicalId: row.target_logical_id, recordId: row.target_record_id, version: targetVersion }, definition: { kind: 'namespace-exact' as const, namespace: row.namespace, definitionLogicalId: row.definition_logical_id, definitionVersion, moduleId: row.owner_module_id, moduleVersion: row.owner_module_version }, reason: row.reason ?? undefined, confidence: row.confidence === null ? undefined : Number(row.confidence), evidenceRefs: evidence.map((item) => Object.freeze({ namespace: item.evidence_namespace, logicalId: item.evidence_logical_id, recordId: item.evidence_record_id, version: item.version })), snapshotRef: row.snapshot_record_id && row.snapshot_namespace && row.snapshot_logical_id && snapshotVersion ? { namespace: row.snapshot_namespace, logicalId: row.snapshot_logical_id, recordId: row.snapshot_record_id, version: snapshotVersion } : undefined, actor: { kind: row.actor_kind, id: row.actor_id }, metadata: row.metadata, state: 'active', createdAt: new Date(row.created_at).toISOString(), crossNamespace: row.cross_namespace === true ? true : undefined });
  }
  private async lock(tx: StorageProviderTx, assertion: AssertionInput): Promise<void> { await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`assertion:${createHash('sha256').update(canonicalJson(assertion)).digest('hex')}`]); }
}
class DerivedRetrievalDocumentInvalidator implements AssertionWriteObserver {
  constructor(private readonly documents: PostgresDerivedRetrievalDocumentRepository) {}
  async afterCreateInTransaction(tx: StorageProviderTx, assertion: RelationshipAssertion): Promise<void> {
    await this.documents.invalidateActiveInNamespaceInTransaction(tx, assertion.namespace, assertion.assertionId, assertion.createdAt);
  }
}
async function versionFor(reader: Pick<StorageProvider, 'query'>, recordId: string): Promise<number> { const rows = await reader.query<{ version: number }>('SELECT version FROM record_versions WHERE record_id = $1', [recordId]); if (!rows[0]) throw new Error(`Assertion record version ${recordId} was not found.`); return rows[0].version; }
async function exactRecordId(reader: Pick<StorageProviderTx, 'query'>, namespace: string, logicalId: string, version: number): Promise<string> { const rows = await reader.query<{ record_id: string }>('SELECT record_id FROM record_versions WHERE namespace = $1 AND logical_id = $2 AND version = $3', [namespace, logicalId, version]); if (!rows[0]) throw new Error(`Assertion definition ${namespace}/${logicalId}@${version} was not found.`); return rows[0].record_id; }
function canonicalJson(value: unknown): string { if (value === null || typeof value === 'boolean' || typeof value === 'string' || typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; if (typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>).filter(([, item]) => item !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`; throw new Error('Assertion lock key requires JSON-compatible data.'); }