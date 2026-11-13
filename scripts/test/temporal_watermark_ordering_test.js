#!/usr/bin/env node
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);
/** Fresh-process P3 source-sequence ordering audit using deliberately non-lexical event IDs. */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const tsx = join(root, 'node_modules', '.bin', 'tsx');
const cli = join(root, 'src', 'cli', 'main.ts');
const strict = process.argv.includes('--strict');
const namespace = `p324watermark${Date.now().toString(36)}`;
const steps = [];
const managedServer = await startManagedVectorServer({ database: auditDatabase });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });
const invariants = {
  TEMPORAL_WATERMARK_ORDERING_IS_NUMERIC: ['H1', 'B1', 'B2', 'B3'],
  TEMPORAL_AHEAD_WATERMARK_REJECTION_IS_NON_PERSISTENT: ['N1', 'N2'],
  TEMPORAL_WATERMARK_FIXTURES_ARE_TORN_DOWN: ['T1', 'T2'],
};
function parse(text) { try { return JSON.parse(text.trim()); } catch { return undefined; } }
function run(id, title, purpose, args, expectedExit, checks) {
  const process = spawnSync(tsx, [cli, ...args, ...databaseArgs], { cwd: root, encoding: 'utf8' }); const parsed = parse(process.stdout) ?? parse(process.stderr); const exit = typeof process.status === 'number' ? process.status : 1;
  let passed = exit === expectedExit;
  console.log(`\n${'-'.repeat(100)}\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nUser-facing command: vector ${args.map(JSON.stringify).join(' ')}\nProcess invocation: ${tsx} ${cli} ${args.map(JSON.stringify).join(' ')}\n--- STDOUT ---\n${process.stdout.trim() || '(empty)'}\n--- STDERR ---\n${process.stderr.trim() || '(empty)'}\n--- EXIT ---\n${exit}`);
  for (const [label, check] of checks) { const ok = check(parsed, process); passed &&= ok; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); }
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id}`); steps.push({ id, passed }); return { parsed, passed };
}
function databaseUrl() { const host = auditDatabase.host; const port = auditDatabase.port; const database = auditDatabase.database; const user = auditDatabase.user; const password = auditDatabase.password; return `postgresql://${user}:${password}@${host}:${port}/${database}`; }

console.log(`Temporal Watermark Ordering Audit\nRepository: ${root}\nMode: ${strict ? 'strict' : 'default'}\nNamespace: ${namespace}`);
console.log('Scope: fresh public CLI proves projection lag, rebuild, verification, and ahead-watermark recovery use numeric source sequences. The PostgreSQL fixture seam creates adversarial non-lexical event IDs because public lifecycle event IDs are generated and cannot be selected by an operator.');
console.log('Non-goals: event-ID API semantics, projection membership rules, query pagination, module portability, and SDLC overlays remain separately owned.');
for (const [id, required] of Object.entries(invariants)) console.log(`INVARIANT ${id} requires ${required.join(', ')}`);

