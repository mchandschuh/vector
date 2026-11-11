import { describe, expect, it } from 'vitest';
import { reportEvidenceState } from '../../src/EvidenceStateReport.mjs';
describe('SDLC evidence state report', () => {
  it('groups every evidence state and exposes supports/contradicts conflict without adjudication', () => {
    const report = reportEvidenceState({ observations: [{ id: 'pass', claimRef: 'requirement@1', predicate: 'supports', outcome: 'passed', state: 'eligible' }, { id: 'failure', claimRef: 'requirement@1', predicate: 'contradicts', outcome: 'failed', state: 'stale' }, { id: 'unknown', state: 'bogus' }, { id: 'associated', state: 'associated' }, { id: 'inapplicable', state: 'inapplicable' }] });
    expect(report).toMatchObject({ conflicts: ['requirement@1'], adjudicated: false }); expect(report.groups).toMatchObject({ eligible: [expect.objectContaining({ id: 'pass' })], stale: [expect.objectContaining({ id: 'failure' })], associated: [expect.any(Object)], inapplicable: [expect.any(Object)], unverifiable: [expect.objectContaining({ id: 'unknown' })] });
  });

  it('retains exact snapshot/run/result/review/evidence refs without successor substitution and distinguishes provenance', () => {
    const report = reportEvidenceState({ observations: [{ id: 'result', state: 'associated', exactRefs: ['result@1', 'snapshot@1', 'run@1', 'review@1', 'evidence@1', 'result@1'], snapshotRef: 'snapshot@1', inherited: true }, { id: 'assertion', state: 'associated', assertionId: 'assertion@1', exactRefs: ['evidence@1'] }] });
    expect(report.observations).toEqual([expect.objectContaining({ exactRefs: ['evidence@1'], assertionId: 'assertion@1', provenance: 'authored-assertion', inherited: false }), expect.objectContaining({ exactRefs: ['evidence@1', 'result@1', 'review@1', 'run@1', 'snapshot@1'], snapshotRef: 'snapshot@1', provenance: 'inherited', inherited: true })]);
    expect(report.adjudicated).toBe(false);
  });
});