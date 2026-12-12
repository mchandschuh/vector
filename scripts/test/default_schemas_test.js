#!/usr/bin/env node
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);

/**
 * Operator-facing audit for default schema installation and timestamp policy.
 * Requires a reachable PostgreSQL vdb instance, just like the schema audit.
 */
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');
const STRICT = process.argv.includes('--strict');
const RUN_ID = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const NAMESPACE = `defaults_audit_ns_${RUN_ID}`;
const SCHEMA_RECORD_ID = `log_defaults_schema_${RUN_ID}`;
const NOTE_ID = `log_defaults_note_${RUN_ID}`;
const BAD_NOTE_ID = `log_defaults_bad_note_${RUN_ID}`;
const LOG_ID = `log_defaults_event_${RUN_ID}`;
const BAD_LOG_ID = `log_defaults_bad_event_${RUN_ID}`;
const LOCAL_SCHEMA_ID = `schema_local_decision_${RUN_ID}`;
const SECOND_LOCAL_SCHEMA_ID = `schema_second_decision_${RUN_ID}`;
const LOCAL_NOTE_SCHEMA_ID = `schema_local_note_${RUN_ID}`;
const LOCAL_LOG_SCHEMA_ID = `schema_local_log_entry_${RUN_ID}`;
const SCHEMA_RACE_ROUNDS = 3;
const EXPECTED_SCHEMAS = ['schema_schema', 'schema_module_installation', 'schema_relationship_type_definition', 'schema_relationship_assertion'];
const EXPECTED_INIT_RECONCILIATION_SCHEMAS = ['schema_schema', 'schema_module_installation', 'schema_relationship_type_definition', 'schema_relationship_assertion'];
const audits = [];
let cleanupRegistered = false;

const invariants = {
  HELP_DOCUMENTS_SURFACES: false,
  INIT_IS_IDEMPOTENT: false,
  DEFAULT_SCHEMA_CATALOG_IS_COMPLETE: false,
  SYSTEM_TIMESTAMP_IS_ENFORCED: false,
  NOTE_TIME_IS_REQUIRED: false,
  LOG_ENTRY_PAYLOAD_IS_VALIDATED: false,
  DEFAULT_SCHEMA_FALLBACK_IS_AVAILABLE: false,
  LOCAL_SCHEMA_PRECEDENCE_AND_TARGET_BINDING_ARE_DETERMINISTIC: false,
  CURRENT_SCHEMA_RECORDS_ARE_META_SCHEMA_VALID: false,
};

function quote(value) { return /^[A-Za-z0-9_./:-]+$/.test(value) ? value : JSON.stringify(value); }
function parseJson(text) {
  for (let start = text.indexOf('{'); start >= 0; start = text.indexOf('{', start + 1)) {
    try { return JSON.parse(text.slice(start).trim()); } catch { /* try the next object */ }
  }
  return undefined;
}
function jsonCheck(label, predicate) { const check = ({ json }) => json !== undefined && predicate(json); check.label = label; return check; }
function textCheck(label, text) { const check = ({ stdout, stderr }) => `${stdout}\n${stderr}`.includes(text); check.label = label; return check; }

// `init` is a storage bootstrap command and stays on the explicit local path; every other
// command is routed through the managed Vector HTTP server.
function localPrefix(args) { return args[0] === 'init' ? ['--local'] : []; }

function run(id, purpose, args, expectedExit, checks, env = {}) {
  console.log(`\n${'='.repeat(110)}\n${id}: ${purpose}`);
  console.log(`User command: vector ${args.map(quote).join(' ')}`);
  console.log(`Process: ${TSX} ${CLI} ${args.map(quote).join(' ')}`);
  const result = spawnSync(TSX, [CLI, ...localPrefix(args), ...args, ...databaseArgs], {
    cwd: ROOT, encoding: 'utf8', env: { ...process.env, ...env, FORCE_COLOR: '0' },
  });
  const stdout = result.stdout || '';
  const stderr = result.stderr || '';
  const exitCode = result.status ?? 1;
  const json = parseJson(stdout) ?? parseJson(stderr);
  console.log(`--- STDOUT ---\n${stdout || '(empty)'}--- STDERR ---\n${stderr || '(empty)'}--- EXIT ---\n${exitCode}`);
  let passed = exitCode === expectedExit;
  const evidence = [`${passed ? 'PASS' : 'FAIL'} exit ${exitCode} (expected ${expectedExit})`];
  for (const check of checks) {
    const ok = check({ stdout, stderr, json });
    evidence.push(`${ok ? 'PASS' : 'FAIL'} ${check.label}`);
    passed &&= ok;
  }
  evidence.forEach((line) => console.log(`- ${line}`));
  audits.push({ id, passed, evidence });
  return { passed, json };
}

