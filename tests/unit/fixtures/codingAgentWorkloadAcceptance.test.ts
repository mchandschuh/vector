import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const fixture = new URL('../../fixtures/sdlc/gold-phase2.json', import.meta.url);

describe('Phase 2 coding-agent acceptance workload', () => {
  it('answers intake-to-debugging questions from explicit exact facts and flags human handoff', async () => {
    const gold = JSON.parse(await readFile(fixture, 'utf8')) as any;
    const requirement = gold.exactRefs.requirementV1;
    const supported = gold.assertions.find((item: any) => item.predicate === 'supports' && item.state === 'eligible');
    const contradicted = gold.assertions.find((item: any) => item.predicate === 'contradicts' && item.state === 'eligible');
    const stale = gold.assertions.find((item: any) => item.state === 'stale');
    const failedRun = gold.runs.find((item: any) => item.logicalId === contradicted.evidenceRun);
    const openGateQuestion = gold.clarification.questions.find((item: any) => item.questionId === 'q-gate');

    expect(requirement).toMatchObject({ logicalId: 'gold_requirement_retry_payment', recordId: 'req_retry_v1', version: 1 }); // intake/architecture/design
    expect(supported).toMatchObject({ evidenceRun: 'gold_run_pass', targetRef: requirement.recordId }); // test planning/reporting
    expect(contradicted).toMatchObject({ evidenceRun: 'gold_run_fail', targetRef: requirement.recordId }); // execution/debugging
    expect(failedRun).toMatchObject({ outcome: 'failed', snapshotRef: 'snapshot_clean_v1', testRef: 'test_retry_v1' });
    expect(stale).toMatchObject({ targetRef: 'req_retry_v2', state: 'stale' }); // changed requirement needs re-evaluation
    expect(gold.review).toMatchObject({ state: 'invalidated', reviewedSnapshotRef: 'snapshot_clean_v1', laterSnapshotRef: 'snapshot_dirty_v1' }); // review
    expect(gold.work.find((item: any) => item.logicalId === 'gold_work_without_output')).toMatchObject({ status: 'completed', artifactRef: null }); // implementation handoff
    expect(gold.evidence.find((item: any) => item.logicalId === 'gold_evidence_unverified')).toMatchObject({ verification: 'unverified' }); // configuration/environment
    expect(openGateQuestion).toMatchObject({ required: true, state: 'open', blocksGates: ['implementation-start'] });
    expect(gold.clarification.intendedAnswerer).toMatchObject({ kind: 'human', id: 'product-owner' });
    expect(gold.clarification.questions.find((item: any) => item.questionId === 'q-assumption').assumption).toContain('idempotent');
  });
});