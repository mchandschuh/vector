import { describe, expect, it } from 'vitest';

import { repositoryAliasAuditProvider } from '../../src/RepositoryAliasAuditProvider.mjs';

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
  metadata: {},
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

describe('repositoryAliasAuditProvider (P4-10)', () => {
  it('exports a stable id and an audit function', () => {
    expect(repositoryAliasAuditProvider.id).toBe('sdlc.repository-alias-audit');
    expect(typeof repositoryAliasAuditProvider.audit).toBe('function');
  });

  it('emits one ALIAS_COLLISION_DETECTED finding per unreviewed collision', () => {
    const records = [aliasRecord(), candidateRecord()];
    const findings = repositoryAliasAuditProvider.audit({ records });
    expect(findings).toHaveLength(1);
    const [finding] = findings;
    expect(finding.ruleId).toBe('sdlc.collision.alias-candidate');
    expect(finding.owner).toBe('module:sdlc');
    expect(finding.severity).toBe('warning');
    expect(finding.code).toBe('ALIAS_COLLISION_DETECTED');
    expect(finding.reasonCode).toBe('ALIAS_COLLISION_DETECTED');
    expect(finding.affectedRefs).toEqual(['lib-auth-mirror:auth-sdk-alias@current', 'lib-auth:auth-sdk@current']);
    expect(finding.exactRefs).toEqual(finding.affectedRefs);
    expect(finding.queryBasis).toMatch(/provider/i);
    expect(finding.recovery).toMatch(/sdlc alias merge/);
    expect(finding.proof.kind).toBe('current-payload-query');
    expect(finding.details.provider).toBe('github');
    expect(finding.details.normalizedUrl).toBe('https://github.com/org/auth-sdk');
    expect(finding.details.matchKind).toBe('url-and-provider');
  });

  it('emits nothing when the alias is confirmed-duplicate', () => {
    const records = [aliasRecord({ reconciliationStatus: 'confirmed-duplicate' }), candidateRecord()];
    const findings = repositoryAliasAuditProvider.audit({ records });
    expect(findings).toEqual([]);
  });

  it('emits nothing when there is no candidate in the canonical namespace', () => {
    const records = [aliasRecord()];
    const findings = repositoryAliasAuditProvider.audit({ records });
    expect(findings).toEqual([]);
  });

  it('emits nothing for non-array input', () => {
    expect(repositoryAliasAuditProvider.audit({ records: undefined as unknown as unknown[] })).toEqual([]);
    expect(repositoryAliasAuditProvider.audit({ records: null as unknown as unknown[] })).toEqual([]);
    expect(repositoryAliasAuditProvider.audit({ records: 'no' as unknown as unknown[] })).toEqual([]);
  });

  it('returns a frozen array of frozen findings', () => {
    const records = [aliasRecord(), candidateRecord()];
    const findings = repositoryAliasAuditProvider.audit({ records });
    expect(Object.isFrozen(findings)).toBe(true);
    for (const finding of findings) expect(Object.isFrozen(finding)).toBe(true);
  });
});