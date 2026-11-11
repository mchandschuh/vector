#!/usr/bin/env node
/** Static P3-D9 release-control audit; it does not claim PostgreSQL lifecycle integration. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const strict = process.argv.includes('--strict');
const root = resolve(import.meta.dirname, '../..');
const inventory = readFileSync(resolve(root, 'src/core/temporal/TemporalLifecycleRouteInventory.ts'), 'utf8');
const service = readFileSync(resolve(root, 'src/core/temporal/TemporalLifecycleService.ts'), 'utf8');
const recordService = readFileSync(resolve(root, 'src/core/storage/RecordService.ts'), 'utf8');
const required = [
  ['record-update', 'src/core/storage/RecordService.ts'],
  ['mutation-plan-record-composition', 'src/core/mutations/PostgresMutationPlanOperationExecutor.ts'],
  ['governed-direct-relationship', 'src/core/relationships/RelationshipMutationCoordinator.ts'],
  ['governed-assertion', 'src/core/assertions/RelationshipAssertionService.ts'],
  ['jsonl-temporal-replay', 'src/core/storage/JsonlTransferService.ts'],
  ['relationship-definition-successor', 'src/core/relationships/relationshipDefinitionService.ts'],
  ['module-schema-successor', 'src/core/modules/PostgresModuleInstallationService.ts'],
  ['schema-successor', 'src/core/schemas/SchemaService.ts'],
];
const checks = [
  ['B1', 'inventory contains every discovered successor-producing route', () => required.every(([id, source]) => inventory.includes(`id: '${id}'`) && inventory.includes(`source: '${source}'`))],
  ['B2', 'all listed routes are core-owned and only record-update is lifecycle-enabled', () => {
    const routes = [...inventory.matchAll(/\{ id: '([^']+)', owner: '([^']+)', source: '([^']+)', disposition: '([^']+)'/g)];
    if (routes.length !== required.length) return false;
    const byId = new Map(routes.map(([, id, owner, , disposition]) => [id, { owner, disposition }]));
    return required.every(([id]) => byId.get(id)?.owner === 'core')
      && byId.get('record-update')?.disposition === 'lifecycle-enabled'
      && required.filter(([id]) => id !== 'record-update').every(([id]) => byId.get(id)?.disposition === 'fail-closed');
  }],
  ['B3', 'every route declares the required total lock order', () => inventory.includes("['namespace', 'logical-record', 'incident-segment', 'projection']")],
  ['N1', 'automatic never carry has a stable core rejection', () => service.includes("code = 'TEMPORAL_NEVER_CARRY'") && service.includes("request.carryPolicy === 'never'")],
  ['N2', 'record temporal requests reject before legacy successor writes', () => recordService.indexOf('assertTransitionAllowed(input.temporalTransition)') < recordService.indexOf("UPDATE record_versions SET is_current = false, status = 'superseded'")],
];

console.log('Scope: P3-D9 static route inventory and temporal-admission guards for release-control routes.');
console.log('Non-goals: proving PostgreSQL lifecycle transaction behavior; that evidence belongs to focused unit/integration suites.');
let passed = true;
for (const [id, title, test] of checks) {
  const ok = Boolean(test());
  passed &&= ok;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${title}`);
}
console.log(`${passed ? 'PROVEN' : 'NOT PROVEN'} ROUTE_INVENTORY_STATIC [${checks.map(([id]) => id).join(', ')}]`);
if (strict && !passed) process.exit(1);