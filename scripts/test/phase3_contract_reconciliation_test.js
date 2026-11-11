#!/usr/bin/env node
/** Static evidence that Phase 03 names existing seams without exposing temporal writes to modules. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const read = (path) => readFileSync(join(root, path), 'utf8');
const ledger = read('.docs/workflows/sdlc/phases/03/reconciliation-ledger.md');
const files = {
  records: read('src/core/storage/RecordService.ts'), plans: read('src/core/mutations/PostgresMutationPlanOperationExecutor.ts'),
  relationships: read('src/core/relationships/RelationshipMutationCoordinator.ts'), assertions: read('src/core/assertions/RelationshipAssertionService.ts'),
  transfers: read('src/core/storage/JsonlTransferService.ts'), context: read('src/core/contracts/VdbCommandContext.ts'),
  factory: read('src/core/cli/ContextFactory.ts'), migrations: read('src/core/storage/postgres/migrationInventory.ts'), validation: read('src/core/relationships/validation.ts'),
};
const checks = [
  ['ledger maps every required current seam', () => ['RecordService.updateInTransaction', 'PostgresMutationPlanOperationExecutor', 'RelationshipMutationCoordinator.createInTransaction', 'RelationshipAssertionService.createInTransaction', 'JsonlTransferService.import', 'VdbCommandContext', 'POSTGRES_MIGRATION_INVENTORY'].every((name) => ledger.includes(name))],
  ['record and plan composition seams exist', () => files.records.includes('async updateInTransaction') && files.plans.includes('class PostgresMutationPlanOperationExecutor')],
  ['direct and assertion composition seams remain core-only', () => files.relationships.includes('@internal Core composition seam') && files.assertions.includes('@internal Core-only composition seam')],
  ['context exposes generic façades rather than transaction ports', () => !/readonly\s+temporal.*(?:StorageProviderTx|Repository)|StorageProviderTx.*temporal/i.test(files.context) && files.factory.includes('const mutationPlans')],
  ['phase 2 transfer and migration bounds are explicit', () => files.transfers.includes("JSONL_TRANSFER_FORMAT = 'vector.phase2.jsonl'") && files.migrations.includes("'022_mutation_plan_idempotency.sql'")],
  ['validator contract contains no module transaction handle', () => files.validation.includes('interface DomainValidationTransaction') && !files.validation.includes('StorageProviderTx;')],
  ['ledger fails closed and preserves legacy compatibility', () => ledger.includes('`TEMPORAL_ROUTE_UNAVAILABLE`') && ledger.includes('Existing unoptioned update unchanged') && ledger.includes('Phase 02 authored assertions stay append-only')],
];
let success = true;
console.log('Phase 3 Contract Reconciliation Audit');
console.log(`Mode: ${strict ? 'strict' : 'report'}`);
for (const [label, test] of checks) { const passed = Boolean(test()); console.log(`ASSERTION ${passed ? 'PASS' : 'FAIL'}: ${label}`); success &&= passed; }
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);