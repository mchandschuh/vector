import { describe, expect, it, vi } from 'vitest';
import { createFeatureContextCommands } from '../../src/FeatureContextCommands.mjs';
import { createFeatureReadinessCommands } from '../../src/FeatureReadinessCommands.mjs';

const featureRef = { namespace: 'team', logicalId: 'feature.portal', recordId: 'feature-v1', version: 1 };
const feature = { ...featureRef, logicalType: 'feature', isCurrent: true, payload: { status: 'draft', owner: 'owner', credentials: { token: 'secret-value' } } };
const records = { getHistory: vi.fn(async (logicalId: string) => logicalId === 'feature.portal' ? [feature] : logicalId === 'review.portal' ? [{ namespace: 'team', logicalId, recordId: 'review-v1', version: 1, logicalType: 'review', isCurrent: true, payload: { disposition: 'commented' } }] : logicalId === 'requirement.portal' ? [{ namespace: 'team', logicalId, recordId: 'requirement-v1', version: 1, logicalType: 'requirement', isCurrent: true, payload: { status: 'draft' } }] : []) };
const relationships = { listByRecord: vi.fn(async () => [{ relationshipId: 'rel-1', relationshipType: 'contains', category: 'logical', fromLogicalId: 'feature.portal', fromRecordId: 'feature-v1', toLogicalId: 'requirement.portal', toRecordId: 'requirement-v1', endpointVersions: { source: { capturedVersion: 1 }, target: { capturedVersion: 1 } } }]), listIncoming: vi.fn(async () => [{ relationshipId: 'review-edge', relationshipType: 'reviewOf', fromLogicalId: 'review.portal', fromRecordId: 'review-v1', endpointVersions: { source: { capturedVersion: 1 } } }]) };
const context = (overrides = {}) => ({ namespace: 'team', clock: { now: () => '2026-10-01T00:00:00Z' }, records, relationships, mutationPlans: { execute: vi.fn(), validate: vi.fn() }, ...overrides });

describe('B0051 bounded feature context and readiness', () => {
  it('returns deterministic bounded redacted context with omissions and digest without writes', async () => {
    const [command] = createFeatureContextCommands();
    const result = await command.run({ featureRef, maxNodes: 1, maxPaths: 1 }, context());
    expect(result).toMatchObject({ status: 'compiled', authoritative: false, persistent: false, feature: featureRef, redactions: expect.any(Array), contextDigest: expect.stringMatching(/^sha256:/) });
    expect(result.featurePayload.credentials).toBeUndefined();
    expect(result.relationships).toHaveLength(1);
  });

  it('reports non-authoritative deterministic readiness blockers and never mutates Workflow or feature state', async () => {
    const [command] = createFeatureReadinessCommands();
    const read = context();
    const result = await command.run({ featureRef }, read);
    expect(result).toMatchObject({ status: 'blocked', authoritative: false, persistent: false, workflowEligible: false, finalizationAuthorized: false, blockers: expect.arrayContaining([expect.objectContaining({ code: 'FEATURE_NOT_ACTIVE' })]) });
    expect(read.mutationPlans.execute).not.toHaveBeenCalled();
  });

  it('keeps blocker ordering stable and surfaces exact review citations', async () => {
    const [command] = createFeatureReadinessCommands();
    const result = await command.run({ featureRef }, context());
    expect(result.blockers.map((blocker: { code: string }) => blocker.code)).toEqual(['FEATURE_NOT_ACTIVE', 'REVIEW_NOT_ACCEPTED']);
    expect(result.citations.reviews).toEqual([{ namespace: 'team', logicalId: 'review.portal', recordId: 'review-v1', version: 1 }]);
  });
});