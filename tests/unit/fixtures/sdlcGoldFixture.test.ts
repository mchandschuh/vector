import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const fixture = new URL('../../fixtures/sdlc/gold-phase1.json', import.meta.url);

describe('SDLC Phase 1 gold fixture', () => {
  it('contains distinct stable topology records plus invalid endpoint and cycle controls', async () => {
    const dataset = JSON.parse(await readFile(fixture, 'utf8')) as { records: Array<{ logicalId: string; logicalType: string }>; relationships: Array<{ predicate: string }>; negativeControls: Array<{ reason: string }> };
    expect(new Set(dataset.records.map((record) => record.logicalId)).size).toBe(dataset.records.length);
    expect(dataset.records.map((record) => record.logicalType)).toEqual(expect.arrayContaining(['change-request', 'feature', 'requirement', 'decision', 'work-item', 'code-artifact', 'test-case', 'external-reference']));
    expect(dataset.relationships.map((relationship) => relationship.predicate)).toEqual(expect.arrayContaining(['contains', 'constrains', 'decomposes', 'implements', 'validates', 'related']));
    expect(dataset.negativeControls.map((control) => control.reason)).toEqual(['invalid endpoint type', 'cycle']);
  });
});