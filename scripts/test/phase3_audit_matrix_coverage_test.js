#!/usr/bin/env node

/**
 * Regression audit for Phase 03 audit-matrix mapping enforcement. It exercises the
 * real checker with isolated temporary matrix/manifest files; it does not claim any
 * temporal runtime invariant is implemented.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CHECKER = join(ROOT, 'scripts', 'check_audit_matrix_coverage.js');
const strict = process.argv.includes('--strict');
const fixture = mkdtempSync(join(tmpdir(), 'vector-phase3-matrix-'));
const matrixPath = join(fixture, 'phases', '03', 'audit-matrix.md');
const manifestPath = join(fixture, 'audit-manifest.json');
const cases = [
  ['complete mapping', completeEvidence(), 0, /Coverage check passed/],
  ['missing manifest mapping', undefined, 1, /no executable audit owner/],
  ['missing invariant', { ...completeEvidence(), invariantIds: [] }, 1, /temporalEvidence\.invariantIds/],
  ['missing negative recovery', { ...completeEvidence(), temporalEvidence: { ...completeEvidence().temporalEvidence, negativeRecoveryStepIds: [] } }, 1, /negativeRecoveryStepIds/],
  ['missing teardown', { ...completeEvidence(), temporalEvidence: { ...completeEvidence().temporalEvidence, teardownStepIds: [] } }, 1, /teardownStepIds/],
];

let passed = true;
console.log('Phase 03 Audit-Matrix Coverage Regression Audit');
console.log('Scope: Phase 03 parser and implemented-row manifest evidence enforcement.');
console.log('Non-goals: temporal runtime execution, persistence, routing, and lifecycle proof.');
try {
  mkdirSync(dirname(matrixPath), { recursive: true });
  writeFileSync(matrixPath, matrix());
  for (const [index, [id, audit, expectedExit, expectedOutput]] of cases.entries()) {
    writeFileSync(manifestPath, JSON.stringify({ version: 1, audits: audit ? [audit] : [] }));
    const result = spawnSync(process.execPath, [CHECKER, '--matrix', matrixPath, '--manifest', manifestPath], { cwd: ROOT, encoding: 'utf8' });
    const output = `${result.stdout}\n${result.stderr}`;
    const ok = result.status === expectedExit && expectedOutput.test(output);
    passed &&= ok;
    console.log(`${ok ? 'PASS' : 'FAIL'} C${index + 1} ${id}: expected exit ${expectedExit}, got ${result.status}; ${expectedOutput}`);
    if (!ok) console.log(output);
  }
} finally {
  rmSync(fixture, { recursive: true, force: true });
}

console.log(passed ? 'PROVEN PHASE3_AUDIT_MATRIX_MAPPING_ENFORCEMENT' : 'NOT PROVEN PHASE3_AUDIT_MATRIX_MAPPING_ENFORCEMENT');
if (strict && !passed) process.exit(1);

function matrix() {
  return `# Fixture\n\n| Rule ID | Owner | Timing | Severity | Required outcome | Status / required evidence |\n| --- | --- | --- | --- | --- | --- |\n| \`core.temporal.fixture\` | core | write | error | Fixture requirement. | Implemented — fixture proof |\n`;
}

function completeEvidence() {
  return {
    id: 'audit.phase3-matrix-fixture', script: 'phase3_audit_matrix_coverage_test.js', type: 'static', supportedModes: ['default', 'strict'],
    invariantIds: ['FIXTURE_INVARIANT'], matrixRuleIds: ['core.temporal.fixture'], nonGoals: [],
    temporalEvidence: { fixtureId: 'fixture', positiveStepIds: ['B1'], negativeRecoveryStepIds: ['N1'], teardownStepIds: ['T1', 'T2'] },
  };
}