function start(args) {
  return new Promise((resolve) => {
    const child = spawn(TSX, [CLI, ...localPrefix(args), ...args, ...databaseArgs], { cwd: ROOT, env: { ...process.env, FORCE_COLOR: '0' } });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('close', (status) => resolve({ exitCode: status ?? 1, json: parseJson(stdout) ?? parseJson(stderr), stdout, stderr }));
  });
}

function cleanupNamespace() {
  if (!cleanupRegistered) return;
  spawnSync(TSX, [CLI, ...databaseArgs, 'namespace', 'delete', NAMESPACE, '--force', '--json'], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, FORCE_COLOR: '0' },
  });
}

process.once('exit', cleanupNamespace);
const managedServer = await startManagedVectorServer({ database: auditDatabase });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });

console.log('Default schema feature audit context');
console.log(`Repository: ${ROOT}`);
console.log(`Strict mode: ${STRICT}`);
console.log(`Run ID: ${RUN_ID}`);
console.log(`Namespace: ${NAMESPACE}`);
console.log('Invariants: protected core bootstrap catalog, idempotent init, system timestamp, default fallback, local schema validation, and rejection integrity.');

const helpInit = run('H1', 'init help', ['init', '--help'], 0, [textCheck('identifies init', 'vector init')]);
const helpAdd = run('H2', 'add help', ['add', '--help'], 0, [textCheck('identifies add', 'vector add'), textCheck('documents --metadata', '--metadata')]);
const helpGet = run('H3', 'get help', ['get', '--help'], 0, [textCheck('identifies get', 'vector get')]);
const helpUpdate = run('H4', 'update help', ['update', '--help'], 0, [textCheck('identifies update', 'vector update')]);
const helpList = run('H5', 'schema list help', ['schema', 'list', '--help'], 0, [textCheck('identifies schema list', 'vector schema list')]);
const helpShow = run('H6', 'schema show help', ['schema', 'show', '--help'], 0, [textCheck('identifies schema show', 'vector schema show')]);
const helpValidate = run('H7', 'schema validate help', ['schema', 'validate', '--help'], 0, [textCheck('identifies schema validate', 'vector schema validate')]);
invariants.HELP_DOCUMENTS_SURFACES = [helpInit, helpAdd, helpGet, helpUpdate, helpList, helpShow, helpValidate].every((step) => step.passed);

const initOne = run('B1', 'initialize and reconcile default schemas', ['init', '--json'], 0, [
  jsonCheck('reports healthy storage', (json) => json.health?.ok === true),
  jsonCheck('returns schema reconciliation summary', (json) => Array.isArray(json.schemas?.installed) && Array.isArray(json.schemas?.upgraded) && Array.isArray(json.schemas?.unchanged)),
]);
const initTwo = run('B2', 'initialize again without producing new schema versions', ['init', '--json'], 0, [
  jsonCheck('second init is healthy and reports every reconciled system schema unchanged', (json) => json.health?.ok === true && json.schemas?.installed?.length === 0 && json.schemas?.upgraded?.length === 0 && EXPECTED_INIT_RECONCILIATION_SCHEMAS.every((id) => json.schemas?.unchanged?.includes(id))),
]);
invariants.INIT_IS_IDEMPOTENT = initOne.passed && initTwo.passed;

const catalog = run('B3', 'list the complete default schema catalog', ['schema', 'list', '--namespace', 'default', '--json'], 0, [
  jsonCheck('contains exactly the protected core bootstrap schema IDs', (json) => json.schemas?.length === EXPECTED_SCHEMAS.length && EXPECTED_SCHEMAS.every((id) => json.schemas?.filter((schema) => schema.logicalId === id).length === 1)),
]);
const coreMetaSchema = run('B4', 'inspect protected core schema record contract', ['schema', 'show', 'schema_schema', '--namespace', 'default', '--json'], 0, [
  jsonCheck('requires system-owned metadata.timestamp', (json) => {
    const metadata = json.schema?.payload?.jsonSchema?.properties?.metadata;
    return metadata?.required?.includes('timestamp');
  }),
]);
invariants.DEFAULT_SCHEMA_CATALOG_IS_COMPLETE = catalog.passed && coreMetaSchema.passed;

