import { describe, expect, it } from 'vitest';

import type { EvidenceApplicabilityRequest } from '../../../src/core/applicability/contracts.js';
import type { DerivedRetrievalDocument } from '../../../src/core/retrieval/contracts.js';

const document: DerivedRetrievalDocument = {
  documentId: 'derived_1', namespace: 'work', content: 'artifact --implements--> requirement',
  sourceWatermark: '1', sourceAssertionIds: ['assert_1'], sourceVersionIds: ['rec_artifact', 'rec_requirement'],
  validScope: {}, transactionScope: {}, embeddingProvider: 'test', embeddingModel: 'model',
  embeddingDimensions: 1536, embeddingTextHash: 'sha256:0000000000000000000000000000000000000000000000000000000000000000',
  algorithmVersion: 'generic-v1', createdAt: '2026-09-14T00:00:00.000Z', state: 'active',
};

describe('derived retrieval document evidence boundary', () => {
  it('cannot supply the assertion definition/actor/exact endpoint contract required by applicability', () => {
    const candidate: Partial<EvidenceApplicabilityRequest> = { evidence: [], currentSubjects: [] };
    expect('definition' in document).toBe(false);
    expect('actor' in document).toBe(false);
    expect('source' in document).toBe(false);
    expect('target' in document).toBe(false);
    expect(candidate.assertion).toBeUndefined();
  });
});