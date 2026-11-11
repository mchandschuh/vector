import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';

describe('audit matrix coverage', () => {
  it('requires durable rule metadata and executable ownership for implemented rows', () => {
    const output = execFileSync(process.execPath, ['scripts/check_audit_matrix_coverage.js'], { encoding: 'utf8' });
    expect(output).toContain('Coverage check passed');
    expect(output).toMatch(/Rules discovered: \d+/);
  });
});