const currentSchemaRecords = Array.isArray(catalog.json?.schemas) ? catalog.json.schemas : [];
const metaSchemaChecks = currentSchemaRecords.map((schema, index) => run(`B4a.${index + 1}`, `validate current schema record ${schema.logicalId} through schema_schema`, ['schema', 'validate', '--namespace', 'default', '--schema-logical-id', 'schema_schema', '--data', JSON.stringify({ title: schema.title, ...(schema.summary === undefined ? {} : { summary: schema.summary }), content: schema.content, payload: schema.payload, metadata: schema.metadata }), '--json'], 0, [jsonCheck(`current ${schema.logicalId} envelope validates`, (json) => json.valid === true)]));
const malformedMeta = { type: 'object', required: ['title', 'content', 'payload', 'metadata', 'notPersisted'], properties: { title: { type: 'string' }, content: { type: 'string' }, payload: { type: 'object' }, metadata: { type: 'object' } } };
const rejectedMetaUpgrade = run('B4b', 'reject a schema_schema candidate that cannot validate its own persisted envelope', ['schema', 'register', '--namespace', 'default', '--target', 'schema', '--logical-id', 'schema_schema', '--schema', JSON.stringify(malformedMeta), '--json'], 1, [jsonCheck('returns schema validation failure before activation', (json) => json.error === 'SCHEMA_VALIDATION_FAILED')]);
const metaStillCurrent = run('B4c', 'confirm rejected schema_schema candidate did not replace the current meta-schema', ['schema', 'show', 'schema_schema', '--namespace', 'default', '--json'], 0, [jsonCheck('current meta-schema does not require impossible field', (json) => !json.schema?.payload?.jsonSchema?.required?.includes('notPersisted'))]);
invariants.CURRENT_SCHEMA_RECORDS_ARE_META_SCHEMA_VALID = currentSchemaRecords.length > 0 && metaSchemaChecks.every((step) => step.passed) && rejectedMetaUpgrade.passed && metaStillCurrent.passed;
const createNs = run('B5', 'create an isolated namespace for fallback checks', ['namespace', 'create', NAMESPACE, '--json'], 0, [jsonCheck('returns exact namespace', (json) => json.name === NAMESPACE)]);
cleanupRegistered = createNs.passed;
const schemaRecord = run('B6', 'register a schema record with caller timestamp input', ['schema', 'register', '--namespace', NAMESPACE, '--target', `fallback_target_${RUN_ID}`, '--logical-id', SCHEMA_RECORD_ID, '--title', 'Fallback schema record', '--content', 'Uses the protected core schema contract.', '--schema', JSON.stringify({ type: 'object' }), '--metadata', JSON.stringify({ timestamp: 'caller-controlled', source: 'audit' }), '--json'], 0, [
  jsonCheck('registers the schema record through the supported schema path', (json) => json.logicalId === SCHEMA_RECORD_ID && json.targetLogicalType === `fallback_target_${RUN_ID}`),
]);
const readSchemaRecord = run('B7', 'confirm schema registration overwrote caller timestamp input', ['schema', 'show', SCHEMA_RECORD_ID, '--namespace', NAMESPACE, '--json'], 0, [
  jsonCheck('returns the registered schema record', (json) => json.schema?.logicalId === SCHEMA_RECORD_ID),
  jsonCheck('timestamp is ISO and not caller controlled', (json) => json.schema?.metadata?.timestamp !== 'caller-controlled' && !Number.isNaN(Date.parse(json.schema?.metadata?.timestamp)) && json.schema?.metadata?.source === 'audit'),
]);
const fallbackValidation = run('B8', 'validate a schema envelope through the protected default fallback', ['schema', 'validate', '--namespace', NAMESPACE, '--target', 'schema', '--data', JSON.stringify({ title: 'Fallback schema envelope', content: 'A schema record validated outside the default namespace.', payload: { targetLogicalType: `validated_fallback_target_${RUN_ID}`, schemaFormat: 'json-schema', schemaDialect: 'https://json-schema.org/draft/2020-12/schema', jsonSchema: { type: 'object' } }, metadata: { timestamp: '2026-01-01T00:00:00Z' } }), '--json'], 0, [
  jsonCheck('resolves protected schema_schema from default namespace', (json) => json.valid === true && json.schemaLogicalId === 'schema_schema' && json.namespace === 'default'),
]);
invariants.SYSTEM_TIMESTAMP_IS_ENFORCED = schemaRecord.passed && readSchemaRecord.passed;
invariants.DEFAULT_SCHEMA_FALLBACK_IS_AVAILABLE = createNs.passed && fallbackValidation.passed;

