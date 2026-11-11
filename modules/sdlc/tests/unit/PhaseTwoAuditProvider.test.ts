import { describe, expect, it } from 'vitest';
import { phaseTwoAuditProvider } from '../../src/PhaseTwoAuditProvider.mjs';

describe('Phase 2 SDLC audit provider', () => {
  it('reports every remaining audit-matrix invariant from an exact current observation', async () => {
    const findings = await phaseTwoAuditProvider.audit({ records: [
      { logicalId: 'snapshot', logicalType: 'code-snapshot', version: 1, payload: { canonicalDigest: {}, components: [], dirtyState: 'dirty' }, metadata: { audit: { baseCommitProof: true, recheck: 'input-changed' } } },
      { logicalId: 'commit', logicalType: 'git-commit-projection', version: 1, payload: {} },
      { logicalId: 'run', logicalType: 'execution-run', version: 1, payload: {}, metadata: { audit: { executionBoundary: false, retryState: 'executed-not-recorded', snapshotRequired: true } } },
      { logicalId: 'result', logicalType: 'execution-result', version: 1, payload: {}, metadata: { audit: { producerCount: 2 } } },
      { logicalId: 'evidence', logicalType: 'evidence', version: 1, payload: {}, metadata: { audit: { scopeOutcomeExact: false, verificationLineage: false, authorityValid: false } } },
      { logicalId: 'review', logicalType: 'review', version: 1, payload: { disposition: 'approved', reviewer: { kind: 'agent' } }, metadata: { audit: { findingsRevalidated: false } } },
      { logicalId: 'clarification', logicalType: 'clarification-request', version: 1, payload: {}, metadata: { audit: { linksTransitionValid: false, gateReceipt: { persisted: true, deterministic: false, completionPolicySatisfied: false } } } },
      { logicalId: 'query', logicalType: 'evidence', version: 1, payload: {}, metadata: { audit: { queryDeterministic: false } } },
    ] });
    expect(findings.map((finding) => finding.ruleId)).toEqual([
      'sdlc.snapshot.integrity', 'sdlc.snapshot.dirty-scope', 'sdlc.capture.recheck', 'sdlc.git.identity',
      'sdlc.execution.boundary', 'sdlc.execution.retry', 'sdlc.run.snapshot-required', 'sdlc.result.producer',
      'sdlc.evidence.scope-outcome', 'sdlc.evidence.verification-lineage', 'sdlc.agent.authority',
      'sdlc.query.determinism',
      'sdlc.review.finding-revalidation', 'sdlc.agent.authority', 'sdlc.gate.read-only',
      'sdlc.gate.completion-policy', 'sdlc.clarification.links-transition', 'sdlc.query.determinism',
    ]);
    expect(findings.every((finding) => finding.reasonCode === finding.code && finding.exactRefs?.[0] === finding.affectedRefs?.[0] && finding.queryBasis && finding.proof && finding.recovery)).toBe(true);
  });

  it('does not invent a historical violation where no explicit audit receipt exists', async () => {
    await expect(phaseTwoAuditProvider.audit({ records: [{ logicalId: 'run', logicalType: 'execution-run', payload: { command: 'npm test' } }] })).resolves.toEqual([]);
  });
});