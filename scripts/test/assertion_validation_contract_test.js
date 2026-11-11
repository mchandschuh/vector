#!/usr/bin/env node
/** Contract-only evidence for generic pre-persistence assertion validation. */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const command = ['test', '--', '--run', 'tests/unit/assertions/AssertionContractValidation.test.ts'];
const run = spawnSync('npm', command, { cwd: root, encoding: 'utf8' });
const invariants = {
  ASSERTION_EXACT_REFS_AND_ASSERTED_POLICY_REQUIRED: ['B1', 'N1'],
  ASSERTION_ACTIVE_OWNER_AND_PROVENANCE_REQUIRED: ['B1', 'N2'],
  ASSERTION_DUPLICATE_AND_PROTECTED_LINEAGE_REJECT_WITHOUT_WRITE: ['N3', 'N4'],
};
console.log('Generic Assertion Validation Contract Audit');
console.log(`Repository: ${root}\nMode: ${strict ? 'strict' : 'report'}`);
console.log('Scope: CONTRACT-ONLY unit evidence for generic pre-persistence assertion validation.');
console.log('Non-goals: PostgreSQL assertion repository/migration, transaction lock ordering, context/CLI wiring, and module-specific applicability policy.');
for (const [id, steps] of Object.entries(invariants)) console.log(`INVARIANT ${id} requires ${steps.join(', ')}`);
console.log('\nSTEP B1: accept exact records under active asserted policy with matching owner/provenance');
console.log('STEP N1: reject missing exact record or non-asserted storage before repository write');
console.log('STEP N2: reject unavailable owner before repository write');
console.log('STEP N3: reject duplicate before repository write');
console.log('STEP N4: reject protected lineage predicate before repository write');
console.log(`Process invocation: npm ${command.join(' ')}`);
console.log(`--- STDOUT ---\n${run.stdout || '(empty)'}\n--- STDERR ---\n${run.stderr || '(empty)'}\n--- EXIT CODE ---\n${run.status ?? 1}`);
const passed = run.status === 0;
for (const [id, steps] of Object.entries(invariants)) console.log(`${passed ? 'PROVEN' : 'NOT PROVEN'} ${id} [${steps.join(', ')}]`);
console.log(`Audit result: ${passed ? 'PASS' : 'FAIL'}`);
if (strict && !passed) process.exit(1);