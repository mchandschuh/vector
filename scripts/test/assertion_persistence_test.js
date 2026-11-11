#!/usr/bin/env node
/** Contract/audit evidence for durable generic mutation-plan idempotency and assertion transaction seams. */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditDatabaseEnvironment, auditDatabaseFromArgv } from '../auditConfiguration.js';
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const auditDatabase = auditDatabaseFromArgv(process.argv);
const command = ['test', '--', '--run', 'tests/unit/assertions/RelationshipAssertionService.test.ts', 'tests/unit/assertions/PostgresRelationshipAssertionRepository.test.ts', 'tests/unit/mutations/MutationPlanService.test.ts', 'tests/integration/PostgresStorageProvider.integration.test.ts'];
const run = spawnSync('npm', command, { cwd: root, encoding: 'utf8', env: auditDatabaseEnvironment(auditDatabase, process.env) });
const invariants = { CALLER_OWNED_ASSERTION_WRITES_ARE_LOCKED_AND_ORDERED: ['B1'], PLAN_RETRY_RECEIPTS_REPLAY_OR_CONFLICT: ['B2'], FAILED_OR_DUPLICATE_WRITES_DO_NOT_ADD_A_CANDIDATE: ['N1'], COMPOUND_PLAN_FAILURE_ROLLS_BACK_EVERY_DURABLE_CANDIDATE: ['N2'] };
console.log('Phase 2 Assertion Persistence Audit');
console.log(`Repository: ${root}\nMode: ${strict ? 'strict' : 'report'}`);
console.log('Scope: unit and live PostgreSQL evidence for generic assertion writes and durable mutation-plan idempotency.');
console.log('Non-goals: live PostgreSQL concurrency, context/CLI wiring, JSONL assertion transfer, health/doctor, and module policy semantics.');
for (const [id, steps] of Object.entries(invariants)) console.log(`INVARIANT ${id} requires ${steps.join(', ')}`);
console.log('STEP B1: transaction repository locks before duplicate lookup and writes ordered evidence rows');
console.log('STEP B2: exact idempotency retry returns saved receipt without operations; changed content conflicts');
console.log('STEP N1: duplicate repository candidate rejects before assertion/evidence writes');
console.log('STEP N2: live fault after record/direct-edge/assertion/evidence/receipt writes leaves every candidate absent');
console.log(`Process invocation: npm ${command.join(' ')}`);
console.log(`--- STDOUT ---\n${run.stdout || '(empty)'}\n--- STDERR ---\n${run.stderr || '(empty)'}\n--- EXIT CODE ---\n${run.status ?? 1}`);
const passed = run.status === 0;
for (const [id, steps] of Object.entries(invariants)) console.log(`${passed ? 'PROVEN' : 'NOT PROVEN'} ${id} [${steps.join(', ')}]`);
console.log(`Audit result: ${passed ? 'PASS' : 'FAIL'}`);
if (strict && !passed) process.exit(1);