import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const requirement = readFileSync(new URL('../../../scripts/test/requirement_author_live_runtime.mjs', import.meta.url), 'utf8');
const architecture = readFileSync(new URL('../../../scripts/test/phase9_architecture_proposal_live_test.js', import.meta.url), 'utf8');

describe('Phase 09 live-owner product fixtures', () => {
  it.each([
    ['requirement author', requirement],
    ['architecture proposer', architecture],
  ])('uses exact first-class product identity and bounded admission diagnostics for %s', (_name, source) => {
    expect(source).toContain("record(refs.product, 'product', { kind: 'digital'");
    expect(source).not.toContain("record(refs.product, 'feature'");
    expect(source).toContain('reasonCodes');
    expect(source).toContain('outcome');
  });
});