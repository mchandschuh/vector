import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('audit-matrix coverage checker', () => {
  it('includes the Phase 06 generic Workflow rule in its complete default matrix set', () => {
    const result = spawnSync(process.execPath, [join(process.cwd(), 'scripts/check_audit_matrix_coverage.js')], { cwd: process.cwd(), encoding: 'utf8' });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Phase 1–9 Audit-Matrix Coverage Check');
    expect(result.stdout).toContain('OWNED :: workflow.phase6.target-registration :: implemented :: audit.phase6-workflow-target');
  });
});