const localDecisionSchema = { type: 'object', required: ['title', 'content', 'metadata'], properties: { title: { type: 'string', minLength: 1 }, content: { type: 'string', minLength: 1 }, metadata: { type: 'object', required: ['timestamp', 'localOnly'], properties: { timestamp: { type: 'string' }, localOnly: { const: 'yes' } } } } };
const registerLocal = run('B9a', 'register a namespace-local decision schema that conflicts with default decision binding', ['schema', 'register', '--namespace', NAMESPACE, '--target', 'decision', '--logical-id', LOCAL_SCHEMA_ID, '--schema', JSON.stringify(localDecisionSchema), '--json'], 0, [jsonCheck('registers the local schema at version one', (json) => json.logicalId === LOCAL_SCHEMA_ID && json.version === 1)]);
const persistedLocalSchema = run('B9aa', 'read the persisted user-registered schema envelope', ['schema', 'show', LOCAL_SCHEMA_ID, '--namespace', NAMESPACE, '--json'], 0, [jsonCheck('returns exact registered schema record', (json) => json.schema?.logicalId === LOCAL_SCHEMA_ID)]);
const localSchema = persistedLocalSchema.json?.schema;
const localSchemaMetaProof = run('B9ab', 'validate the persisted user-registered schema envelope through default schema_schema fallback', ['schema', 'validate', '--namespace', NAMESPACE, '--target', 'schema', '--data', JSON.stringify({ title: localSchema?.title, ...(localSchema?.summary === undefined ? {} : { summary: localSchema.summary }), content: localSchema?.content, payload: localSchema?.payload, metadata: localSchema?.metadata }), '--json'], 0, [jsonCheck('user schema envelope validates through schema_schema', (json) => json.valid === true && json.schemaLogicalId === 'schema_schema')]);
invariants.CURRENT_SCHEMA_RECORDS_ARE_META_SCHEMA_VALID &&= persistedLocalSchema.passed && localSchemaMetaProof.passed;
const localWins = run('B9b', 'prove local decision schema deterministically overrides default fallback', ['add', '--namespace', NAMESPACE, '--type', 'decision', '--logical-id', `local_schema_reject_${RUN_ID}`, '--title', 'Local schema check', '--content', 'This would satisfy the default schema.', '--json'], 1, [jsonCheck('fails local-only requirement rather than using default schema', (json) => json.error === 'SCHEMA_VALIDATION_FAILED')]);
const localProvenance = run('B9c', 'write a local-schema-valid decision and inspect its provenance', ['add', '--namespace', NAMESPACE, '--type', 'decision', '--logical-id', `local_schema_accept_${RUN_ID}`, '--title', 'Local schema accepted', '--content', 'This satisfies the namespace-local schema.', '--metadata', JSON.stringify({ localOnly: 'yes' }), '--json'], 0, [jsonCheck('records local schema logical ID and namespace', (json) => json.validatedBySchemaLogicalId === LOCAL_SCHEMA_ID && json.validatedBySchemaNamespace === NAMESPACE && json.schemaResolution === 'local')]);
const schemaBindingMessage = (target) => `A current schema already governs '${target}' in namespace '${NAMESPACE}'.`;
const secondBinding = run('B9d', 'reject a second active schema logical ID for the same local decision target', ['schema', 'register', '--namespace', NAMESPACE, '--target', 'decision', '--logical-id', SECOND_LOCAL_SCHEMA_ID, '--schema', JSON.stringify(localDecisionSchema), '--json'], 1, [jsonCheck('returns stable duplicate-binding envelope', (json) => json.error === 'ALREADY_EXISTS' && json.message === schemaBindingMessage('decision') && json.details?.conflict === 'CURRENT_SCHEMA_TARGET_BINDING')]);
console.log(`\n${'='.repeat(110)}\nB9e: repeat ${SCHEMA_RACE_ROUNDS} two-writer first-binding races`);
const raceSchema = JSON.stringify({ type: 'object' });
let racePassed = true;
for (let round = 1; round <= SCHEMA_RACE_ROUNDS; round++) {
  const raceTarget = `race_target_${RUN_ID}_${round}`;
  const raceSchemaA = `schema_race_a_${RUN_ID}_${round}`;
  const raceSchemaB = `schema_race_b_${RUN_ID}_${round}`;
  const [raceA, raceB] = await Promise.all([
    start(['schema', 'register', '--namespace', NAMESPACE, '--target', raceTarget, '--logical-id', raceSchemaA, '--schema', raceSchema, '--json']),
    start(['schema', 'register', '--namespace', NAMESPACE, '--target', raceTarget, '--logical-id', raceSchemaB, '--schema', raceSchema, '--json']),
  ]);
  const outcomes = [raceA, raceB];
  const roundPassed = outcomes.filter((result) => result.exitCode === 0).length === 1
    && outcomes.filter((result) => result.exitCode === 1 && result.json?.error === 'ALREADY_EXISTS'
      && result.json?.message === schemaBindingMessage(raceTarget)
      && result.json?.details?.conflict === 'CURRENT_SCHEMA_TARGET_BINDING').length === 1
    && outcomes.every((result) => !/UNKNOWN|deadlock detected|uq_current_managed_schema_target_per_namespace/.test(`${result.stdout}${result.stderr}`));
  audits.push({ id: `B9e.${round}`, passed: roundPassed, evidence: [`${roundPassed ? 'PASS' : 'FAIL'} one first binding commits and one returns stable ALREADY_EXISTS`] });
  console.log(`- ${roundPassed ? 'PASS' : 'FAIL'} race ${round}: one commit, one stable ALREADY_EXISTS, and no raw PostgreSQL output`);
  const raceResolution = run(`B9f.${round}`, 'prove the concurrent winner leaves exactly one deterministic target binding', ['schema', 'validate', '--namespace', NAMESPACE, '--target', raceTarget, '--data', '{}', '--json'], 0, [jsonCheck('resolves exactly one competing local schema ID', (json) => [raceSchemaA, raceSchemaB].includes(json.schemaLogicalId) && json.namespace === NAMESPACE)]);
  racePassed &&= roundPassed && raceResolution.passed;
}
invariants.LOCAL_SCHEMA_PRECEDENCE_AND_TARGET_BINDING_ARE_DETERMINISTIC = registerLocal.passed && localWins.passed && localProvenance.passed && secondBinding.passed && racePassed;

