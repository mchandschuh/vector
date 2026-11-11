#!/usr/bin/env node

/**
 * Regression audit for matrix status classification. It exercises the real coverage
 * checker against an isolated fixture and proves that status is read from the leading
 * declaration rather than arbitrary explanatory prose.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CHECKER = join(ROOT, 'scripts', 'check_audit_matrix_coverage.js');
const strict = process.argv.includes('--strict');
const fixture = mkdtempSync(join(tmpdir(), 'vector-audit-matrix-status-'));
const matrixPath = join(fixture, 'phases', '04', 'audit-matrix.md');
const manifestPath = join(fixture, 'audit-manifest.json');

const cases = [
  ['implemented declaration', 'Implemented — executable owner', 'implemented', true],
  ['bold implemented declaration', '**Implemented — executable owner', 'implemented', true],
  ['partial declaration', 'Partial executable proof remains bounded', 'partial', false],
  ['planned declaration with implemented prose', 'Planned — promotes to the implemented tier after a receipt exists', 'planned', false],
  ['blocked declaration', 'Blocked — provider is unavailable', 'planned', false],
  ['pending declaration', 'Pending revalidation after the owning phase', 'planned', false],
  ['artifact-only declaration', 'Artifact-only — documentation evidence only', 'artifact-only', false],
  ['legacy planned declaration', '`P9-01`, planned successor evidence', 'planned', false],
];

let passed = true;
console.log('Audit-Matrix Status Classification Regression Audit');
console.log('Scope: leading status declarations in matrix evidence cells.');
console.log('Non-goals: runtime behavior, persistence, provider execution, and aggregate fixture lifecycle.');

try {
  mkdirSync(dirname(matrixPath), { recursive: true });
  writeFileSync(matrixPath, matrix());
  writeFileSync(manifestPath, JSON.stringify({ version: 1, audits: [ownerAudit()] }));

  const result = spawnSync(process.execPath, [CHECKER, '--matrix', matrixPath, '--manifest', manifestPath], { cwd: ROOT, encoding: 'utf8' });
  const output = `${result.stdout}\n${result.stderr}`;
  const expectedExit = 0;
  const exitOk = result.status === expectedExit;
  passed &&= exitOk;
  console.log(`${exitOk ? 'PASS' : 'FAIL'} H1 checker exits ${expectedExit} (actual ${result.status})`);
  if (!exitOk) console.log(output);

  for (const [index, [label, , expectedStatus, owned]] of cases.entries()) {
    const ruleId = `sdlc.status.fixture-${index + 1}`;
    const expected = `${owned ? 'OWNED' : 'REPORTED'} :: ${ruleId} :: ${expectedStatus}${owned ? ' :: audit.matrix-status-fixture' : ''}`;
    const ok = output.includes(expected);
    passed &&= ok;
    console.log(`${ok ? 'PASS' : 'FAIL'} C${index + 1} ${label}: ${expected}`);
    if (!ok) console.log(output);
  }

  const coverageOk = /Coverage check passed/.test(output);
  passed &&= coverageOk;
  console.log(`${coverageOk ? 'PASS' : 'FAIL'} H2 checker reports coverage passed`);
} finally {
  rmSync(fixture, { recursive: true, force: true });
}

console.log(passed ? 'PROVEN AUDIT_MATRIX_STATUS_DECLARATIONS_ARE_UNAMBIGUOUS' : 'NOT PROVEN AUDIT_MATRIX_STATUS_DECLARATIONS_ARE_UNAMBIGUOUS');
if (strict && !passed) process.exit(1);

function matrix() {
  const rows = cases.map(([, evidence], index) => `| \`sdlc.status.fixture-${index + 1}\` | module:sdlc | audit | error | fixture status | ${evidence} |`);
  return `# Status fixture\n\n| Rule ID | Owner | Timing | Severity | Required outcome | Status / required evidence |\n| --- | --- | --- | --- | --- | --- |\n${rows.join('\n')}\n`;
}

function ownerAudit() {
  return {
    id: 'audit.matrix-status-fixture',
    script: 'audit_matrix_status_test.js',
    type: 'static',
    supportedModes: ['default', 'strict'],
    invariantIds: ['AUDIT_MATRIX_STATUS_DECLARATIONS_ARE_UNAMBIGUOUS'],
    matrixRuleIds: cases.flatMap(([, , status], index) => status === 'implemented' ? [`sdlc.status.fixture-${index + 1}`] : []),
    nonGoals: ['runtime behavior', 'persistence', 'provider execution', 'aggregate fixture lifecycle'],
  };
}