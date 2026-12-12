import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const coreFixture = new URL('../../fixtures/temporal/gold-phase3.json', import.meta.url);
const portabilityFixture = new URL('../../fixtures/modules/temporal-portability/gold-phase3.json', import.meta.url);

describe('Phase 03 temporal gold fixtures', () => {
  it('has complete, stable core policy, provenance, correction, and route controls', async () => {
    const gold = JSON.parse(await readFile(coreFixture, 'utf8')) as any;
    const ids = [
      ...Object.values(gold.exactRefs).map((ref: any) => ref.recordId),
      ...gold.policyScenarios.map((scenario: any) => scenario.segmentId),
      gold.unknownValid.segmentId,
      gold.projection.failedRebuildWorkId,
      gold.projection.recoveredRebuildWorkId,
    ];
    expect(new Set(ids).size).toBe(ids.length);
    expect(gold.policyScenarios.map((scenario: any) => scenario.policy)).toEqual(['always', 'untilInvalidated', 'revalidate', 'recompute', 'never']);
    expect(gold.policyScenarios.map((scenario: any) => scenario.outcome)).toEqual(['successor', 'unchanged-successor', 'pending', 'work', 'rejected']);
    expect(gold.exactEvidenceControls.every((control: any) => control.carryPolicy === 'never')).toBe(true);
    expect(gold.correction.beforeRecordedAt < gold.correction.afterRecordedAt).toBe(true);
    expect(gold.correction.priorRevisionId).not.toBe(gold.correction.correctedRevisionId);
    expect(gold.unknownValid.projectionMembership).toBe(false);
    expect(gold.definitions.capturedDigest).not.toBe(gold.definitions.replacementDigest);
    expect(gold.routeInventory.map((entry: any) => entry.route)).toEqual(['record-update', 'mutation-plan-update', 'direct-relationship', 'assertion', 'jsonl-import', 'schema-successor']);
    expect(gold.routeInventory.map((entry: any) => entry.disposition)).toEqual(expect.arrayContaining(['lifecycle', 'fail-closed']));
    expect(gold.teardown).toMatchObject({ namespace: gold.namespace, absenceQuery: 'namespace list' });
  });

  it('keeps the synthetic companion declarative and policy-complete', async () => {
    const gold = JSON.parse(await readFile(portabilityFixture, 'utf8')) as any;
    expect(gold.moduleId).toBe('demo-portability');
    expect(gold.policies.map((entry: any) => entry.policy)).toEqual(['always', 'untilInvalidated', 'revalidate', 'recompute', 'never']);
    expect(new Set(gold.policies.map((entry: any) => entry.policyDigest)).size).toBe(5);
    expect(gold.historicalPolicy.capturedDigest).not.toBe(gold.historicalPolicy.replacementDigest);
    expect(gold.teardown).toMatchObject({ namespace: gold.namespace, absenceQuery: 'namespace list' });
  });
});