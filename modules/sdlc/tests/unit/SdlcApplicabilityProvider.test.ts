import { describe, expect, it } from 'vitest';
import { sdlcApplicabilityProvider } from '../../src/SdlcApplicabilityProvider.mjs';

const snapshot = { namespace: 'team', logicalId: 'snapshot', recordId: 's1', version: 1, payload: { completeness: 'complete' } };
const result = (outcome = 'passed') => ({ namespace: 'team', logicalId: 'result', recordId: 'r1', version: 1, payload: { outcome, artifact: { availability: 'available' } } });
const request = (overrides = {}) => ({ assertion: { predicate: 'supports', snapshotRef: { namespace: 'team', logicalId: 'snapshot', recordId: 's1', version: 1 }, source: { namespace: 'team', logicalId: 'result', recordId: 'r1', version: 1 }, target: { namespace: 'team', logicalId: 'claim', recordId: 'c1', version: 1 } }, evidence: [result()], snapshot, currentSubjects: [], ...overrides });
describe('SDLC exact evidence applicability provider', () => {
  it('requires exact complete snapshot, matching proof outcome, and current endpoint versions', async () => await expect(sdlcApplicabilityProvider.evaluate(request())).resolves.toMatchObject({ state: 'eligible', reasons: [expect.objectContaining({ code: 'SDLC_EXACT_SCOPE_ELIGIBLE' })] }));
  it('returns conservative states for snapshot mismatch, cancelled results, unavailable artifacts, and stale subject versions', async () => {
    await expect(sdlcApplicabilityProvider.evaluate(request({ snapshot: { ...snapshot, recordId: 'other' } }))).resolves.toMatchObject({ state: 'inapplicable' });
    await expect(sdlcApplicabilityProvider.evaluate(request({ evidence: [result('cancelled')] }))).resolves.toMatchObject({ state: 'associated' });
    await expect(sdlcApplicabilityProvider.evaluate(request({ evidence: [{ ...result(), payload: { outcome: 'passed', artifact: { availability: 'expired' } } }] }))).resolves.toMatchObject({ state: 'unverifiable' });
    await expect(sdlcApplicabilityProvider.evaluate(request({ currentSubjects: [{ ...snapshot, logicalId: 'claim', recordId: 'c2' }] }))).resolves.toMatchObject({ state: 'stale' });
  });
  it('requires declared exact test/tool/environment scope, authority, and verification when the assertion policy asks for them', async () => {
    const scope = { testVersion: 'test@1', toolVersion: 'vitest@1', claimVersion: 'claim@1', platform: 'linux', configuration: 'ci' };
    const strict = request({ assertion: { ...request().assertion, metadata: { sdlcScope: scope, requiredSourceAuthority: { system: 'ci', externalId: '42' }, verificationRequired: true } } });
    await expect(sdlcApplicabilityProvider.evaluate(strict)).resolves.toMatchObject({ state: 'associated' });
    const scoped = { ...result(), payload: { outcome: 'passed', artifact: { availability: 'available' }, sdlcScope: scope, sourceAuthority: { system: 'ci', externalId: '42' }, verification: { state: 'verified' } } };
    await expect(sdlcApplicabilityProvider.evaluate({ ...strict, evidence: [scoped] })).resolves.toMatchObject({ state: 'eligible' });
    await expect(sdlcApplicabilityProvider.evaluate({ ...strict, evidence: [{ ...scoped, payload: { ...scoped.payload, sdlcScope: { ...scope, platform: 'darwin' } } }] })).resolves.toMatchObject({ state: 'inapplicable' });
  });
});