import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const fixture = new URL('../../fixtures/sdlc/gold-phase2.json', import.meta.url);

describe('Phase 2 gold evidence fixture', () => {
  it('contains exact clean/dirty, outcome, rerun, evidence-state, review, work, and clarification scenarios', async () => {
    const gold = JSON.parse(await readFile(fixture, 'utf8')) as any;
    const refs = Object.values(gold.exactRefs).map((ref: any) => ref.recordId);
    expect(gold.snapshots.map((snapshot: any) => snapshot.dirtyState)).toEqual(['clean', 'dirty']);
    expect(gold.runs.map((run: any) => run.outcome)).toEqual(['passed', 'failed', 'skipped', 'error', 'passed']);
    expect(gold.runs.find((run: any) => run.logicalId === 'gold_run_rerun').reruns).toBe('gold_run_fail');
    expect(gold.assertions.map((assertion: any) => assertion.state)).toEqual(expect.arrayContaining(['eligible', 'stale', 'unverifiable']));
    expect(gold.assertions.filter((assertion: any) => assertion.state === 'eligible').map((assertion: any) => assertion.predicate)).toEqual(['supports', 'contradicts']);
    expect(gold.review.state).toBe('invalidated');
    expect(gold.evidence.map((item: any) => item.verification)).toEqual(['verified', 'unverified']);
    expect(gold.work.find((item: any) => item.logicalId === 'gold_work_without_output').artifactRef).toBeNull();
    expect(gold.clarification.questions.map((question: any) => question.questionId)).toEqual(['q-decision', 'q-gate', 'q-assumption']);
    expect(gold.orphanClarification).toMatchObject({ status: 'open', intendedAnswerer: null, affectedRefs: [] });
    for (const run of gold.runs) expect(refs).toEqual(expect.arrayContaining([run.testRef, run.claimRef]));
    for (const assertion of gold.assertions) expect(refs).toContain(assertion.targetRef);
  });
});