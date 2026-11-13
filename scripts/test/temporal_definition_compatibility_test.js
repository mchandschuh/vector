#!/usr/bin/env node
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);
/** Fresh-process P3-24 audit for persisted temporal policy-owner compatibility. */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');
const STRICT = process.argv.includes('--strict');
const namespace = `p324compat${Date.now().toString(36)}`;
const owner = 'compat-audit';
const steps = [];
const managedServer = await startManagedVectorServer({ database: auditDatabase });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });
const invariants = {
  TEMPORAL_POLICY_OWNER_UNAVAILABLE_FAILS_CLOSED: ['H1', 'B1', 'N1', 'N2'],
  TEMPORAL_HISTORY_RETAINS_CAPTURED_PROVENANCE_DURING_OWNER_LOSS: ['B1', 'B2'],
  TEMPORAL_POLICY_OWNER_RECOVERY_REENABLES_NEW_WORK: ['B3'],
  TEMPORAL_POLICY_OWNER_FIXTURES_ARE_TORN_DOWN: ['T1', 'T2'],
};

function json(text) { try { return JSON.parse(text.trim()); } catch { return undefined; } }
function run(id, title, purpose, args, expectedExit, assertions) {
  const result = spawnSync(TSX, [CLI, ...args, ...databaseArgs], { cwd: ROOT, encoding: 'utf8' }); const parsed = json(result.stdout ?? '') ?? json(result.stderr ?? ''); const exit = typeof result.status === 'number' ? result.status : 1;
  let passed = exit === expectedExit;
  console.log(`\n${'-'.repeat(110)}\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nUser-facing command: vector ${args.map(JSON.stringify).join(' ')}\nProcess invocation: ${TSX} ${CLI} ${args.map(JSON.stringify).join(' ')}\n--- STDOUT ---\n${(result.stdout ?? '').trim() || '(empty)'}\n--- STDERR ---\n${(result.stderr ?? '').trim() || '(empty)'}\n--- EXIT ---\n${exit}`);
  for (const [label, assertion] of assertions) { const ok = assertion(parsed); passed &&= ok; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); }
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id}`); steps.push({ id, passed }); return { parsed, passed };
}
function databaseUrl() { const host = auditDatabase.host; const port = auditDatabase.port; const database = auditDatabase.database; const user = auditDatabase.user; const password = auditDatabase.password; return `postgresql://${user}:${password}@${host}:${port}/${database}`; }
function decision(row) { return { logicalRelationshipId: row.logicalRelationshipId, expectedRelationshipId: row.canonicalRelationshipId, expectedSegmentId: row.segmentId, expectedEffectivePolicyDigest: row.effectivePolicyDigest, action: 'carry' }; }

console.log(`${'='.repeat(110)}\nTemporal Definition Compatibility Audit\n${'='.repeat(110)}`);
console.log(`Repository: ${ROOT}\nMode: ${STRICT ? 'strict' : 'default'}\nNamespace: ${namespace}`);
console.log('Scope: fresh public lifecycle writes and reads prove a disabled persisted policy owner blocks new successor work while captured history remains readable. The disabled-owner setup is the existing PostgreSQL administrative projection seam because Phase 3 has no public module-status transition command.');
console.log('Non-goals: runtime source loading/identity verification, definition replacement provenance, pagination determinism, watermark ordering, portability, and module-status command routing remain separately owned.');
for (const [id, required] of Object.entries(invariants)) console.log(`INVARIANT ${id} requires ${required.join(', ')}`);

