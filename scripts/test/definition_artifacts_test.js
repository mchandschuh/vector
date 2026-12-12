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
import { coreModuleRoot } from './src/core/modules/moduleLocations.ts';
(async () => {
  // Vector ships only the core module; domain modules are separate repositories that audit themselves.
  const result = await new DefinitionArtifactAuditor().auditModules({ coreRoot: coreModuleRoot(), moduleRoots: [] });
  console.log(JSON.stringify(result));
  process.exit(result.valid ? 0 : 1);
})();
`;
const invariants = {
  MODULE_ROOTS_ARE_DISCOVERABLE: 'The production auditor discovers the core module schemas/definitions root shipped with Vector.',
  DEFINITION_ARTIFACTS_ARE_PARSEABLE: 'Every definition artifact is strict JSON and has the required envelope identity.',
  RECORD_SCHEMAS_ARE_EXECUTABLE: 'Every embedded record schema compiles through the production SchemaValidator.',
  COMMON_TYPES_ARE_EXECUTABLE: 'The trusted core common-types resource compiles before module definitions are evaluated.',
  FIELD_DOCUMENTATION_IS_COMPLETE: 'Every property in a core/common/embedded schema has a detailed semantic description.',
  MODULE_CATALOGS_ARE_COMPLETE: 'Every definition artifact is classified once by trusted module-release installation metadata.',
  RESERVED_DEFINITIONS_ARE_NOT_LOADABLE: 'Future-reserved vocabulary compiles for design review but is omitted from catalog-derived installation selection (the core catalog has none; selection is proven by tests/unit/schemas/ModuleCatalog.test.ts and ModuleDefinitionPreflight.test.ts).',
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

const checks = [
  ['auditor returned parseable JSON report', parsed !== null],
  ['auditor exit code is zero', result.status === 0],
  ['report marks catalog valid', parsed?.valid === true],
  ['the core module was audited', parsed?.moduleCount === 1],
  ['all four core record definitions were validated and compiled', parsed?.recordDefinitionCount === 4],
  ['all three core relationship definitions were validated', parsed?.relationshipDefinitionCount === 3],
  ['the core catalog reports six bootstrap and one system definition', parsed?.installStatusCounts?.['core-bootstrap'] === 6 && parsed?.installStatusCounts?.['core-system'] === 1],
  ['report contains no validation issues', Array.isArray(parsed?.issues) && parsed.issues.length === 0],
];
let passed = true;
console.log('\nChecks:');
for (const [label, ok] of checks) {
  console.log(`- ${ok ? 'PASS' : 'FAIL'} :: ${label}`);
  if (!ok) passed = false;
}
console.log(`\nResult: ${passed ? 'PROVEN' : 'NOT PROVEN'}`);
if (!passed && reportOnly) {
  console.log('Report-only mode retains diagnostics and exits 0; use --strict for a CI gate.');
}
process.exit(passed || reportOnly ? 0 : 1);
