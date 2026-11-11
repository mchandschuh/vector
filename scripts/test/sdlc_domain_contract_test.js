#!/usr/bin/env node
/** Contract-only evidence index for enabled SDLC artifacts; it does not prove database runtime enforcement. */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const strict = process.argv.includes('--strict');
const run = spawnSync('npm', ['test', '--', '--run', 'modules/sdlc/tests/unit/SdlcDomainContractScenario.test.ts'], { cwd: root, encoding: 'utf8' });
const invariants = {
  sdlc_accepts_topology: 'SdlcDomainContractScenario.test.ts :: sdlc_accepts_change_request_requirement_decision_work_artifact_test topology',
  sdlc_rejects_cycles: 'SdlcDomainContractScenario.test.ts :: sdlc_accepts_recursive_work_decomposition_and_rejects_a_cycle',
  sdlc_rejects_bad_contracts: 'SdlcDomainContractScenario.test.ts :: sdlc_rejects_bad_endpoint_and_invalid_enabled_document',
  sdlc_cross_namespace_options: 'SdlcDomainContractScenario.test.ts :: sdlc_validates_allow_deny_and_inherit_cross_namespace options',
  sdlc_generic_fallback: 'SdlcDomainContractScenario.test.ts :: sdlc_enforces_inherited_cross_namespace decisions and allows generic fallback',
  sdlc_future_reserved_excluded: 'SdlcDomainContractScenario.test.ts :: sdlc_excludes_future_reserved_execution vocabulary from the enabled domain surface',
};
console.log('SDLC Domain Contract Evidence Index');
console.log(`Mode: ${strict ? 'strict' : 'default'}`);
console.log('Classification: CONTRACT-ONLY. The evaluator interprets static artifacts; this is not a database-loader, CLI-routing, or host-authorization proof.');
for (const [id, evidence] of Object.entries(invariants)) console.log(`- ${id}\n  Evidence: modules/sdlc/tests/unit/${evidence}`);
console.log('\n--- STDOUT ---\n' + (run.stdout || '(empty)'));
console.log('--- STDERR ---\n' + (run.stderr || '(empty)'));
console.log(`--- EXIT CODE ---\n${run.status ?? 1}`);
console.log(`\nResult: ${run.status === 0 ? 'CONTRACT-CHECKED' : 'CONTRACT-CHECK-FAILED'}`);
process.exit(run.status === 0 || !strict ? 0 : 1);
