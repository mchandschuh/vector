#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
import { createIsolatedAuditDatabase } from './support/isolated_audit_database.mjs';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';
// Module trust roots and persisted installations are loaded by the server at startup, so this
// audit runs its own server (configured from the audit workspace) against its own database.
const isolatedDatabase = await createIsolatedAuditDatabase(auditDatabaseFromArgv(process.argv), { label: 'temporal_port' });
const auditDatabase = isolatedDatabase.database;
const databaseArgs = isolatedDatabase.args;
/** Fresh-process proof that a trusted non-SDLC module uses generic temporal lifecycle mechanics. */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const tsx = join(root, 'node_modules', '.bin', 'tsx'); const cli = join(root, 'src', 'cli', 'main.ts');
const strict = process.argv.includes('--strict'); const workspace = mkdtempSync(join(tmpdir(), 'vector-temporal-portability-'));
const moduleId = 'temporal-portability-audit'; const version = '1.0.0'; // The synthetic module is a test fixture of this repository. The runtime refuses module trees that
// contain symbolic links, and installs are recorded with their source path, so install a copy that
// lives in the audit workspace; the audit's database is isolated and dropped at the end, so no
// persisted installation outlives the copy.
const moduleFixture = join(root, 'tests', 'fixtures', 'modules', 'temporal-portability');
const moduleDir = join(workspace, 'modules', moduleId);
const namespace = `p324portable${Date.now().toString(36)}`;
const steps = [];
cpSync(moduleFixture, moduleDir, { recursive: true });
const invariants = {
  SYNTHETIC_MODULE_RELOADS_THROUGH_STANDARD_RUNTIME: ['H1', 'B1', 'B2'],
  SYNTHETIC_MODULE_RECEIVES_GENERIC_TEMPORAL_POLICIES: ['B3', 'B4', 'B5', 'B6', 'B7'],
  SYNTHETIC_NEVER_POLICY_HAS_NO_INHERITED_SUCCESSOR: ['B7', 'N1'],
  TEMPORAL_PORTABILITY_FIXTURES_ARE_TORN_DOWN: ['T1', 'T2'],
};
function parse(text) { try { return JSON.parse(text.trim()); } catch { return undefined; } }
function integrity(directory) { const paths = []; const visit = (path) => { for (const name of readdirSync(path).filter((entry) => entry !== ".git").sort((left, right) => left.localeCompare(right))) { const child = join(path, name); if (statSync(child).isDirectory()) visit(child); else paths.push(child); } }; visit(directory); const hash = createHash('sha256'); for (const path of paths) { const name = relative(directory, path).replaceAll('\\', '/'); const data = readFileSync(path); hash.update(`${Buffer.byteLength(name)}:${name}:${data.byteLength}:`); hash.update(data); } return `sha256:${hash.digest('hex')}`; }
let managedServer;
async function startServer() {
  managedServer?.stop();
  await managedServer?.exited();
  managedServer = await startManagedVectorServer({ cwd: workspace, database: auditDatabase, dedicated: true, env: { VDB_EMBEDDING_SUPERVISOR_ENABLED: 'false', VDB_AGENT_WORK_SUPERVISOR_ENABLED: 'false' } });
}
process.once('exit', () => managedServer?.stop());
process.once('SIGTERM', () => { managedServer?.stop(); process.exit(143); });
function run(id, title, purpose, args, expectedExit, checks) {
  const process = spawnSync(tsx, [cli, ...args, ...databaseArgs], { cwd: workspace, encoding: 'utf8' }); const parsed = parse(process.stdout) ?? parse(process.stderr); const exit = typeof process.status === 'number' ? process.status : 1;
  let passed = exit === expectedExit;
  console.log(`\n${'-'.repeat(105)}\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nUser-facing command: vector ${args.map(JSON.stringify).join(' ')}\nProcess invocation: ${tsx} ${cli} ${args.map(JSON.stringify).join(' ')}\n--- STDOUT ---\n${process.stdout.trim() || '(empty)'}\n--- STDERR ---\n${process.stderr.trim() || '(empty)'}\n--- EXIT ---\n${exit}`);
  for (const [label, check] of checks) { const ok = check(parsed, process); passed &&= ok; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); }
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id}`); steps.push({ id, passed }); return { parsed, passed };
}
function readAll(id) { return run(id, 'Read synthetic module temporal segments', 'Obtain exact captured segment/revision provenance.', ['temporal', 'relationships', '--namespace', namespace, '--limit', '100', '--json'], 0, [['returns relationships', (output) => Array.isArray(output?.result?.relationships)]]); }
function transition(row, action, correlationId) { return JSON.stringify({ actor: { kind: 'service', id: 'portability-audit' }, validTime: { from: '2026-08-13T00:00:00Z' }, projectionName: 'temporal-read-model', correlationId, decisions: [{ logicalRelationshipId: row.logicalRelationshipId, expectedRelationshipId: row.canonicalRelationshipId, expectedSegmentId: row.segmentId, expectedEffectivePolicyDigest: row.effectivePolicyDigest, action, ...(action === 're-specify' ? { reSpecification: { reason: 'synthetic-revalidation' } } : {}), ...(action === 'do-not-carry' ? { reason: 'synthetic-exact-scope' } : {}) }] }); }

console.log(`Temporal Portability Audit\nRepository: ${root}\nMode: ${strict ? 'strict' : 'default'}\nWorkspace: ${workspace}\nNamespace: ${namespace}`);
console.log('Scope: the synthetic non-SDLC fixture module (tests/fixtures/modules/temporal-portability, copied into the audit workspace) is installed, reloaded by fresh CLI processes, and supplies five declarative policies to the existing generic temporal lifecycle route; a temporary workspace isolates only audit configuration. Non-goals: SDLC domain rules, module source attack coverage, projection membership, and external module audit execution remain separately owned.');
for (const [id, required] of Object.entries(invariants)) console.log(`INVARIANT ${id} requires ${required.join(', ')}`);
try {
  const digest = integrity(moduleDir);
  writeFileSync(join(workspace, '.vdbrc.json'), JSON.stringify({ database: { host: auditDatabase.host, port: Number(auditDatabase.port), database: auditDatabase.database, user: auditDatabase.user, password: auditDatabase.password, ssl: auditDatabase.ssl }, modules: { trustedLocalRoots: [moduleDir], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [{ moduleId, moduleVersion: version, sourceKind: 'local-path', sourceLocation: moduleDir, entrypoint: 'index.mjs', sourceIntegrity: digest }] } }));
  await startServer();
  run('H1', 'Discover module installation surface', 'Public module installation is the only supported lifecycle setup route.', ['module', 'install', '--help'], 0, [['renders module install usage', (_output, process) => process.stdout.includes('module install <module-id>')]]);
  run('S1', 'Create isolated portability namespace', 'Fixture isolation.', ['namespace', 'create', namespace, '--json'], 0, [['creates namespace', (output) => output?.name === namespace]]);
  run('B1', 'Install trusted synthetic module', 'Standard public installation persists its schema and five policy definitions.', ['module', 'install', moduleId, '--namespace', namespace, '--expected-version', version, '--json'], 0, [['returns all five installed definitions', (output) => output?.outcome === 'installed' && output?.installation?.moduleId === moduleId && output?.installedRelationshipDefinitionLogicalIds?.length === 5]]);
  // A fresh authoritative server process verifies and loads the persisted installation.
  await startServer();
  run('B2', 'Reload synthetic module in a fresh CLI process', 'The persisted installation is verified and the contributed command is routed without core special casing.', ['temporal-portability-fixture', '--namespace', namespace, '--json'], 0, [['returns synthetic module identity and all policies', (output) => output?.moduleId === moduleId && output?.version === version && JSON.stringify(output?.policies) === JSON.stringify(['always', 'untilInvalidated', 'revalidate', 'recompute', 'never'])]]);
  const cases = [['always', 'portableAlways', 'carry'], ['untilInvalidated', 'portableUntil', 'carry'], ['revalidate', 'portableRevalidate', 're-specify'], ['recompute', 'portableRecompute', 'queue-recompute'], ['never', 'portableNever', 'do-not-carry']];
  for (const [index, [policy, predicate, action]] of cases.entries()) {
    const source = `source-${policy}`; const target = `target-${policy}`;
    for (const logicalId of [source, target]) run(`S-${policy}-${logicalId}`, 'Create portable endpoint', 'Independent public endpoint fixture.', ['add', '--namespace', namespace, '--logical-id', logicalId, '--type', 'note', '--title', logicalId, '--content', logicalId, '--json'], 0, [['returns logical ID', (output) => output?.logicalId === logicalId]]);
    run(`S-rel-${policy}`, 'Create synthetic-module governed relationship', 'Capture module-owned declarative policy through generic relationship creation.', ['relate', source, target, '--namespace', namespace, '--type', predicate, '--category', 'logical', '--json'], 0, [['returns exact synthetic policy', (output) => output?.receipt?.moduleId === moduleId && output?.receipt?.effectiveCarryPolicy?.effectivePolicy === policy]]);
    const row = readAll(`S-read-${policy}`).parsed?.result?.relationships?.find((item) => item.predicate === predicate && item.sourceRecordId);
    const result = run(`B${index + 3}`, `Execute generic ${action} lifecycle outcome`, 'Public core update consumes the synthetic module captured policy without module-specific route logic.', ['update', source, '--namespace', namespace, '--content', `successor-${policy}`, '--temporal-transition', transition(row, action, `portable-${policy}`), '--json'], 0, [['returns successor record version', (output) => output?.version === 2]]);
    const afterRows = readAll(`P-${policy}`).parsed?.result?.relationships ?? [];
    const successor = afterRows.find((item) => item.predicate === predicate && item.sourceRecordId === result.parsed?.recordId);
    const provenance = action === 'carry' || action === 're-specify'
      ? successor?.inheritedFromSegmentId === row?.segmentId && successor?.effectivePolicyDigest === row?.effectivePolicyDigest
      : !successor;
    steps.push({ id: `P-${policy}-provenance`, passed: provenance }); console.log(`${provenance ? 'PASS' : 'FAIL'} P-${policy}-provenance: canonical read retains captured synthetic policy provenance`);
    if (policy === 'never') {
      const after = afterRows;
      const inherited = after.some((item) => item.predicate === predicate && item.sourceRecordId === result.parsed?.recordId);
      const passed = !inherited; steps.push({ id: 'N1', passed }); console.log(`${passed ? 'PASS' : 'FAIL'} N1: synthetic never policy created no inherited successor`);
    }
  }
} catch (error) { console.error('AUDIT HARNESS ERROR', error); steps.push({ id: 'HARNESS', passed: false }); }
finally {
  run('T1', 'Delete isolated portability namespace', 'Remove durable fixture state.', ['namespace', 'delete', namespace, '--force', '--json'], 0, [['deletes namespace', (output) => output?.deleted === true]]);
  managedServer?.stop(); await managedServer?.exited();
  await isolatedDatabase.drop().catch((error) => { console.error(`Isolated database teardown failure: ${error instanceof Error ? error.message : String(error)}`); });
  rmSync(workspace, { recursive: true, force: true }); const removed = !existsSync(workspace); steps.push({ id: 'T2', passed: removed }); console.log(`${removed ? 'PASS' : 'FAIL'} T2: temporary audit workspace, including the module copy, removed; the installation that referenced it was in the dropped isolated database`);
}
console.log('\nAudit Summary'); let proven = true;
for (const step of steps) console.log(`${step.passed ? 'PASS' : 'FAIL'} ${step.id}`);
for (const [id, required] of Object.entries(invariants)) { const pass = required.every((stepId) => steps.some((step) => step.id === stepId && step.passed)); console.log(`${pass ? 'PROVEN' : 'NOT PROVEN'} ${id} [${required.join(', ')}]`); proven &&= pass; }
if (strict && (!proven || steps.some((step) => !step.passed))) process.exit(1);