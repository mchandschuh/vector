import type { Clock } from '../contracts/Clock.js';
import type { IdGenerator } from '../contracts/IdGenerator.js';
import type { StorageProvider } from '../contracts/StorageProvider.js';
import type { RelationshipAssertionFacade } from '../assertions/contracts.js';
import { DenyAllCrossNamespacePolicy, type CrossNamespaceAuthorizationPolicy } from '../relationships/crossNamespacePolicy.js';
import { embeddingTextHash } from '../embeddings/EmbeddingIdentity.js';
import type {
  DerivedRetrievalDocument,
  DerivedRetrievalDocumentFacade,
  DerivedRetrievalDocumentRepository,
  DerivedRetrievalDocumentState,
  MaterializeDerivedRetrievalDocumentInput,
} from './contracts.js';

/** Generic, deterministic relationship-context materializer; it does not interpret module vocabulary. */
export class DerivedRetrievalDocumentService implements DerivedRetrievalDocumentFacade {
  constructor(
    private readonly storage: Pick<StorageProvider, 'query'>,
    private readonly assertions: RelationshipAssertionFacade,
    private readonly documents: DerivedRetrievalDocumentRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly policy: CrossNamespaceAuthorizationPolicy = new DenyAllCrossNamespacePolicy(),
  ) {}

  async materialize(input: MaterializeDerivedRetrievalDocumentInput): Promise<DerivedRetrievalDocument> {
    const assertionIds = [...new Set(input.sourceAssertionIds)].sort();
    if (!input.namespace.trim() || assertionIds.length === 0 || assertionIds.some((id) => !id.trim())) throw new Error('Derived retrieval document namespace and source assertion IDs are required.');
    const assertions = await Promise.all(assertionIds.map((assertionId) => this.assertions.get(assertionId)));
    if (assertions.some((assertion) => assertion.namespace !== input.namespace)) throw new Error('Derived retrieval document source assertions must belong to its namespace.');
    for (const assertion of assertions) for (const endpoint of [assertion.source, assertion.target]) {
      if (endpoint.namespace !== input.namespace) {
        const decision = await this.policy.canTraverse({ requestingNamespace: input.namespace, target: { namespace: endpoint.namespace, logicalId: endpoint.logicalId } });
        if (!decision.allowed) throw new Error(`Derived retrieval document cross-namespace source is denied: ${decision.reasonCode ?? 'CROSS_NAMESPACE_POLICY_DENIED'}.`);
      }
    }
    const definitionRecordIds = await Promise.all(assertions.map(async (assertion) => {
      const rows = await this.storage.query<{ record_id: string }>(
        'SELECT record_id FROM record_versions WHERE namespace = $1 AND logical_id = $2 AND version = $3',
        [assertion.definition.namespace, assertion.definition.definitionLogicalId, assertion.definition.definitionVersion],
      );
      if (!rows[0]?.record_id) throw new Error('Derived retrieval document source definition version is unavailable.');
      return rows[0].record_id;
    }));
    const versions = [...new Set(assertions.flatMap((assertion, index) => [
      assertion.source.recordId, assertion.target.recordId,
      definitionRecordIds[index],
      ...(assertion.evidenceRefs?.map((ref) => ref.recordId) ?? []),
      ...(assertion.snapshotRef ? [assertion.snapshotRef.recordId] : []),
    ]))].sort();
    const watermarkRows = await this.storage.query<{ source_watermark: string }>(
      'SELECT MAX(ingestion_sequence)::text AS source_watermark FROM relationship_assertions WHERE assertion_id = ANY($1::text[])',
      [assertionIds],
    );
    const sourceWatermark = watermarkRows[0]?.source_watermark;
    if (!sourceWatermark) throw new Error('Derived retrieval document source assertions have no durable watermark.');
    const content = assertions.map((assertion) => `${assertion.source.logicalId} --${assertion.predicate}--> ${assertion.target.logicalId}`).join('\n');
    if (input.embeddingTextHash !== embeddingTextHash(content)) throw new Error('Derived retrieval document embedding text hash does not match generated content.');
    return this.documents.create({
      documentId: this.ids.generate('derived_'), namespace: input.namespace, content,
      sourceWatermark, sourceAssertionIds: assertionIds, sourceVersionIds: versions,
      validScope: input.validScope, transactionScope: input.transactionScope,
      embeddingProvider: input.embeddingProvider, embeddingModel: input.embeddingModel,
      embeddingDimensions: input.embeddingDimensions, embeddingTextHash: input.embeddingTextHash,
      algorithmVersion: input.algorithmVersion, createdAt: this.clock.now(),
    });
  }

  list(namespace: string, state?: DerivedRetrievalDocumentState): Promise<readonly DerivedRetrievalDocument[]> {
    return this.documents.list(namespace, state);
  }
}