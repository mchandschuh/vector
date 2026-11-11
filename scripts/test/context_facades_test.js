#!/usr/bin/env node
/** Strict source-and-unit evidence for generic public assertion/plan façade integration. */
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const source = (path) => readFileSync(join(root, path), 'utf8');
const contracts = source('src/core/contracts/VdbCommandContext.ts');
const factory = source('src/core/cli/ContextFactory.ts');
const introspection = source('src/commands/command/module-list.command.ts');
const forbidden = /sdlc|SnapshotCapture|GitCapture/i;
const invariants = {
  CONTEXT_EXPOSES_ONLY_GENERIC_ASSERTION_AND_PLAN_FACADES: /readonly assertions: RelationshipAssertionFacade/.test(contracts) && /readonly mutationPlans: MutationPlanService/.test(contracts) && !forbidden.test(contracts),
  FACTORY_COMPOSES_DURABLE_GENERIC_FACADES_WITHOUT_EXPOSING_TRANSACTION_PORTS: /new PostgresRelationshipAssertionRepository\(storage\)/.test(factory) && /new MutationPlanService\(storage, new PostgresMutationPlanOperationExecutor/.test(factory) && !/readonly assertionRepository|readonly executor|readonly transaction/.test(contracts),
  INTROSPECTION_DISCLOSES_GENERIC_CAPABILITIES_NOT_DOMAIN_POLICY: /capabilities: \{ assertions: true, mutationPlans: true \}/.test(introspection) && !forbidden.test(introspection),
};
const command = ['test', '--', '--run', 'tests/unit/cli/ContextFactory.test.ts', 'tests/unit/contracts/ErrorMapper.domainValidation.test.ts', 'tests/unit/commands/command.introspection.test.ts'];
const run = spawnSync('npm', command, { cwd: root, encoding: 'utf8' });
console.log('Generic Context Façade Audit');
console.log(`Repository: ${root}\nMode: ${strict ? 'strict' : 'report'}`);
console.log('Scope: generic context wiring, stable public errors, formatter-safe envelopes, and capability introspection.');
for (const [id, passed] of Object.entries(invariants)) console.log(`${passed ? 'PROVEN' : 'NOT PROVEN'} ${id}`);
console.log(`--- TEST OUTPUT ---\n${run.stdout || '(empty)'}\n${run.stderr || ''}\n--- EXIT CODE ---\n${run.status ?? 1}`);
const passed = Object.values(invariants).every(Boolean) && run.status === 0;
console.log(`Audit result: ${passed ? 'PASS' : 'FAIL'}`);
if (strict && !passed) process.exit(1);