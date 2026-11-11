#!/usr/bin/env node
/** Static evidence that Phase 2 design names actual Phase 1 extension seams. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const read = (path) => readFileSync(join(root, path), 'utf8');
const source = {
  interfaces: read('.docs/workflows/sdlc/phases/02/interfaces.md'),
  todo: read('.docs/workflows/sdlc/phases/02/todo.md'),
  startup: read('src/core/cli/runtimeStartup.ts'),
  loader: read('src/core/modules/NodeModuleLoader.ts'),
  verifier: read('src/core/modules/NodeModuleSourceVerifier.ts'),
  context: read('src/core/contracts/VdbCommandContext.ts'),
  unit: read('src/core/storage/UnitOfWork.ts'),
  coordinator: read('src/core/relationships/RelationshipMutationCoordinator.ts'),
};
const steps = [];
const INVARIANTS = {
  SNAPSHOT_PROVIDER_IS_MODULE_PRIVATE: ['B1', 'B2'],
  PLANS_EXTEND_CORE_TRANSACTION_BOUNDARY: ['B3', 'B4'],
  CONTEXT_AND_TEST_BOUNDARIES_REMAIN_GENERIC: ['B5', 'H1'],
};

console.log('Phase 2 Contract Reconciliation Audit');
console.log(`Repository: ${root}`);
console.log(`Mode: ${strict ? 'strict' : 'report'}`);
console.log('Scope: static comparison of Phase 2 design to current Phase 1 source contracts.');
console.log('Non-goals: proving pending assertion, plan, snapshot, or CLI runtime implementation.');
for (const [id, required] of Object.entries(INVARIANTS)) console.log(`INVARIANT ${id} requires ${required.join(', ')}`);

step('H1', 'confirm owner todo records reconciliation', ['CONTEXT_AND_TEST_BOUNDARIES_REMAIN_GENERIC'], [
  ['item 0.2 is complete and cites the ledger', () => /^- \[x\] \*\*Blocking — review this entire design package.*Phase 1 reconciliation ledger/m.test(source.todo)],
]);
step('B1', 'confirm trusted loader imports one module entrypoint', ['SNAPSHOT_PROVIDER_IS_MODULE_PRIVATE'], [
  ['runtime loads verified installed modules', () => source.startup.includes('loader.loadInstalled')],
  ['node loader requires exactly one vdbDomainModule manifest export', () => source.loader.includes('exactly one vdbDomainModule manifest')],
  ['source verifier protects module tree from symlinks', () => source.verifier.includes('module source tree contains a symbolic link')],
]);
step('B2', 'confirm capture provider is owned by module code', ['SNAPSHOT_PROVIDER_IS_MODULE_PRIVATE'], [
  ['ledger specifies modules/sdlc/src and entrypoint import', () => source.interfaces.includes('implemented beneath\n`modules/sdlc/src/`') && source.interfaces.includes('SDLC module entrypoint')],
  ['ledger rejects context/contribution/plugin placement', () => source.interfaces.includes('**not** a `VdbCommandContext` field') && source.interfaces.includes('separately imported core plugin')],
]);
step('B3', 'confirm Phase 1 owns the transaction boundary', ['PLANS_EXTEND_CORE_TRANSACTION_BOUNDARY'], [
  ['unit of work exposes transaction only internally', () => source.unit.includes('@internal') && source.unit.includes('modules continue to use public service façades')],
  ['relationship coordinator exposes an internal-only core transaction helper', () => source.coordinator.includes('@internal Core composition seam') && source.coordinator.includes('async createInTransaction') && source.coordinator.includes('commit/rollback boundary')],
]);
step('B4', 'confirm plans extend rather than bypass core', ['PLANS_EXTEND_CORE_TRANSACTION_BOUNDARY'], [
  ['ledger requires generic facade and declarative DTOs', () => source.interfaces.includes('another public core façade') && source.interfaces.includes('modules submit declarative DTOs')],
  ['ledger prohibits copying illustrative interfaces', () => source.interfaces.includes('must not copy an example interface into production unchanged')],
]);
step('B5', 'confirm context, relationship, and tests stay generic', ['CONTEXT_AND_TEST_BOUNDARIES_REMAIN_GENERIC'], [
  ['context has no SDLC capture field', () => !/snapshotCapture|sdlcCapture/i.test(source.context)],
  ['ledger limits context additions to generic facades', () => source.interfaces.includes('Add only generic `assertions` and `mutationPlans` façades')],
  ['ledger preserves direct relationships and exact refs', () => source.interfaces.includes('Preserve direct structural relationships') && source.interfaces.includes('namespace-qualified `{ logicalId, recordId }` exact refs')],
  ['ledger names colocated module tests and root audits', () => source.interfaces.includes('`modules/sdlc/tests/`') && source.interfaces.includes('root audits invoke the real CLI')],
]);

let success = true;
console.log('\nStep summary:');
for (const result of steps) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title} | ${result.checks.map((c) => `${c.passed ? 'PASS' : 'FAIL'} ${c.label}`).join('; ')}`); success &&= result.passed; }
console.log('\nInvariant proof summary:');
for (const [id, required] of Object.entries(INVARIANTS)) { const proven = required.every((id) => steps.find((step) => step.id === id)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${required.join(', ')}]`); success &&= proven; }
console.log(`\nAudit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);

function step(id, title, proves, checks) {
  console.log(`\nSTEP ${id}: ${title}`);
  console.log(`Proves: ${proves.join(', ')}`);
  console.log(`Process invocation: node scripts/test/phase2_contract_reconciliation_test.js${strict ? ' --strict' : ''}`);
  const outcomes = checks.map(([label, test]) => { const passed = Boolean(test()); console.log(`ASSERTION ${passed ? 'PASS' : 'FAIL'}: ${label}`); return { label, passed }; });
  steps.push({ id, title, checks: outcomes, passed: outcomes.every((check) => check.passed) });
}