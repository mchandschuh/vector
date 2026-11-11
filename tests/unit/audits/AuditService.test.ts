import { describe, expect, it } from 'vitest';
import { AuditService } from '../../../src/core/audits/AuditService.js';

describe('AuditService', () => {
  it('selects loaded providers deterministically, filters stable rule IDs, and counts severities', async () => {
    const modules = { getAll: () => [{ module: { id: 'z', schemas: [{ targetLogicalType: 'z-type' }], auditProviders: [{ id: 'z.p', audit: async () => [{ ruleId: 'rule.z', owner: 'module:z', severity: 'warning' as const, code: 'Z', message: 'z' }] }] } }, { module: { id: 'a', schemas: [{ targetLogicalType: 'a-type' }], auditProviders: [{ id: 'a.p', audit: async () => [{ ruleId: 'rule.a', owner: 'module:a', severity: 'error' as const, code: 'A', message: 'a' }] }] } }] } as never;
    const service = new AuditService(modules, { lint: async () => ({ namespace: 'n', findings: [] }) } as never, { list: async () => [{ logicalId: 'a_1', logicalType: 'a-type' }, { logicalId: 'z_1', logicalType: 'z-type' }] });
    await expect(service.run('team')).resolves.toEqual({ namespace: 'team', findings: [expect.objectContaining({ ruleId: 'rule.a' }), expect.objectContaining({ ruleId: 'rule.z' })], summary: { error: 1, warning: 1, info: 0 } });
    await expect(service.run('team', ['rule.z'])).resolves.toMatchObject({ findings: [expect.objectContaining({ ruleId: 'rule.z' })], summary: { error: 0, warning: 1, info: 0 } });
  });

  it('runs a module provider only for its owned record types and reports unknown/ambiguous ownership', async () => {
    let calls = 0;
    const provider = { id: 'sdlc.audit', audit: async () => { calls++; return []; } };
    const modules = { getAll: () => [{ module: { id: 'sdlc', schemas: [{ targetLogicalType: 'requirement' }], auditProviders: [provider] } }, { module: { id: 'other', schemas: [{ targetLogicalType: 'requirement' }], auditProviders: [] } }] } as never;
    const service = new AuditService(modules, { lint: async () => ({ namespace: 'n', findings: [] }) } as never, { list: async () => [{ logicalId: 'generic_1', logicalType: 'generic' }, { logicalId: 'req_1', logicalType: 'requirement' }] });
    const report = await service.run('team');
    expect(calls).toBe(0); expect(report.findings.map((finding) => finding.code)).toEqual(['AMBIGUOUS_RECORD_TYPE_OWNER', 'UNKNOWN_RECORD_TYPE_OWNER']);
  });
});