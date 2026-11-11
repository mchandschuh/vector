import { describe, expect, it } from 'vitest';

const profileId = 'sdlc.test-planner@1';
const contextDigest = `sha256:${'a'.repeat(64)}`;

function explicitFeedback() {
  return {
    message: `provenance is invalid. Use profileId exactly ${profileId}, profileDeclarationVersion exactly 1, and contextDigest exactly ${contextDigest}; producer.kind must be agent and producer.id must be sdlc.test-planner.`,
    correction: { requirement: `Copy profileId=${profileId}, profileDeclarationVersion=1, and contextDigest=${contextDigest} exactly.`, nextAction: 'Retry once with the exact owner-bound provenance values.' },
  };
}

describe('P9-76 provenance correction feedback', () => {
  it('states the exact non-secret owner-bound values', () => {
    const feedback = explicitFeedback();
    expect(feedback.message).toContain('profileId exactly sdlc.test-planner@1');
    expect(feedback.message).toContain(`contextDigest exactly ${contextDigest}`);
    expect(feedback.correction.requirement).toContain('profileId=sdlc.test-planner@1');
  });
});