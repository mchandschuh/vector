#!/usr/bin/env node

/** Strict operator-facing pre-load audit for module-owned definition artifacts. */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const tsx = join(root, 'node_modules', '.bin', 'tsx');
const strict = process.argv.includes('--strict');
const reportOnly = process.argv.includes('--report');
const runner = `
import { DefinitionArtifactAuditor } from './src/core/schemas/DefinitionArtifactAuditor.ts';
(async () => {
  const result = await new DefinitionArtifactAuditor().auditModuleRoot('./modules');
  console.log(JSON.stringify(result));
  process.exit(result.valid ? 0 : 1);
})();
`;
const invariants = {
  MODULE_ROOTS_ARE_DISCOVERABLE: 'The production auditor discovers each module-owned schemas/definitions root.',
  DEFINITION_ARTIFACTS_ARE_PARSEABLE: 'Every definition artifact is strict JSON and has the required envelope identity.',
  RECORD_SCHEMAS_ARE_EXECUTABLE: 'Every embedded record schema compiles through the production SchemaValidator.',
  COMMON_TYPES_ARE_EXECUTABLE: 'The trusted core common-types resource compiles before module definitions are evaluated.',
  FIELD_DOCUMENTATION_IS_COMPLETE: 'Every property in a core/common/embedded schema has a detailed semantic description.',
  MODULE_CATALOGS_ARE_COMPLETE: 'Every definition artifact is classified once by trusted module-release installation metadata.',
  RESERVED_DEFINITIONS_ARE_NOT_LOADABLE: 'Future-reserved vocabulary compiles for design review but is omitted from catalog-derived installation selection.',
  RELATIONSHIP_POLICIES_ARE_EXECUTABLE: 'Every relationship policy materializes and validates through the production SchemaValidator.',
  PRELOAD_AUDIT_FAILS_CLOSED: 'Any audit failure produces a non-zero exit status.',
};

console.log('='.repeat(110));
console.log('Definition Artifact Audit');
console.log('='.repeat(110));
console.log(`Repository root: ${root}`);
console.log(`Mode: ${reportOnly ? 'report' : strict ? 'strict' : 'default'}`);
console.log(`Exit policy: ${reportOnly ? 'report-only (always zero; failures remain explicit)' : strict ? 'strict (non-zero when any check fails)' : 'default (non-zero when any check fails)'}`);
console.log('\nInvariants:');
for (const [id, description] of Object.entries(invariants)) console.log(`- ${id}: ${description}`);
console.log('\nProduction auditor invocation:');
console.log(`  ${tsx} --eval ${JSON.stringify(runner)}`);

const result = spawnSync(tsx, ['--eval', runner], { cwd: root, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } });
console.log('\n--- STDOUT ---');
console.log(result.stdout || '(empty)');
console.log('--- STDERR ---');
console.log(result.stderr || '(empty)');
console.log('--- EXIT CODE ---');
console.log(String(result.status ?? 1));

let parsed = null;
try { parsed = JSON.parse(result.stdout); } catch { /* reported as a failed check */ }
const generatedCatalog = spawnSync('node', ['scripts/generate_module_catalog.js', '--check'], { cwd: root, encoding: 'utf8' });

const checks = [
  ['auditor returned parseable JSON report', parsed !== null],
  ['auditor exit code is zero', result.status === 0],
  ['report marks catalog valid', parsed?.valid === true],
  ['all checked-in module roots were discovered', parsed?.moduleCount === 5],
  ['all 49 record definitions were validated and compiled', parsed?.recordDefinitionCount === 49],
  ['all 54 relationship definitions were validated', parsed?.relationshipDefinitionCount === 54],
  ['catalog reports the approved 38 Phase 1, four Phase 6, one Phase 7, and one Phase 9 selected definitions', parsed?.installStatusCounts?.['phase-1-enabled'] === 38 && parsed?.installStatusCounts?.['phase-6-enabled'] === 4 && parsed?.installStatusCounts?.['phase-7-enabled'] === 1 && parsed?.installStatusCounts?.['phase-9-enabled'] === 1],
  ['report contains no validation issues', Array.isArray(parsed?.issues) && parsed.issues.length === 0],
  ['generated combined module catalog is current', generatedCatalog.status === 0],
];
let passed = true;
console.log('\nChecks:');
for (const [label, ok] of checks) {
  console.log(`- ${ok ? 'PASS' : 'FAIL'} :: ${label}`);
  if (!ok) passed = false;
}
if (generatedCatalog.status !== 0) console.log(`\n--- GENERATED CATALOG CHECK ---\n${generatedCatalog.stdout}${generatedCatalog.stderr}`);
console.log(`\nResult: ${passed ? 'PROVEN' : 'NOT PROVEN'}`);
if (!passed && reportOnly) {
  console.log('Report-only mode retains diagnostics and exits 0; use --strict for a CI gate.');
}
process.exit(passed || reportOnly ? 0 : 1);
