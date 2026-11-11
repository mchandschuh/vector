#!/usr/bin/env node
/** Contract-only evidence for generic assertion DTO/service behavior. */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const command = ['test', '--', '--run', 'tests/unit/assertions/RelationshipAssertionService.test.ts'];
const run = spawnSync('npm', command, { cwd: root, encoding: 'utf8' });
const invariants = {
  ASSERTION_IS_APPEND_ONLY_AND_EXACT: ['B1'],
  INVALID_ASSERTION_DOES_NOT_REACH_REPOSITORY: ['N1'],
  DRY_RUN_AND_NOT_FOUND_ARE_TRUTHFUL: ['N2'],
};
console.log('Generic Assertion Contract Audit');
console.log(`Repository: ${root}\nMode: ${strict ? 'strict' : 'report'}`);
console.log('Scope: CONTRACT-ONLY unit evidence for generic DTO/service behavior.');
console.log('Non-goals: database persistence, active-definition lookup, duplicate enforcement, mutation plans, CLI routing, and applicability policy.');
for (const [id, steps] of Object.entries(invariants)) console.log(`INVARIANT ${id} requires ${steps.join(', ')}`);
console.log('\nSTEP B1: create immutable active assertion');
console.log('Purpose: exact refs, provenance, deterministic receipt, and append-only active state.');
console.log('STEP N1: reject invalid provenance without repository write');
console.log('STEP N2: dry-run non-persistence and missing assertion error');
console.log(`Process invocation: npm ${command.join(' ')}`);
console.log(`--- STDOUT ---\n${run.stdout || '(empty)'}\n--- STDERR ---\n${run.stderr || '(empty)'}\n--- EXIT CODE ---\n${run.status ?? 1}`);
const passed = run.status === 0;
for (const [id, steps] of Object.entries(invariants)) console.log(`${passed ? 'PROVEN' : 'NOT PROVEN'} ${id} [${steps.join(', ')}]`);
console.log(`Audit result: ${passed ? 'PASS' : 'FAIL'}`);
if (strict && !passed) process.exit(1);