const noteSchema = { type: 'object', required: ['title', 'content', 'metadata'], properties: { title: { type: 'string', minLength: 1 }, content: { type: 'string', minLength: 1 }, metadata: { type: 'object', required: ['timestamp', 'note_time'], properties: { timestamp: { type: 'string', format: 'date-time' }, note_time: { type: 'string', format: 'date-time' } } } } };
const registerNoteSchema = run('B9g', 'register a namespace-local note schema with required note_time', ['schema', 'register', '--namespace', NAMESPACE, '--target', 'note', '--logical-id', LOCAL_NOTE_SCHEMA_ID, '--schema', JSON.stringify(noteSchema), '--json'], 0, [jsonCheck('registers local note schema', (json) => json.logicalId === LOCAL_NOTE_SCHEMA_ID && json.targetLogicalType === 'note')]);
const validNote = run('B10', 'create valid note with note_time', ['add', '--namespace', NAMESPACE, '--type', 'note', '--logical-id', NOTE_ID, '--title', 'Timestamped note', '--content', 'This note has a required note-specific time.', '--metadata', JSON.stringify({ note_time: '2024-01-01T00:00:00Z' }), '--json'], 0, [jsonCheck('note is accepted through local schema', (json) => json.logicalId === NOTE_ID && json.validatedBySchemaLogicalId === LOCAL_NOTE_SCHEMA_ID && json.schemaResolution === 'local')]);
const invalidNote = run('B11', 'reject note without note_time', ['add', '--namespace', NAMESPACE, '--type', 'note', '--logical-id', BAD_NOTE_ID, '--title', 'Invalid note', '--content', 'This write intentionally omits note time.', '--json'], 1, [jsonCheck('returns schema validation error', (json) => json.error === 'SCHEMA_VALIDATION_FAILED')]);
const missingNote = run('B12', 'prove rejected note was not persisted', ['get', BAD_NOTE_ID, '--namespace', NAMESPACE, '--json'], 1, [jsonCheck('rejected logical ID remains absent', (json) => json.error === 'NOT_FOUND')]);
invariants.NOTE_TIME_IS_REQUIRED = registerNoteSchema.passed && validNote.passed && invalidNote.passed && missingNote.passed;

