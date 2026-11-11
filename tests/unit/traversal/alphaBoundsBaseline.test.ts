import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

describe('alpha bounds baseline', () => {
  it('reports bounded traversal, cycle validation, and zero write counts', () => {
    const report = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', 'scripts/test/alpha_bounds_baseline_test.js'], { encoding: 'utf8' })) as { traversal: { writes: number; truncated: string[] }; validation: { cycleDetected: boolean; cycleQueryReads: number; writes: number } };
    expect(report.traversal.writes).toBe(0);
    expect(report.traversal.truncated.length).toBeGreaterThan(0);
    expect(report.validation).toMatchObject({ cycleDetected: true, cycleQueryReads: 2, writes: 0 });
  });
});