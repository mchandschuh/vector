#!/usr/bin/env node
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);

/**
 * Operator-facing namespace feature audit.
 * Requires a reachable local vdb PostgreSQL instance, as does the schema audit.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');
const STRICT = process.argv.includes('--strict');
const RUN_ID = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const NAMESPACE = `namespace_audit_${RUN_ID}`;
const NAMESPACE_B = `namespace_audit_b_${RUN_ID}`;
const MISSING_NAMESPACE = `missing_namespace_${RUN_ID}`;
const RECORD_ID = `log_namespace_audit_${RUN_ID}`;
const RECORD_TYPE = `namespace_audit_record_${RUN_ID}`;
const SCHEMA_TYPE = `namespace_audit_schema_${RUN_ID}`;
const SCHEMA_ID = `schema_namespace_audit_${RUN_ID}`;
const audits = [];
let cleanupRegistered = false;
const managedServer = await startManagedVectorServer({ database: auditDatabase });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });

const invariants = {
  HELP_DOCUMENTS_COMMANDS: false,
  NAMESPACE_CREATION_DISCOVERY_AND_SELECTION: false,
  UNKNOWN_NAMESPACE_USE_IS_NON_MUTATING: false,
  RECORDS_ARE_ISOLATED: false,
  SCHEMAS_ARE_ISOLATED: false,
  NAMESPACE_PRECEDENCE_IS_ENFORCED: false,
  NONFORCED_DELETE_IS_REJECTED_AND_FORCE_DELETE_MAKES_NAMESPACE_INACCESSIBLE: false,
};

function run(id, purpose, args, expectedExit, checks, env = {}) {
  console.log(`\n${'='.repeat(100)}\n${id}: ${purpose}`);
  console.log(`User command: vector ${args.map(quote).join(' ')}`);
  console.log(`Process: ${TSX} ${CLI} ${args.map(quote).join(' ')}`);
  const result = spawnSync(TSX, [CLI, ...args, ...databaseArgs], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, ...env, FORCE_COLOR: '0' },
  });
  const stdout = result.stdout || '';
  const stderr = result.stderr || '';
  const exitCode = result.status ?? 1;
  const json = parseJson(stdout) ?? parseJson(stderr);
  console.log(`stdout:\n${stdout || '(empty)'}\nstderr:\n${stderr || '(empty)'}\nexit: ${exitCode}`);

  const evidence = [`exit ${exitCode} ${exitCode === expectedExit ? 'PASS' : `FAIL (expected ${expectedExit})`}`];
  let passed = exitCode === expectedExit;
  for (const check of checks) {
    const ok = check({ stdout, stderr, json });
    evidence.push(`${ok ? 'PASS' : 'FAIL'} ${check.label}`);
    passed &&= ok;
  }
  evidence.forEach((line) => console.log(`- ${line}`));
  audits.push({ id, passed, evidence });
  return { passed, json };
}

function cleanupNamespaces() {
  if (!cleanupRegistered) return;
  for (const namespace of [NAMESPACE_B, NAMESPACE]) {
    spawnSync(TSX, [CLI, ...databaseArgs, 'namespace', 'delete', namespace, '--force', '--json'], {
      cwd: ROOT,
      encoding: 'utf8',
      env: { ...process.env, FORCE_COLOR: '0' },
    });
  }
}

process.once('exit', cleanupNamespaces);

function quote(value) {
  return /^[A-Za-z0-9_./:-]+$/.test(value) ? value : JSON.stringify(value);
}

function parseJson(text) {
  try { return JSON.parse(text.trim()); } catch { return undefined; }
}

function hasText(text) {
  return ({ stdout, stderr }) => `${stdout}\n${stderr}`.includes(text);
}

function jsonCheck(label, predicate) {
  const check = ({ json }) => json !== undefined && predicate(json);
  check.label = label;
  return check;
}

function textCheck(label, text) {
  const check = hasText(text);
  check.label = label;
  return check;
}

console.log('Namespace feature audit context');
console.log(`Repository: ${ROOT}`);
console.log(`Strict mode: ${STRICT}`);
console.log(`Generated namespace: ${NAMESPACE}`);
console.log(`Second namespace: ${NAMESPACE_B}`);
console.log('Invariants: command help, metadata lifecycle, fail-closed selection, record/schema isolation, and precedence.');

const helpCreate = run('H1', 'namespace create help', ['namespace', 'create', '--help'], 0, [
  textCheck('identifies namespace create', 'vector namespace create'),
  textCheck('documents name positional', '<name>'),
]);
const helpUse = run('H2', 'namespace use help', ['namespace', 'use', '--help'], 0, [
  textCheck('identifies namespace use', 'vector namespace use'),
  textCheck('documents name positional', '<name>'),
]);
const helpList = run('H3', 'namespace list help', ['namespace', 'list', '--help'], 0, [
  textCheck('identifies namespace list', 'vector namespace list'),
]);
invariants.HELP_DOCUMENTS_COMMANDS = helpCreate.passed && helpUse.passed && helpList.passed;

const create = run('B1', 'create a unique namespace', ['namespace', 'create', NAMESPACE, '--description', 'Namespace audit', '--json'], 0, [
  jsonCheck('returns the exact created namespace', (json) => json.name === NAMESPACE && json.description === 'Namespace audit'),
]);
cleanupRegistered = create.passed;
const createB = run('B2', 'create a second namespace for isolation checks', ['namespace', 'create', NAMESPACE_B, '--json'], 0, [
  jsonCheck('returns the second namespace', (json) => json.name === NAMESPACE_B),
]);
const listAfterCreate = run('B3', 'list namespaces after creation', ['namespace', 'list', '--json'], 0, [
  jsonCheck('lists both generated namespaces exactly once', (json) =>
    json.namespaces?.filter((entry) => entry.name === NAMESPACE).length === 1 &&
    json.namespaces?.filter((entry) => entry.name === NAMESPACE_B).length === 1),
]);
const use = run('B4', 'produce session instructions for existing namespace', ['namespace', 'use', NAMESPACE, '--json'], 0, [
  jsonCheck('provides an exact export instruction', (json) => json.namespace === NAMESPACE && json.instructions === `export VDB_NAMESPACE=${NAMESPACE}`),
]);
invariants.NAMESPACE_CREATION_DISCOVERY_AND_SELECTION = create.passed && createB.passed && listAfterCreate.passed && use.passed;

const rejectedUse = run('B5', 'reject use of an unknown namespace', ['namespace', 'use', MISSING_NAMESPACE, '--json'], 1, [
  jsonCheck('returns canonical namespace-not-found error', (json) => json.error === 'NAMESPACE_NOT_FOUND'),
]);
const listAfterReject = run('B6', 'confirm rejected use did not persist the missing namespace', ['namespace', 'list', '--json'], 0, [
  jsonCheck('does not contain the rejected namespace', (json) => !json.namespaces?.some((entry) => entry.name === MISSING_NAMESPACE)),
]);
invariants.UNKNOWN_NAMESPACE_USE_IS_NON_MUTATING = rejectedUse.passed && listAfterReject.passed;

const recordA = run('I1', 'create a record in namespace A through the managed user route', ['add', '--namespace', NAMESPACE, '--type', RECORD_TYPE, '--logical-id', RECORD_ID, '--title', 'Namespace A', '--content', 'Record only in namespace A', '--json'], 0, [
  jsonCheck('record resolves to namespace A', (json) => json.logicalId === RECORD_ID && json.namespace === NAMESPACE),
]);
const recordB = run('I2', 'create the same logical ID in namespace B', ['add', '--namespace', NAMESPACE_B, '--type', RECORD_TYPE, '--logical-id', RECORD_ID, '--title', 'Namespace B', '--content', 'Record only in namespace B', '--json'], 0, [
  jsonCheck('same ID resolves independently to namespace B', (json) => json.logicalId === RECORD_ID && json.namespace === NAMESPACE_B),
]);
const getA = run('I3', 'read the shared logical ID in namespace A', ['get', RECORD_ID, '--namespace', NAMESPACE, '--json'], 0, [
  jsonCheck('returns only namespace A content', (json) => json.namespace === NAMESPACE && json.title === 'Namespace A'),
]);
const getB = run('I4', 'read the shared logical ID in namespace B', ['get', RECORD_ID, '--namespace', NAMESPACE_B, '--json'], 0, [
  jsonCheck('returns only namespace B content', (json) => json.namespace === NAMESPACE_B && json.title === 'Namespace B'),
]);
const listA = run('I5', 'list records in namespace A', ['list', '--namespace', NAMESPACE, '--json'], 0, [
  jsonCheck('does not leak namespace B record data', (json) => json.records?.some((record) => record.logicalId === RECORD_ID && record.title === 'Namespace A') && !json.records?.some((record) => record.logicalId === RECORD_ID && record.title === 'Namespace B')),
]);
invariants.RECORDS_ARE_ISOLATED = recordA.passed && recordB.passed && getA.passed && getB.passed && listA.passed;

const schemaA = { type: 'object', required: ['alpha'], properties: { alpha: { type: 'string' } } };
const schemaB = { type: 'object', required: ['beta'], properties: { beta: { type: 'string' } } };
const registerA = run('S1', 'register namespace A schema', ['schema', 'register', '--namespace', NAMESPACE, '--target', SCHEMA_TYPE, '--logical-id', SCHEMA_ID, '--schema', JSON.stringify(schemaA), '--json'], 0, [
  jsonCheck('schema belongs to namespace A', (json) => json.namespace === NAMESPACE && json.logicalId === SCHEMA_ID),
]);
const registerB = run('S2', 'register same schema logical ID independently in namespace B', ['schema', 'register', '--namespace', NAMESPACE_B, '--target', SCHEMA_TYPE, '--logical-id', SCHEMA_ID, '--schema', JSON.stringify(schemaB), '--json'], 0, [
  jsonCheck('schema belongs to namespace B at version one', (json) => json.namespace === NAMESPACE_B && json.logicalId === SCHEMA_ID && json.version === 1),
]);
const validateA = run('S3', 'validate alpha payload under namespace A schema', ['schema', 'validate', '--namespace', NAMESPACE, '--target', SCHEMA_TYPE, '--data', JSON.stringify({ alpha: 'ok' }), '--json'], 0, [
  jsonCheck('A accepts alpha payload', (json) => json.valid === true && json.namespace === NAMESPACE),
]);
const validateB = run('S4', 'validate alpha payload under namespace B schema', ['schema', 'validate', '--namespace', NAMESPACE_B, '--target', SCHEMA_TYPE, '--data', JSON.stringify({ alpha: 'ok' }), '--json'], 0, [
  jsonCheck('B rejects A-only payload', (json) => json.valid === false && json.namespace === NAMESPACE_B),
]);
invariants.SCHEMAS_ARE_ISOLATED = registerA.passed && registerB.passed && validateA.passed && validateB.passed;

const precedence = run('P1', 'prove --namespace overrides VDB_NAMESPACE', ['get', RECORD_ID, '--namespace', NAMESPACE_B, '--json'], 0, [
  jsonCheck('CLI namespace wins over environment namespace', (json) => json.namespace === NAMESPACE_B && json.title === 'Namespace B'),
], { VDB_NAMESPACE: NAMESPACE });
invariants.NAMESPACE_PRECEDENCE_IS_ENFORCED = precedence.passed;

const protectedDelete = run('D1', 'reject non-forced deletion of a namespace containing records, schemas, and lineage', ['namespace', 'delete', NAMESPACE, '--json'], 1, [
  jsonCheck('fails closed with canonical validation error', (json) => json.error === 'VALIDATION_FAILED' && json.message?.includes('--force')),
]);
const remainsReadable = run('D2', 'prove rejected deletion left all namespace data intact', ['get', RECORD_ID, '--namespace', NAMESPACE, '--json'], 0, [
  jsonCheck('record remains readable after rejection', (json) => json.logicalId === RECORD_ID && json.title === 'Namespace A'),
]);
const forceDelete = run('D3', 'force delete the populated namespace', ['namespace', 'delete', NAMESPACE, '--force', '--json'], 0, [
  jsonCheck('reports permanent namespace deletion', (json) => json.name === NAMESPACE && json.deleted === true),
]);
const orphanRecord = run('D4', 'prove force deletion removes records', ['get', RECORD_ID, '--namespace', NAMESPACE, '--json'], 1, [
  jsonCheck('cannot access records under deleted namespace', (json) => json.error === 'NAMESPACE_NOT_FOUND'),
]);
const orphanSchema = run('D5', 'prove force deletion removes schemas', ['schema', 'show', SCHEMA_ID, '--namespace', NAMESPACE, '--json'], 1, [
  jsonCheck('cannot access schemas under deleted namespace', (json) => json.error === 'NAMESPACE_NOT_FOUND'),
]);
invariants.NONFORCED_DELETE_IS_REJECTED_AND_FORCE_DELETE_MAKES_NAMESPACE_INACCESSIBLE = protectedDelete.passed && remainsReadable.passed && forceDelete.passed && orphanRecord.passed && orphanSchema.passed;

const teardownB = run('T1', 'tear down second generated namespace', ['namespace', 'delete', NAMESPACE_B, '--force', '--json'], 0, [
  jsonCheck('deletes namespace B', (json) => json.name === NAMESPACE_B && json.deleted === true),
]);
const verifyTeardown = run('T3', 'verify generated namespaces are absent', ['namespace', 'list', '--json'], 0, [
  jsonCheck('lists neither generated namespace', (json) => !json.namespaces?.some((entry) => entry.name === NAMESPACE || entry.name === NAMESPACE_B)),
]);
cleanupRegistered = false;

console.log(`\n${'='.repeat(100)}\nAudit summary`);
for (const audit of audits) console.log(`${audit.passed ? 'PASS' : 'FAIL'} ${audit.id}: ${audit.evidence.join(' | ')}`);
for (const [name, proven] of Object.entries(invariants)) console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${name}`);
const success = audits.every((audit) => audit.passed) && Object.values(invariants).every(Boolean);
console.log(success ? 'Namespace audit PASS' : 'Namespace audit FAIL');
managedServer.stop();
if (STRICT && !success) process.exit(1);