#!/usr/bin/env node
/** Contract-only evidence for generic declarative mutation-plan orchestration. */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const command = ['test', '--', '--run', 'tests/unit/mutations/MutationPlanService.test.ts'];
const run = spawnSync('npm', command, { cwd: root, encoding: 'utf8' });
const invariants = {
  PLAN_ALIASES_ARE_DETERMINISTIC_AND_PREVALIDATED: ['B1', 'N1'],
  PLAN_COMPOSES_ALL_GENERIC_OPERATION_KINDS_IN_ONE_CORE_UOW: ['B1'],
  FAILED_PLAN_STAGE_REJECTS_THE_SINGLE_UNIT_OF_WORK: ['N2'],
};
console.log('Generic Mutation Plan Contract Audit');
console.log(`Repository: ${root}\nMode: ${strict ? 'strict' : 'report'}`);
console.log('Scope: CONTRACT-ONLY unit evidence for alias validation and core-owned atomic orchestration.');
console.log('Non-goals: PostgreSQL assertion persistence/migrations, active-definition and duplicate validation, context/CLI wiring, and module-specific policy.');
for (const [id, steps] of Object.entries(invariants)) console.log(`INVARIANT ${id} requires ${steps.join(', ')}`);
console.log('\nSTEP B1: resolve prior record aliases and invoke record/relationship/assertion operations in declared order through one transaction');
console.log('STEP N1: reject duplicate or forward aliases before opening a transaction');
console.log('STEP N2: fault-inject assertion stage and observe transaction rejection/rollback');
console.log(`Process invocation: npm ${command.join(' ')}`);
console.log(`--- STDOUT ---\n${run.stdout || '(empty)'}\n--- STDERR ---\n${run.stderr || '(empty)'}\n--- EXIT CODE ---\n${run.status ?? 1}`);
const passed = run.status === 0;
for (const [id, steps] of Object.entries(invariants)) console.log(`${passed ? 'PROVEN' : 'NOT PROVEN'} ${id} [${steps.join(', ')}]`);
console.log(`Audit result: ${passed ? 'PASS' : 'FAIL'}`);
if (strict && !passed) process.exit(1);