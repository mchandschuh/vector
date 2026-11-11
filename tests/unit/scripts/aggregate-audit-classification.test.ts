import { describe, expect, it } from 'vitest';
import { classifyAggregateAuditOutcome } from '../../../scripts/aggregate_audit_classification.js';

const blockedAudit = {
  aggregateFailureClassification: {
    status: 'blocked',
    reasonCode: 'PROVIDER_LIVE_EVIDENCE_REQUIRED',
    reason: 'Explicit independent live-provider evidence is required by the operator-owned Phase 08 gate.',
    markers: ['NOT PROMOTED PHASE_08', 'P8_LIVE_JAVASCRIPT_RUN_ID/P8_LIVE_JAVASCRIPT not supplied'],
  },
};

describe('aggregate audit failure classification', () => {
  it('classifies a declared provider prerequisite as blocked', () => {
    expect(classifyAggregateAuditOutcome(blockedAudit, {
      status: 1,
      stdout: 'FAIL N1: P8_LIVE_JAVASCRIPT_RUN_ID/P8_LIVE_JAVASCRIPT not supplied\nNOT PROMOTED PHASE_08',
      stderr: '',
    })).toMatchObject({ status: 'blocked', reasonCode: 'PROVIDER_LIVE_EVIDENCE_REQUIRED', firstFailingStep: 'N1' });
  });

  it('keeps a missing declared marker as an implementation failure', () => {
    expect(classifyAggregateAuditOutcome(blockedAudit, {
      status: 1,
      stdout: 'Error [ERR_MODULE_NOT_FOUND]: missing runtime module',
      stderr: '',
    })).toMatchObject({ status: 'failed', detail: 'exit 1', firstFailingStep: 'not reported by audit' });
  });

  it('reports successful child audits as passed', () => {
    expect(classifyAggregateAuditOutcome(blockedAudit, { status: 0, stdout: 'Audit result: PASS', stderr: '' })).toEqual({ status: 'passed' });
  });
});