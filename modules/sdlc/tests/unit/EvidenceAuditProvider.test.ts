import { describe, expect, it } from 'vitest';
import { evidenceAuditProvider } from '../../src/EvidenceAuditProvider.mjs';

describe('SDLC evidence audit provider', () => {
  it('keeps unverified and unavailable material visible by exact identity', async () => {
    const findings = await evidenceAuditProvider.audit({ records: [{ logicalId: 'e', logicalType: 'evidence', version: 3, payload: { verification: { state: 'verified' }, artifact: { availability: 'expired' } } }] });
    expect(findings.map((item) => `${item.ruleId}:${item.code}`)).toEqual(['sdlc.query.unavailable-material:EVIDENCE_MATERIAL_UNAVAILABLE', 'sdlc.evidence.applicability:VERIFIED_UNAVAILABLE_MATERIAL']);
    expect(findings.every((item) => item.affectedRefs[0] === 'e@3')).toBe(true);
  });

  it('reports every Phase 2 observation concern without exposing secret material', async () => {
    const findings = await evidenceAuditProvider.audit({ records: [
      { logicalId: 'requirement', logicalType: 'requirement', version: 2, payload: { evidenceState: 'unverifiable' } },
      { logicalId: 'work', logicalType: 'work-item', version: 4, payload: { status: 'completed' } },
      { logicalId: 'evidence', logicalType: 'evidence', version: 1, payload: { verification: { state: 'unverified' }, applicability: { state: 'stale' }, conflict: true } },
      { logicalId: 'review', logicalType: 'review', version: 1, payload: { invalidationState: 'invalidated' } },
      { logicalId: 'snapshot', logicalType: 'code-snapshot', version: 1, payload: { environment: { API_TOKEN: 'redacted-value' } } },
    ] });
    expect(findings.map((item) => `${item.ruleId}:${item.code}`)).toEqual([
      'sdlc.trace.unsupported-claim:CLAIM_WITHOUT_ELIGIBLE_EVIDENCE',
      'sdlc.trace.work-output:COMPLETED_WORK_WITHOUT_OUTPUT',
      'sdlc.evidence.unverified:EVIDENCE_NOT_VERIFIED',
      'sdlc.evidence.stale:EVIDENCE_STALE',
      'sdlc.evidence.conflict:CONFLICTING_EVIDENCE',
      'sdlc.review.invalidated:REVIEW_INVALIDATED',
      'sdlc.capture.secret-redaction:SECRET_MATERIAL_RETAINED',
    ]);
    expect(findings.find((item) => item.code === 'SECRET_MATERIAL_RETAINED')).toMatchObject({ details: { redacted: true } });
    expect(JSON.stringify(findings)).not.toContain('redacted-value');
    expect(findings.every((item) => item.reasonCode === item.code && item.exactRefs?.[0] === item.affectedRefs?.[0] && item.queryBasis && item.proof && item.recovery)).toBe(true);
  });
});