const logSchema = { type: 'object', required: ['title', 'payload', 'metadata'], properties: { title: { type: 'string', minLength: 1 }, payload: { type: 'object', required: ['event_time', 'event_type'], properties: { event_time: { type: 'string', format: 'date-time' }, event_type: { type: 'string', minLength: 1 } } }, metadata: { type: 'object', required: ['timestamp'], properties: { timestamp: { type: 'string', format: 'date-time' } } } } };
const registerLogSchema = run('B9h', 'register a namespace-local log entry schema with validated event payload', ['schema', 'register', '--namespace', NAMESPACE, '--target', 'log_entry', '--logical-id', LOCAL_LOG_SCHEMA_ID, '--schema', JSON.stringify(logSchema), '--json'], 0, [jsonCheck('registers local log entry schema', (json) => json.logicalId === LOCAL_LOG_SCHEMA_ID && json.targetLogicalType === 'log_entry')]);
const validLog = run('B13', 'create valid log entry payload', ['add', '--namespace', NAMESPACE, '--type', 'log_entry', '--logical-id', LOG_ID, '--title', 'Audit meeting', '--payload', JSON.stringify({ event_time: '2024-01-01T00:00:00Z', event_type: 'meeting' }), '--json'], 0, [jsonCheck('log entry is accepted through local schema', (json) => json.logicalId === LOG_ID && json.validatedBySchemaLogicalId === LOCAL_LOG_SCHEMA_ID && json.schemaResolution === 'local')]);
const invalidLog = run('B14', 'reject log entry with invalid event time', ['add', '--namespace', NAMESPACE, '--type', 'log_entry', '--logical-id', BAD_LOG_ID, '--title', 'Invalid event', '--payload', JSON.stringify({ event_time: 'not-a-time', event_type: 'meeting' }), '--json'], 1, [jsonCheck('returns schema validation error', (json) => json.error === 'SCHEMA_VALIDATION_FAILED')]);
const missingLog = run('B15', 'prove rejected log entry was not persisted', ['get', BAD_LOG_ID, '--namespace', NAMESPACE, '--json'], 1, [jsonCheck('rejected logical ID remains absent', (json) => json.error === 'NOT_FOUND')]);
invariants.LOG_ENTRY_PAYLOAD_IS_VALIDATED = registerLogSchema.passed && validLog.passed && invalidLog.passed && missingLog.passed;

const teardown = run('T1', 'tear down generated fallback namespace', ['namespace', 'delete', NAMESPACE, '--force', '--json'], 0, [jsonCheck('deletes the generated namespace', (json) => json.name === NAMESPACE && json.deleted === true)]);
const verifyTeardown = run('T2', 'verify generated fallback namespace is absent', ['namespace', 'list', '--json'], 0, [jsonCheck('does not list the generated namespace', (json) => !json.namespaces?.some((namespace) => namespace.name === NAMESPACE))]);
cleanupRegistered = false;

console.log(`\n${'='.repeat(110)}\nAudit summary`);
for (const audit of audits) console.log(`${audit.passed ? 'PASS' : 'FAIL'} ${audit.id}: ${audit.evidence.join(' | ')}`);
for (const [name, proven] of Object.entries(invariants)) console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${name}`);
const success = audits.every((audit) => audit.passed) && Object.values(invariants).every(Boolean);
console.log(success ? 'Default schema audit PASS' : 'Default schema audit FAIL');
managedServer.stop();
if (STRICT && !success) process.exit(1);