import { describe, expect, it } from 'vitest';

import { detectAliasCollisions } from '../../src/RepositoryAliasDetection.mjs';

const aliasRecord = ({
  namespace = 'lib-auth-mirror',
  logicalId = 'auth-sdk-alias',
  provider = 'github',
  aliasUrl = 'https://github.com/org/auth-sdk',
  reconciliationStatus = 'unreviewed',
  canonicalCandidate = { namespace: 'lib-auth', logicalId: 'auth-sdk' },
} = {}) => ({
  namespace,
  logicalId,
  logicalType: 'repository-alias',
  version: 1,
  payload: {
    canonicalCandidate,
    aliasUrl,
    provider,
    reconciliationStatus,
  },
  metadata: { timestamp: '2026-09-11T00:00:00.000Z' },
});

const candidateRecord = ({
  namespace = 'lib-auth',
  logicalId = 'auth-sdk',
  logicalType = 'external-dependency',
  provider = 'github',
  aliasUrl = 'https://github.com/org/auth-sdk',
} = {}) => ({
  namespace,
  logicalId,
  logicalType,
  version: 1,
  payload: { provider, aliasUrl, version: '1.0.0' },
  metadata: {},
});

describe('detectAliasCollisions (P4-10)', () => {
  it('returns an empty array when no records are supplied', () => {
    expect(detectAliasCollisions([])).toEqual([]);
  });

  it('returns an empty array when no alias is supplied', () => {
    expect(detectAliasCollisions([candidateRecord()])).toEqual([]);
  });

  it('returns an empty array when no candidate is supplied', () => {
    expect(detectAliasCollisions([aliasRecord()])).toEqual([]);
  });

  it('returns an empty array when the alias is already confirmed-duplicate', () => {
    const records = [aliasRecord({ reconciliationStatus: 'confirmed-duplicate' }), candidateRecord()];
    expect(detectAliasCollisions(records)).toEqual([]);
  });

  it('returns an empty array when the alias is confirmed-distinct', () => {
    const records = [aliasRecord({ reconciliationStatus: 'confirmed-distinct' }), candidateRecord()];
    expect(detectAliasCollisions(records)).toEqual([]);
  });

  it('returns one collision finding when the identity keys match in the canonical namespace', () => {
    const records = [aliasRecord(), candidateRecord()];
    const findings = detectAliasCollisions(records);
    expect(findings).toHaveLength(1);
    const [finding] = findings;
    expect(finding.aliasRef).toEqual({ namespace: 'lib-auth-mirror', logicalId: 'auth-sdk-alias' });
    expect(finding.canonicalCandidateRef).toEqual({ namespace: 'lib-auth', logicalId: 'auth-sdk' });
    expect(finding.provider).toBe('github');
    expect(finding.normalizedUrl).toBe('https://github.com/org/auth-sdk');
    expect(finding.matchKind).toBe('url-and-provider');
    expect(finding.reasonCode).toBe('ALIAS_COLLISION_DETECTED');
    expect(typeof finding.recovery).toBe('string');
    expect(finding.recovery).toMatch(/sdlc alias merge/);
  });

  it('detects a normalized URL collision regardless of trailing slash + uppercase host', () => {
    const alias = aliasRecord({ aliasUrl: 'HTTPS://GitHub.com/org/auth-sdk/' });
    const candidate = candidateRecord({ aliasUrl: 'https://github.com/org/auth-sdk' });
    const findings = detectAliasCollisions([alias, candidate]);
    expect(findings).toHaveLength(1);
    expect(findings[0].normalizedUrl).toBe('https://github.com/org/auth-sdk');
  });

  it('detects a collision against a component record (not only external-dependency)', () => {
    const records = [aliasRecord(), candidateRecord({ logicalType: 'component' })];
    expect(detectAliasCollisions(records)).toHaveLength(1);
  });

  it('detects a collision against a repository record', () => {
    const records = [aliasRecord(), candidateRecord({ logicalType: 'repository' })];
    expect(detectAliasCollisions(records)).toHaveLength(1);
  });

  it('returns no collision when only the provider matches but the URL differs', () => {
    const records = [aliasRecord(), candidateRecord({ aliasUrl: 'https://github.com/org/other-package' })];
    expect(detectAliasCollisions(records)).toEqual([]);
  });

  it('returns no collision when the URL matches but the provider differs', () => {
    const records = [aliasRecord({ provider: 'github' }), candidateRecord({ provider: 'gitlab' })];
    expect(detectAliasCollisions(records)).toEqual([]);
  });

  it('ignores alias records missing provider or aliasUrl', () => {
    const records = [aliasRecord({ provider: '' }), candidateRecord()];
    expect(detectAliasCollisions(records)).toEqual([]);
    const records2 = [aliasRecord({ aliasUrl: '' }), candidateRecord()];
    expect(detectAliasCollisions(records2)).toEqual([]);
  });

  it('ignores alias records missing a canonicalCandidate', () => {
    const records = [{ ...aliasRecord(), payload: { ...aliasRecord().payload, canonicalCandidate: undefined } }, candidateRecord()];
    expect(detectAliasCollisions(records)).toEqual([]);
  });

  it('sorts findings deterministically by (alias namespace, alias logicalId, canonical namespace, canonical logicalId)', () => {
    const a1 = aliasRecord({ namespace: 'ns-a', logicalId: 'alpha', canonicalCandidate: { namespace: 'ns-x', logicalId: 'aa' } });
    const c1 = candidateRecord({ namespace: 'ns-x', logicalId: 'aa', logicalType: 'external-dependency' });
    const a2 = aliasRecord({ namespace: 'ns-b', logicalId: 'beta', canonicalCandidate: { namespace: 'ns-x', logicalId: 'bb' } });
    const c2 = candidateRecord({ namespace: 'ns-x', logicalId: 'bb', logicalType: 'external-dependency' });
    const a3 = aliasRecord({ namespace: 'ns-a', logicalId: 'gamma', canonicalCandidate: { namespace: 'ns-y', logicalId: 'cc' } });
    const c3 = candidateRecord({ namespace: 'ns-y', logicalId: 'cc', logicalType: 'external-dependency' });
    const firstRun = detectAliasCollisions([a1, c1, a2, c2, a3, c3]);
    const secondRun = detectAliasCollisions([a3, c3, a2, c2, a1, c1]);
    expect(firstRun).toEqual(secondRun);
    expect(firstRun.map((f) => `${f.aliasRef.namespace}/${f.aliasRef.logicalId}`)).toEqual(['ns-a/alpha', 'ns-a/gamma', 'ns-b/beta']);
  });

  it('does not mutate its inputs', () => {
    const alias = aliasRecord();
    const candidate = candidateRecord();
    const records = [alias, candidate];
    const snapshot = JSON.parse(JSON.stringify(records));
    detectAliasCollisions(records);
    expect(JSON.parse(JSON.stringify(records))).toEqual(snapshot);
  });

  it('returns a frozen array', () => {
    const findings = detectAliasCollisions([aliasRecord(), candidateRecord()]);
    expect(Object.isFrozen(findings)).toBe(true);
    for (const finding of findings) expect(Object.isFrozen(finding)).toBe(true);
  });

  it('returns an empty array for non-array input', () => {
    expect(detectAliasCollisions(undefined as unknown as unknown[])).toEqual([]);
    expect(detectAliasCollisions(null as unknown as unknown[])).toEqual([]);
    expect(detectAliasCollisions('not-an-array' as unknown as unknown[])).toEqual([]);
  });
});