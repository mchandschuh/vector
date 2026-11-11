#!/usr/bin/env node
/** Contract-only evidence index for registry-collision behavior; it does not prove fresh-process CLI routing. */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditDatabaseEnvironment, auditDatabaseFromArgv } from '../auditConfiguration.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const auditDatabase = auditDatabaseFromArgv(process.argv);
const invariants = {
  'registry.collision.module-id': ['tests/unit/modules/moduleContracts.test.ts :: rejects a duplicate loaded module ID even when its runtime identity matches'],
  'registry.collision.command-name': ['tests/unit/cli/runtimeStartup.test.ts :: module command collision coverage'],
  'registry.collision.core-command': ['tests/unit/cli/runtimeStartup.test.ts :: core command collision coverage'],
  'registry.collision.core-family': ['tests/unit/cli/runtimeStartup.test.ts :: core command family collision coverage'],
  'registry.collision.predicate-owner': ['tests/integration/relationshipDefinition.integration.test.ts :: active definition ownership collision coverage'],
  'registry.collision.structured-envelope': ['tests/unit/modules/moduleContracts.test.ts', 'tests/unit/cli/runtimeStartup.test.ts', 'tests/integration/relationshipDefinition.integration.test.ts :: structured collision DTO coverage'],
};
console.log('Registry Collision Evidence Index');
console.log(`Mode: ${strict ? 'strict' : 'default'}`);
console.log('Classification: CONTRACT-ONLY. This focused-test index does not prove fresh-process CLI routing or source import rejection.');
console.log('Scope: deterministic in-memory runtime composition plus persisted Postgres active-definition ownership; no ownership-transfer policy is registered in Phase 1.');
for (const [id, evidence] of Object.entries(invariants)) console.log(`- ${id}\n  Evidence: ${evidence.join('; ')}`);
const command = ['test', '--', '--run', 'tests/unit/modules/moduleContracts.test.ts', 'tests/unit/cli/runtimeStartup.test.ts', 'tests/integration/relationshipDefinition.integration.test.ts'];
console.log(`\nCommand: npm ${command.join(' ')}`);
const run = spawnSync('npm', command, { cwd: root, encoding: 'utf8', env: auditDatabaseEnvironment(auditDatabase, { ...process.env, FORCE_COLOR: '0' }) });
console.log(`\n--- STDOUT ---\n${run.stdout || '(empty)'}--- STDERR ---\n${run.stderr || '(empty)'}--- EXIT CODE ---\n${run.status ?? 1}`);
const checked = run.status === 0;
for (const id of Object.keys(invariants)) console.log(`${checked ? 'CONTRACT-CHECKED' : 'CONTRACT-CHECK-FAILED'} ${id} [focused test files]`);
process.exit(checked || !strict ? 0 : 1);