import { describe, expect, it } from 'vitest';

import { proxyMergeAttributionAuditProvider } from '../../src/ProxyMergeAttributionAuditProvider.mjs';

const aliasRecord = ({
  namespace = 'lib-auth-mirror',
  logicalId = 'auth-sdk-alias',
  reconciliationStatus = 'confirmed-duplicate',
  mergedInto = {
    canonicalRef: { namespace: 'lib-auth', logicalId: 'auth-sdk' },
    actor: 'sdlc-agent',
    reason: 'duplicate proxy merge',
    beforeIdentity: { namespace, logicalId, version: 1 },
    afterIdentity: { namespace, logicalId, version: 2 },
    mergedAt: '2026-09-10T00:00:00.000Z',
  },
} = {}) => ({
  namespace,
  logicalId,
  logicalType: 'repository-alias',
  version: 2,
  payload: { reconciliationStatus },
  metadata: { audit: { mergedInto } },
});

describe('proxyMergeAttributionAuditProvider (P4-11)', () => {
  it('exports a stable id and an audit function', () => {
    expect(proxyMergeAttributionAuditProvider.id).toBe('sdlc.proxy-merge-attribution-audit');
    expect(typeof proxyMergeAttributionAuditProvider.audit).toBe('function');
  });

  it('emits one PROXY_MERGE_NOT_ATTRIBUTED finding when a confirmed-duplicate alias is missing an attribution field', () => {
    const { mergedInto, ...rest } = aliasRecord();
    const incomplete: Record<string, unknown> = { ...mergedInto };
    delete incomplete.actor;
    const records = [{ ...rest, metadata: { audit: { mergedInto: incomplete } } }];
    const findings = proxyMergeAttributionAuditProvider.audit({ records });
    expect(findings).toHaveLength(1);
    const [finding] = findings;
    expect(finding.ruleId).toBe('sdlc.proxy.merge-attribution');
    expect(finding.owner).toBe('module:sdlc');
    expect(finding.severity).toBe('error');
    expect(finding.code).toBe('PROXY_MERGE_NOT_ATTRIBUTED');
    expect(finding.reasonCode).toBe('PROXY_MERGE_NOT_ATTRIBUTED');
    expect(finding.affectedRefs).toEqual(['lib-auth-mirror:auth-sdk-alias@2']);
    expect(finding.exactRefs).toEqual(finding.affectedRefs);
    expect(finding.queryBasis).toMatch(/reconciliationStatus/iu);
    expect(finding.recovery).toMatch(/sdlc alias merge/);
    expect(finding.proof.kind).toBe('current-payload-query');
    expect(finding.details.missingFields).toContain('actor');
    expect(finding.details.reconciliationStatus).toBe('confirmed-duplicate');
  });

  it('reports each missing field when multiple attribution fields are absent', () => {
    const records = [aliasRecord({ mergedInto: { canonicalRef: { namespace: 'lib-auth', logicalId: 'auth-sdk' }, reason: 'partial' } })];
    const findings = proxyMergeAttributionAuditProvider.audit({ records });
    expect(findings).toHaveLength(1);
    const missing = findings[0].details.missingFields as readonly string[];
    expect(missing).toEqual(expect.arrayContaining(['actor', 'beforeIdentity', 'afterIdentity', 'mergedAt']));
  });

  it('emits nothing when all four attribution fields are present', () => {
    const findings = proxyMergeAttributionAuditProvider.audit({ records: [aliasRecord()] });
    expect(findings).toEqual([]);
  });

  it('emits nothing for unreviewed aliases', () => {
    const findings = proxyMergeAttributionAuditProvider.audit({ records: [aliasRecord({ reconciliationStatus: 'unreviewed' })] });
    expect(findings).toEqual([]);
  });

  it('emits nothing for confirmed-distinct aliases', () => {
    const findings = proxyMergeAttributionAuditProvider.audit({ records: [aliasRecord({ reconciliationStatus: 'confirmed-distinct' })] });
    expect(findings).toEqual([]);
  });

  it('emits nothing for non-repository-alias logical types', () => {
    const record = { ...aliasRecord(), logicalType: 'component' };
    const findings = proxyMergeAttributionAuditProvider.audit({ records: [record] });
    expect(findings).toEqual([]);
  });

  it('emits nothing for non-array input and returns a frozen array of frozen findings otherwise', () => {
    expect(proxyMergeAttributionAuditProvider.audit({ records: undefined as unknown as unknown[] })).toEqual([]);
    expect(proxyMergeAttributionAuditProvider.audit({ records: null as unknown as unknown[] })).toEqual([]);
    expect(proxyMergeAttributionAuditProvider.audit({ records: 'no' as unknown as unknown[] })).toEqual([]);
    const findings = proxyMergeAttributionAuditProvider.audit({ records: [aliasRecord({ mergedInto: { canonicalRef: { namespace: 'lib-auth', logicalId: 'auth-sdk' } } })] });
    expect(Object.isFrozen(findings)).toBe(true);
    for (const finding of findings) expect(Object.isFrozen(finding)).toBe(true);
  });
});
