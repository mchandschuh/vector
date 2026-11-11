#!/usr/bin/env node

/**
 * Strict operator proof for the Phase 04 audit matrix (P4-11).
 *
 * Asserts:
 *   1. PHASE_FOUR_AUDIT_PROVIDERS_ARE_REGISTERED — the audit-manifest entry
 *      `audit.sdlc-phase-four` exists with the required shape; the manifest
 *      validator (`node scripts/test_all.js --check`) exits 0; the matrix-
 *      coverage checker (`node scripts/check_audit_matrix_coverage.js`)
 *      exits 0 and reports both implemented rule IDs as OWNED.
 *   2. PHASE_FOUR_MATRIX_RULES_HAVE_OPERATOR_OWNERSHIP — both provider
 *      vitest files (`RepositoryAliasAuditProvider.test.ts`,
 *      `ProxyMergeAttributionAuditProvider.test.ts`) exit 0 under
 *      `npx vitest run`.
 *
 * No `vector` CLI invocation, no PostgreSQL fixture, no `src/core/` import.
 * The two phase-04 audit providers are pure read-only record-driven
 * modules; their positive paths are exercised by their own vitest files.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STRICT = process.argv.includes('--strict');
const MANIFEST_PATH = join(ROOT, 'scripts', 'test', 'audit-manifest.json');
const MATRIX_PATH = join(ROOT, '.docs', 'workflows', 'sdlc', 'phases', '04', 'audit-matrix.md');
const COVERAGE_CHECKER = join(ROOT, 'scripts', 'check_audit_matrix_coverage.js');
const TEST_ALL = join(ROOT, 'scripts', 'test_all.js');

const INVARIANTS = {
  PHASE_FOUR_AUDIT_PROVIDERS_ARE_REGISTERED: {
    description: 'The audit-manifest entry audit.sdlc-phase-four exists with the required shape, the manifest validator exits 0, and the matrix-coverage checker exits 0 with both implemented rule IDs owned.',
    required: ['M1', 'M2', 'M3', 'M4'],
  },
  PHASE_FOUR_MATRIX_RULES_HAVE_OPERATOR_OWNERSHIP: {
    description: 'Both provider unit tests (vitest) pass: RepositoryAliasAuditProvider.test.ts and ProxyMergeAttributionAuditProvider.test.ts.',
    required: ['V1', 'V2'],
  },
};

const audit = [];

function runShell(step) {
  console.log(`\n${'-'.repeat(100)}\nSTEP ${step.id}: ${step.title}\n${'-'.repeat(100)}`);
  console.log(`Purpose: ${step.purpose}`);
  console.log(`Command: ${step.command}${step.args && step.args.length ? ' ' + step.args.join(' ') : ''}`);
  const result = spawnSync(step.command, step.args, { cwd: ROOT, encoding: 'utf8', shell: false });
  const stdout = result.stdout || '';
  const stderr = result.stderr || '';
  const exitCode = typeof result.status === 'number' ? result.status : 1;
  const checks = [];
  for (const check of step.checks) {
    try {
      const ok = check.test({ stdout, stderr, exitCode });
      checks.push(`${ok ? 'PASS' : 'FAIL'} :: ${check.label}`);
      check.passed = ok;
    } catch (error) {
      checks.push(`FAIL :: ${check.label} (${error instanceof Error ? error.message : String(error)})`);
      check.passed = false;
    }
  }
  const passed = checks.length > 0 && checks.every((line) => line.startsWith('PASS'));
  console.log(`Checks:\n${checks.map((line) => `- ${line}`).join('\n')}`);
  if (!passed) console.log(`--- STDOUT ---\n${stdout.trim() || '(empty)'}\n--- STDERR ---\n${stderr.trim() || '(empty)'}\n--- EXIT CODE ---\n${exitCode}`);
  audit.push({ id: step.id, title: step.title, passed, checks });
  return { passed, stdout, stderr, exitCode };
}

function printSummary() {
  console.log(`\n${'='.repeat(100)}\nPhase 04 Audit Matrix Operator Summary\n${'='.repeat(100)}`);
  for (const item of audit) console.log(`${item.passed ? 'PASS' : 'FAIL'} :: STEP ${item.id}: ${item.title}\n  ${item.checks.join(' | ')}`);
  const states = Object.fromEntries(Object.entries(INVARIANTS).map(([id, invariant]) => [id, invariant.required.every((stepId) => audit.some((entry) => entry.id === stepId && entry.passed))]));
  console.log('\nInvariant Summary:');
  for (const [id, invariant] of Object.entries(INVARIANTS)) console.log(`${states[id] ? 'PROVEN' : 'NOT PROVEN'} :: ${id}\n  ${invariant.description}\n  Required evidence: ${invariant.required.join(', ')}`);
  const failed = audit.filter((item) => !item.passed).length;
  console.log(`\nStep totals => passed: ${audit.length - failed}, failed: ${failed}, total: ${audit.length}`);
  return { failed, allProven: Object.values(states).every(Boolean) };
}

function checkEntryShape(stepId, title, ok, checks) {
  console.log(`\n${'-'.repeat(100)}\nSTEP ${stepId}: ${title}\n${'-'.repeat(100)}`);
  console.log(`Checks:\n${checks.map((check) => `- ${check.ok ? 'PASS' : 'FAIL'} :: ${check.label}`).join('\n')}`);
  audit.push({ id: stepId, title, passed: ok, checks: checks.map((check) => `${check.ok ? 'PASS' : 'FAIL'} :: ${check.label}`) });
  return ok;
}

function main() {
  console.log('Phase 04 Audit Matrix Operator Audit');
  console.log(`Mode: ${STRICT ? 'strict' : 'report'}`);
  console.log(`Repository: ${ROOT}`);
  console.log(`Manifest: ${MANIFEST_PATH}`);
  console.log(`Matrix: ${MATRIX_PATH}`);
  console.log('Scope: audit-manifest shape, matrix-coverage ownership, and provider positive-path vitest runs.');
  console.log('Non-goals: P4-04 / P4-07 / P4-10 runtime behavior (already proven); core audit orchestration; module runtime changes; the two Planned matrix rows.');

  try {
    const NODE = process.execPath;

    runShell({
      id: 'M1',
      title: 'Audit-manifest validation (--check) passes',
      purpose: 'scripts/test_all.js --check confirms the audit-manifest shape, including audit.sdlc-phase-four.',
      command: NODE,
      args: [TEST_ALL, '--check'],
      checks: [
        { label: 'exit code 0', passed: false, test: ({ exitCode }) => exitCode === 0 },
        { label: 'reports audit.sdlc-phase-four in manifest', passed: false, test: ({ stdout }) => /audit\.sdlc-phase-four/.test(stdout) },
        { label: 'manifest validation passed message printed', passed: false, test: ({ stdout }) => /Audit manifest validation passed/.test(stdout) },
      ],
    });

    runShell({
      id: 'M2',
      title: 'Matrix-coverage checker exits 0 and reports phase 04 ownership',
      purpose: 'scripts/check_audit_matrix_coverage.js loads phases/04/audit-matrix.md, scopes to all four Phase 04 rule IDs, and reports the two implemented rules as OWNED while retaining the two Planned rows as REPORTED.',
      command: NODE,
      args: [
        COVERAGE_CHECKER,
        '--matrix', MATRIX_PATH,
        '--manifest', MANIFEST_PATH,
        '--rule', 'sdlc.cross-namespace.policy-rejection',
        '--rule', 'sdlc.collision.alias-candidate',
        '--rule', 'sdlc.proxy.merge-attribution',
        '--rule', 'sdlc.disclosure.leakage',
      ],
      checks: [
        { label: 'exit code 0', passed: false, test: ({ exitCode }) => exitCode === 0 },
        { label: 'Coverage check passed message printed', passed: false, test: ({ stdout }) => /Coverage check passed/.test(stdout) },
        { label: 'sdlc.collision.alias-candidate reported OWNED', passed: false, test: ({ stdout }) => /OWNED :: sdlc\.collision\.alias-candidate :: implemented :: audit\.sdlc-phase-four/.test(stdout) },
        { label: 'sdlc.proxy.merge-attribution reported OWNED', passed: false, test: ({ stdout }) => /OWNED :: sdlc\.proxy\.merge-attribution :: implemented :: audit\.sdlc-phase-four/.test(stdout) },
        { label: 'sdlc.cross-namespace.policy-rejection reported planned', passed: false, test: ({ stdout }) => /REPORTED :: sdlc\.cross-namespace\.policy-rejection :: planned/.test(stdout) },
        { label: 'sdlc.disclosure.leakage reported planned', passed: false, test: ({ stdout }) => /REPORTED :: sdlc\.disclosure\.leakage :: planned/.test(stdout) },
      ],
    });

    try {
      const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
      const entry = Array.isArray(manifest?.audits) ? manifest.audits.find((audit) => audit?.id === 'audit.sdlc-phase-four') : undefined;
      const checks = [
        { label: 'audit.sdlc-phase-four entry exists', ok: Boolean(entry) },
        { label: 'script === sdlc_phase_four_test.js', ok: entry?.script === 'sdlc_phase_four_test.js' },
        { label: 'type === operational', ok: entry?.type === 'operational' },
        { label: 'supportedModes includes default and strict', ok: Array.isArray(entry?.supportedModes) && entry.supportedModes.includes('default') && entry.supportedModes.includes('strict') },
        { label: 'matrixRuleIds contains exactly the two implemented rule IDs', ok: Array.isArray(entry?.matrixRuleIds) && entry.matrixRuleIds.length === 2 && entry.matrixRuleIds.includes('sdlc.collision.alias-candidate') && entry.matrixRuleIds.includes('sdlc.proxy.merge-attribution') },
      ];
      checkEntryShape('M3', 'audit.sdlc-phase-four manifest entry shape', checks.every((check) => check.ok), checks);
    } catch (error) {
      checkEntryShape('M3', 'audit.sdlc-phase-four manifest entry shape', false, [{ label: error instanceof Error ? error.message : String(error), ok: false }]);
    }

    try {
      const markdown = readFileSync(MATRIX_PATH, 'utf8');
      const checks = [
        { label: 'phases/04/audit-matrix.md exists on disk', ok: markdown.length > 0 },
        { label: 'documents all four stable rule IDs', ok: ['sdlc.cross-namespace.policy-rejection', 'sdlc.collision.alias-candidate', 'sdlc.proxy.merge-attribution', 'sdlc.disclosure.leakage'].every((ruleId) => markdown.includes('`' + ruleId + '`')) },
      ];
      checkEntryShape('M4', 'phase-04 matrix file presence and content', checks.every((check) => check.ok), checks);
    } catch (error) {
      checkEntryShape('M4', 'phase-04 matrix file presence and content', false, [{ label: error instanceof Error ? error.message : String(error), ok: false }]);
    }

    runShell({
      id: 'V1',
      title: 'RepositoryAliasAuditProvider vitest passes',
      purpose: 'Pure unit proof that the collision audit provider emits its positive finding and envelope shape.',
      command: 'npm',
      args: ['test', '--', '--run', 'modules/sdlc/tests/unit/RepositoryAliasAuditProvider.test.ts'],
      checks: [
        { label: 'exit code 0', passed: false, test: ({ exitCode }) => exitCode === 0 },
        { label: 'all tests passed', passed: false, test: ({ stdout }) => /Test Files\s+\d+ passed/.test(stdout) || /Tests\s+\d+ passed/.test(stdout) },
      ],
    });

    runShell({
      id: 'V2',
      title: 'ProxyMergeAttributionAuditProvider vitest passes',
      purpose: 'Pure unit proof that the proxy-merge attribution audit provider emits its positive finding and envelope shape.',
      command: 'npm',
      args: ['test', '--', '--run', 'modules/sdlc/tests/unit/ProxyMergeAttributionAuditProvider.test.ts'],
      checks: [
        { label: 'exit code 0', passed: false, test: ({ exitCode }) => exitCode === 0 },
        { label: 'all tests passed', passed: false, test: ({ stdout }) => /Test Files\s+\d+ passed/.test(stdout) || /Tests\s+\d+ passed/.test(stdout) },
      ],
    });
  } catch (error) {
    audit.push({ id: 'HARNESS', title: 'Unexpected harness error', passed: false, checks: [`FAIL :: ${error instanceof Error ? error.stack : String(error)}`] });
  } finally {
    const { failed, allProven } = printSummary();
    if (STRICT && (failed > 0 || !allProven)) process.exit(1);
  }
}

main();
