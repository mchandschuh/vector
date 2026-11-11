import { describe, expect, it } from 'vitest';
import { sdlcReviewWorkflowContextProvider } from '../../src/ReviewWorkflowContextProvider.mjs';

const ref = (logicalId: string) => ({ namespace: 'team', logicalId, recordId: `${logicalId}-v1`, version: 1 });
const refs = ['candidate', 'snapshot', 'run', 'result', 'context', 'implementor-profile', 'reviewer-profile', 'repository'];
const target: any = { providerId: 'sdlc.independent-review-target', providerVersion: '1.0.0', target: ref('review'), versionDigest: `sha256:${'a'.repeat(64)}`, repositoryScope: { repository: ref('repository'), branch: 'main' } };

it('compiles bounded exact review context without acceptance authority', async () => {
  const input = { packetDigest: `sha256:${'b'.repeat(64)}`, branch: 'main', candidate: ref('candidate'), snapshot: ref('snapshot'), run: ref('run'), result: ref('result'), context: ref('context'), implementorProfile: ref('implementor-profile'), reviewerProfile: ref('reviewer-profile'), reviewerProfileId: 'sdlc.independent-reviewer@1', readOnlyToolOperationIds: ['review.packet.read'] , repository: ref('repository') };
  const review = { ref: ref('review'), logicalType: 'review', payload: {}, metadata: { sdlcIndependentReview: { packetDigest: input.packetDigest, packet: input } } };
  const records = { getExact: async (requested: any) => requested.logicalId === 'review' ? review : { ref: requested, logicalType: refs.includes(requested.logicalId) ? 'reference' : 'missing', payload: {} } };
  const result = await sdlcReviewWorkflowContextProvider.compileContext(target, records);
  expect(result).toMatchObject({ status: 'compiled', compiler: { id: 'sdlc-independent-review-context' } });
  expect(JSON.stringify(result)).not.toContain('claimToken');
});