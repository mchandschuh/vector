import { describe, expect, it } from 'vitest';
import { sdlcEligibleScopedWorkContextProvider } from '../../src/EligibleScopedWorkContextProvider.mjs';

const ref = (logicalId: string) => ({ namespace: 'team', logicalId, recordId: `${logicalId}-v1`, version: 1 });
const target: any = { providerId: 'sdlc.eligible-scoped-work', providerVersion: '1.0.0', target: ref('work'), versionDigest: `sha256:${'a'.repeat(64)}`, repositoryScope: { repository: ref('repository'), branch: 'main' }, executionRequirement: { requirementVersion: '1', requirementDigest: `sha256:${'a'.repeat(64)}`, profileId: 'sdlc.hello-world-implementor@1', profileDeclarationVersion: 1, requiredCapabilityIds: ['cap.hello-world.implement'], providerId: 'sdlc.eligible-scoped-work', providerVersion: '1.0.0' } };
const input = { owner: { kind: 'human', id: 'owner' }, scope: { repository: ref('repository'), branch: 'main' }, policy: ref('policy'), gates: [{ id: 'requirements', refs: [ref('requirement')] }], executionRequirement: target.executionRequirement };

describe('eligible scoped-work context provider', () => {
  it('compiles bounded exact implementor context without executor or claim authority', async () => {
    const work = { ref: ref('work'), logicalType: 'work-item', title: 'Hello World successor', payload: { extensions: { 'sdlc.eligible-scoped-work': input } } };
    const records = { getExact: async (requested: any) => requested.logicalId === 'work' ? work : { ref: requested, logicalType: 'reference', payload: {} } };
    const result = await sdlcEligibleScopedWorkContextProvider.compileContext(target, records);
    expect(result).toMatchObject({ status: 'compiled', target, compiler: { id: 'sdlc-eligible-scoped-work-context' } });
    expect(JSON.stringify(result)).not.toContain('claimToken');
  });
});