let pool;
try {
  const created = run('H1', 'Create isolated compatibility namespace', 'Public fixture isolation.', ['namespace', 'create', namespace, '--json'], 0, [['returns generated namespace', (output) => output?.name === namespace]]);
  for (const logicalId of ['source', 'target']) run(`S-${logicalId}`, 'Create compatibility endpoint', 'Public exact endpoint fixture.', ['add', '--namespace', namespace, '--logical-id', logicalId, '--type', 'note', '--title', logicalId, '--content', logicalId, '--metadata', '{"note_time":"2026-08-13T00:00:00Z"}', '--json'], 0, [['returns requested logical ID', (output) => output?.logicalId === logicalId]]);
  run('S-definition', 'Install standalone module-owned policy', 'The initial policy has captured immutable owner/version provenance.', ['relationship', 'definition', 'install', '--namespace', namespace, '--definition', JSON.stringify({ logicalId: 'compat-policy', predicate: 'compatRelated', category: 'logical', carryPolicy: 'always', ownerModuleId: owner, ownerModuleVersion: '1.0.0' }), '--json'], 0, [['installs policy', (output) => output?.outcome === 'installed']]);
  run('S-relationship', 'Create governed relationship', 'Public route captures policy provenance in a temporal segment.', ['relate', 'source', 'target', '--namespace', namespace, '--type', 'compatRelated', '--category', 'logical', '--json'], 0, [['returns effective carry policy', (output) => output?.receipt?.effectiveCarryPolicy?.effectivePolicy === 'always']]);
  const initial = run('B1', 'Read captured temporal policy', 'Capture exact segment, digest, and revision before owner loss.', ['temporal', 'relationships', '--namespace', namespace, '--limit', '10', '--json'], 0, [['returns compatibility segment', (output) => output?.success === true && output?.result?.relationships?.some((row) => row.predicate === 'compatRelated')]]);
  const row = initial.parsed?.result?.relationships?.find((entry) => entry.predicate === 'compatRelated');
  pool = new pg.Pool({ connectionString: databaseUrl() });
  await pool.query(`INSERT INTO installed_modules (namespace,module_id,installation_logical_id,module_version,source_kind,source_location,canonical_source_location,entrypoint,api_version,status,installed_at,installed_by,updated_at) VALUES ($1,$2,'compat-install','1.0.0','local-path','/compat','/compat','index.js',1,'disabled',NOW(),'audit',NOW())`, [namespace, owner]);
  const before = run('N1-before', 'Capture pre-rejection canonical state', 'Read exact revision and source sequence before incompatible owner transition.', ['temporal', 'relationships', '--namespace', namespace, '--limit', '10', '--json'], 0, [['returns original revision', (output) => output?.result?.relationships?.some((entry) => entry.segmentId === row?.segmentId && entry.effectiveRevisionId === row?.effectiveRevisionId)]]);
  const rejected = run('N1', 'Reject successor under disabled policy owner', 'Fresh public lifecycle write must fail closed with safe owner diagnostics.', ['update', 'source', '--namespace', namespace, '--content', 'blocked-successor', '--temporal-transition', JSON.stringify({ actor: { kind: 'service', id: 'p324-compat' }, validTime: { kind: 'unknown', reason: 'audit', provenance: 'p324-compat' }, projectionName: 'temporal-read-model', decisions: [decision(row)] }), '--json'], 1, [['returns MODULE_UNAVAILABLE owner diagnostic', (output) => output?.error === 'MODULE_UNAVAILABLE' && output?.details?.moduleId === owner && output?.details?.definitionLogicalId === 'compat-policy' && output?.details?.expectedModuleVersion === '1.0.0' && output?.details?.reason === 'module-not-active']]);
  const after = run('N2', 'Read after rejected owner transition', 'No-write recovery retains exact effective revision and source sequence.', ['temporal', 'relationships', '--namespace', namespace, '--limit', '10', '--json'], 0, [['preserves revision and source sequence', (output) => output?.result?.sourceSequence === before.parsed?.result?.sourceSequence && output?.result?.relationships?.some((entry) => entry.segmentId === row?.segmentId && entry.effectiveRevisionId === row?.effectiveRevisionId)]]);
  const historical = run('B2', 'Read captured history during owner loss', 'Historical query retains captured policy digest and reports owner availability separately.', ['temporal', 'relationships', '--namespace', namespace, '--limit', '10', '--json'], 0, [['retains digest and returns unavailable owner diagnostic', (output) => output?.result?.relationships?.some((entry) => entry.segmentId === row?.segmentId && entry.policyDigest === row?.policyDigest && entry.effectivePolicyDigest === row?.effectivePolicyDigest && entry.ownerAvailability?.state === 'unavailable' && entry.ownerAvailability?.moduleId === owner)]]);
  await pool.query('DELETE FROM installed_modules WHERE namespace = $1 AND module_id = $2', [namespace, owner]);
  run('B3', 'Recover exact policy owner availability', 'With the persisted incompatible projection removed, existing standalone policy behavior succeeds without rewriting captured provenance.', ['update', 'source', '--namespace', namespace, '--content', 'recovered-successor', '--temporal-transition', JSON.stringify({ actor: { kind: 'service', id: 'p324-compat' }, validTime: { kind: 'unknown', reason: 'audit', provenance: 'p324-compat' }, projectionName: 'temporal-read-model', decisions: [decision(row)] }), '--json'], 0, [['returns successor record', (output) => output?.recordId && output?.version === 2]]);
  void created; void rejected; void after; void historical;
} catch (error) { console.error('AUDIT HARNESS ERROR', error); steps.push({ id: 'HARNESS', passed: false }); }
finally {
  await pool?.end();
  run('T1', 'Delete isolated compatibility namespace', 'Remove audit-created durable history.', ['namespace', 'delete', namespace, '--force', '--json'], 0, [['confirms deletion', (output) => output?.deleted === true]]);
  run('T2', 'Prove compatibility namespace absence', 'Final fixture leak check.', ['namespace', 'list', '--json'], 0, [['generated namespace is absent', (output) => Array.isArray(output?.namespaces) && !output.namespaces.some((entry) => entry.name === namespace)]]);
}
console.log(`\n${'='.repeat(110)}\nAudit Summary\n${'='.repeat(110)}`);
let proven = true; for (const step of steps) console.log(`${step.passed ? 'PASS' : 'FAIL'} ${step.id}`);
for (const [id, required] of Object.entries(invariants)) { const pass = required.every((stepId) => steps.some((step) => step.id === stepId && step.passed)); console.log(`${pass ? 'PROVEN' : 'NOT PROVEN'} ${id} [${required.join(', ')}]`); proven &&= pass; }
managedServer.stop();
if (STRICT && (!proven || steps.some((step) => !step.passed))) process.exit(1);