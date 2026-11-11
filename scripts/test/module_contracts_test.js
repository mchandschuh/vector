#!/usr/bin/env node
/** Contract-only evidence index for the domain-module platform; this is not CLI or persistence proof. */
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const invariants = {
  'module.contract.public-barrel': { description: 'Public-barrel imports support a synthetic external-style module.', evidence: ['moduleContracts.test.ts :: accepts a synthetic non-SDLC module with all generic contribution slots'] },
  'module.contract.domain-neutral': { description: 'A non-SDLC fixture supplies command, schema, policy, validator, and audit slots.', evidence: ['moduleContracts.test.ts :: accepts a synthetic non-SDLC module with all generic contribution slots'] },
  'module.contract.phase2-portability': { description: 'A non-SDLC fixture contributes asserted policy/applicability and submits a compound plan through public facades.', evidence: ['moduleContracts.test.ts :: submits a compound asserted observation through only the public mutation-plan facade', 'moduleContracts.test.ts :: registers the fixture applicability provider without an SDLC-specific core branch'] },
  'module.contract.fixture-provenance': { description: 'Auxiliary fixture schemas/policies exist but are not production module roots.', evidence: ['fixture files listed below'] },
  'module.identity.complete': { description: 'Fingerprint comparison covers every runtime-identity component.', evidence: ['moduleContracts.test.ts :: has stable fingerprints and compares every runtime identity component'] },
  'module.identity.deterministic': { description: 'Equivalent identity objects have one stable fingerprint.', evidence: ['moduleContracts.test.ts :: has stable fingerprints and compares every runtime identity component'] },
  'module.installation.active-only': { description: 'Disabled/unavailable installation rows are not runtime identities.', evidence: ['moduleContracts.test.ts :: produces active runtime identity only for active installations'] },
  'module.registry.idempotent': { description: 'Exact duplicate registration does not replace the original.', evidence: ['moduleContracts.test.ts :: rejects a duplicate loaded module ID even when its runtime identity matches'] },
  'module.registry.sorted': { description: 'Registry listing is deterministically module-ID sorted.', evidence: ['moduleContracts.test.ts :: registers modules, retrieves them by stable ID, and returns an ID-sorted snapshot'] },
  'module.registry.no-winner-selection': { description: 'Identity conflicts fail closed and preserve prior registry state.', evidence: ['moduleContracts.test.ts :: rejects an identity conflict by * without overwriting the original'] },
  'module.registry.source-id-match': { description: 'Module/source identity mismatch is rejected before registration.', evidence: ['moduleContracts.test.ts :: rejects a declared module/source ID mismatch before it can enter the registry'] },
  'module.contract.composition': { description: 'Verifier, loader, registry, and installation interfaces compose without I/O.', evidence: ['moduleContracts.test.ts :: composes fake verifier, loader, registry, and installation service without filesystem imports or storage writes'] },
};
console.log('Module Contract Evidence Index');
console.log(`Mode: ${strict ? 'strict' : 'default'}`);
console.log('Classification: CONTRACT-ONLY. A passing result proves focused test coverage only; it is not operational CLI, source-loading, or persistence evidence.');
console.log('Scope: public contracts and in-memory registry only; no source loading, persistence, or CLI routing claim.');
console.log('Invariant-to-test evidence map:');
for (const [id, item] of Object.entries(invariants)) console.log(`- ${id}: ${item.description}\n  Evidence: ${item.evidence.join('; ')}`);
const fixtures = [
  'tests/fixtures/modules/contract-audit/alpha-domain.module.ts',
  'tests/fixtures/modules/contract-audit/schemas/alpha-thing.schema.json',
  'tests/fixtures/modules/contract-audit/schemas/alpha-depends-on.json',
  'tests/fixtures/modules/contract-audit/schemas/alpha-supports.json',
];
let passed = true;
console.log('\nFixture evidence:');
for (const fixture of fixtures) {
  const present = existsSync(join(root, fixture));
  console.log(`- ${fixture}: ${present ? 'PRESENT' : 'MISSING'}`);
  passed &&= present;
}
const command = ['test', '--', '--run', 'tests/unit/modules/moduleContracts.test.ts'];
console.log(`\nCommand: npm ${command.join(' ')}`);
const run = spawnSync('npm', command, { cwd: root, encoding: 'utf8' });
console.log('\n--- STDOUT ---\n' + (run.stdout || '(empty)'));
console.log('--- STDERR ---\n' + (run.stderr || '(empty)'));
console.log(`--- EXIT CODE ---\n${run.status ?? 1}`);
passed &&= run.status === 0;
console.log(`\nResult: ${passed ? 'CONTRACT-CHECKED' : 'CONTRACT-CHECK-FAILED'}`);
process.exit(passed || !strict ? 0 : 1);