let pool;
try {
  run('H1', 'Discover projection watermark surfaces', 'Public rebuild and verification options use decimal source sequences.', ['temporal', 'projection', 'verify', '--help'], 0, [['shows expected watermark', (_output, process) => process.stdout.includes('--expected-watermark')]]);
  run('S1', 'Create isolated namespace', 'Fixture isolation.', ['namespace', 'create', namespace, '--json'], 0, [['creates namespace', (output) => output?.name === namespace]]);
  for (const logicalId of ['source', 'target']) run(`S-${logicalId}`, 'Create fixture endpoint', 'Create a public governed relationship endpoint.', ['add', '--namespace', namespace, '--logical-id', logicalId, '--type', 'note', '--title', logicalId, '--content', logicalId, '--json'], 0, [['returns logical ID', (output) => output?.logicalId === logicalId]]);
  run('S-definition', 'Install fixture policy', 'Create a public direct temporal segment definition.', ['relationship', 'definition', 'install', '--namespace', namespace, '--definition', JSON.stringify({ logicalId: 'watermark-policy', predicate: 'watermarkRelated', category: 'logical', carryPolicy: 'always', ownerModuleId: 'watermark-audit', ownerModuleVersion: '1.0.0' }), '--json'], 0, [['installs policy', (output) => output?.outcome === 'installed']]);
  run('S-relationship', 'Create temporal segment', 'Create a canonical segment/event through public lifecycle setup.', ['relate', 'source', 'target', '--namespace', namespace, '--type', 'watermarkRelated', '--category', 'logical', '--json'], 0, [['returns carry receipt', (output) => output?.receipt?.effectiveCarryPolicy?.effectivePolicy === 'always']]);
  const segment = run('S-read', 'Read exact temporal fixture', 'Obtain exact segment/revision IDs for controlled event-ID ordering setup.', ['temporal', 'relationships', '--namespace', namespace, '--limit', '10', '--json'], 0, [['returns fixture segment', (output) => output?.result?.relationships?.some((row) => row.predicate === 'watermarkRelated')]]).parsed?.result?.relationships?.find((row) => row.predicate === 'watermarkRelated');
  pool = new pg.Pool({ connectionString: databaseUrl() });
  await pool.query(`INSERT INTO relationship_lifecycle_events (event_id,namespace,source_sequence,segment_id,revision_id,event_kind,actor,receipt,created_at) VALUES ('event_z_sequence_9',$1,9,$2,$3,'transition','{"kind":"service","id":"audit"}','{}',NOW()),('event_a_sequence_10',$1,10,$2,$3,'correct','{"kind":"service","id":"audit"}','{}',NOW())`, [namespace, segment?.segmentId, segment?.effectiveRevisionId]);
  await pool.query(`INSERT INTO projection_watermarks (namespace,projection_name,source_sequence,status,updated_at) VALUES ($1,'temporal-read-model',9,'current',NOW())`, [namespace]);
  const lag = run('B1', 'Read lag against sequence 10', 'The public query must report lag from 9 to 10 despite reverse lexical event IDs.', ['temporal', 'relationships', '--namespace', namespace, '--consistency', 'projection', '--expected-watermark', '10', '--limit', '10', '--json'], 0, [['reports numeric canonical/lagging source sequences', (output) => output?.result?.sourceSequence === '10' && output?.result?.temporal?.projectionLag?.reason === 'projection-watermark-lagging' && output?.result?.temporal?.projectionLag?.actual?.sourceSequence === '9']]);
  run('B2', 'Rebuild through sequence 10', 'Public rebuild must accept the numeric canonical source watermark.', ['temporal', 'projection', 'rebuild', '--namespace', namespace, '--through-watermark', '10', '--json'], 0, [['returns source sequence 10', (output) => output?.success === true && output?.result?.sourceWatermark?.sourceSequence === '10']]);
  run('B3', 'Verify sequence 10', 'Public verification reports canonical/projection equality at sequence 10.', ['temporal', 'projection', 'verify', '--namespace', namespace, '--expected-watermark', '10', '--json'], 0, [['reports current sequence 10', (output) => output?.success === true && output?.result?.consistent === true && output?.result?.canonicalWatermark?.sourceSequence === '10' && output?.result?.projectionWatermark?.sourceSequence === '10']]);
  const rejected = run('N1', 'Reject ahead sequence 11', 'A source sequence beyond canonical history must not mutate projection state.', ['temporal', 'projection', 'rebuild', '--namespace', namespace, '--through-watermark', '11', '--json'], 1, [['returns TEMPORAL_SCOPE_INVALID', (output) => output?.success === false && output?.error?.code === 'TEMPORAL_SCOPE_INVALID']]);
  run('N2', 'Verify after ahead rejection', 'Read-after-rejection proves the current projection remains at sequence 10.', ['temporal', 'projection', 'verify', '--namespace', namespace, '--expected-watermark', '10', '--json'], 0, [['preserves current projection', (output) => rejected.passed && output?.result?.consistent === true && output?.result?.projectionWatermark?.sourceSequence === '10']]);
  void lag;
} catch (error) { console.error('AUDIT HARNESS ERROR', error); steps.push({ id: 'HARNESS', passed: false }); }
finally {
  await pool?.end();
  run('T1', 'Delete fixture namespace', 'Remove audit-created durable state.', ['namespace', 'delete', namespace, '--force', '--json'], 0, [['deletes namespace', (output) => output?.deleted === true]]);
  run('T2', 'Prove fixture absence', 'Final namespace leak check.', ['namespace', 'list', '--json'], 0, [['namespace absent', (output) => Array.isArray(output?.namespaces) && !output.namespaces.some((item) => item.name === namespace)]]);
}
console.log('\nAudit Summary'); let proven = true;
for (const step of steps) console.log(`${step.passed ? 'PASS' : 'FAIL'} ${step.id}`);
for (const [id, required] of Object.entries(invariants)) { const pass = required.every((stepId) => steps.some((step) => step.id === stepId && step.passed)); console.log(`${pass ? 'PROVEN' : 'NOT PROVEN'} ${id} [${required.join(', ')}]`); proven &&= pass; }
managedServer.stop();
if (strict && (!proven || steps.some((step) => !step.passed))) process.exit(1);