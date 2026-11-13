#!/usr/bin/env node
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);

/** Operator-facing audit for the relationships and explain command families. */
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');
const STRICT = process.argv.includes('--strict');
const RUN_ID = `${Date.now()}_${process.pid}`;
const NAMESPACE = `relationships_audit_${RUN_ID}`;
const SOURCE = `log_relationship_source_${RUN_ID}`;
const TARGET = `log_relationship_target_${RUN_ID}`;
const RACE_TARGET = `log_relationship_race_target_${RUN_ID}`;
const OTHER_NAMESPACE = `relationships_audit_other_${RUN_ID}`;
const MISSING = `log_relationship_missing_${RUN_ID}`;
const results = [];
const resultById = new Map();
let cleanupRegistered = false;
let sourceRecordId;
let raceTargetRecordId;
const managedServer = await startManagedVectorServer({ database: auditDatabase });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });
const invariants = {
  HELP_DOCUMENTS_SURFACES: false,
  RELATIONSHIPS_ARE_GROUPED_WITH_DIRECTION: false,
  LINEAGE_IS_OPT_IN: false,
  EXPLAIN_SCORE_MATCHES_SEARCH_RESULT: false,
  REJECTED_LOOKUPS_ARE_NON_MUTATING: false,
  DUPLICATE_RELATIONSHIP_CREATION_IS_ATOMIC: false,
  FIXTURES_ARE_TORN_DOWN: false,
};

function parseJson(text) { try { return JSON.parse(text.trim()); } catch { return undefined; } }
function quote(value) { return /^[A-Za-z0-9_./:-]+$/.test(value) ? value : JSON.stringify(value); }
function jsonCheck(label, predicate) { const check = ({ json }) => json !== undefined && predicate(json); check.label = label; return check; }
function textCheck(label, text) { const check = ({ stdout, stderr }) => `${stdout}\n${stderr}`.includes(text); check.label = label; return check; }

function run(id, purpose, args, expectedExit, checks, blockedBy = []) {
  const blockers = blockedBy.filter((stepId) => resultById.get(stepId)?.status !== 'pass');
  if (blockers.length) {
    const result = { id, status: 'blocked', passed: false, evidence: [`BLOCKED by ${blockers.join(', ')}`], blockedBy: blockers };
    console.log(`\n${'='.repeat(100)}\n${id}: ${purpose}\nBLOCKED by ${blockers.join(', ')}`);
    results.push(result); resultById.set(id, result); return { passed: false, status: result.status };
  }
  console.log(`\n${'='.repeat(100)}\n${id}: ${purpose}`);
  console.log(`User command: vector ${args.map(quote).join(' ')}`);
  console.log(`Process: ${TSX} ${CLI} ${args.map(quote).join(' ')}`);
  const execution = spawnSync(TSX, [CLI, ...args, ...databaseArgs], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } });
  const stdout = execution.stdout || '';
  const stderr = execution.stderr || '';
  const exit = execution.status ?? 1;
  const json = parseJson(stdout) ?? parseJson(stderr);
  console.log(`--- STDOUT ---\n${stdout || '(empty)'}--- STDERR ---\n${stderr || '(empty)'}--- EXIT ---\n${exit}`);
  let passed = exit === expectedExit;
  const evidence = [`${passed ? 'PASS' : 'FAIL'} exit ${exit} (expected ${expectedExit})`];
  for (const check of checks) { const ok = check({ stdout, stderr, json }); evidence.push(`${ok ? 'PASS' : 'FAIL'} ${check.label}`); passed &&= ok; }
  evidence.forEach((line) => console.log(`- ${line}`));
  const result = { id, status: passed ? 'pass' : 'fail', passed, evidence };
  results.push(result); resultById.set(id, result);
  return { passed, json, status: result.status };
}

function start(args) {
  return new Promise((resolve) => {
    const child = spawn(TSX, [CLI, ...args, ...databaseArgs], { cwd: ROOT, env: { ...process.env, FORCE_COLOR: '0' } });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('close', (status) => resolve({ exit: status ?? 1, json: parseJson(stdout) ?? parseJson(stderr), stdout, stderr }));
  });
}

function cleanupNamespaces() {
  if (!cleanupRegistered) return;
  for (const namespace of [OTHER_NAMESPACE, NAMESPACE]) {
    spawnSync(TSX, [CLI, ...databaseArgs, 'namespace', 'delete', namespace, '--force', '--json'], {
      cwd: ROOT,
      encoding: 'utf8',
      env: { ...process.env, FORCE_COLOR: '0' },
    });
  }
}

process.once('exit', cleanupNamespaces);

console.log('Relationships and explain feature audit context');
console.log(`Repository: ${ROOT}\nStrict mode: ${STRICT}\nNamespace: ${NAMESPACE}`);
console.log('Invariants: help, scoped directed category grouping, consistent lineage opt-in, search-score parity, rejected lookup integrity, and fixture teardown.');

const helpRelationships = run('H1', 'relationships help', ['relationships', '--help'], 0, [textCheck('identifies relationships command', 'vector relationships <logical-id>'), textCheck('documents lineage option', '--include-lineage')]);
const helpExplain = run('H2', 'explain help', ['explain', '--help'], 0, [textCheck('identifies explain command', 'vector explain <logical-id>'), textCheck('documents query option', '--for-query')]);
const helpRelate = run('H3', 'relate help', ['relate', '--help'], 0, [textCheck('identifies relate command', 'vector relate'), textCheck('documents source positional', 'from-id'), textCheck('documents target positional', 'to-id'), textCheck('documents category option', '--category')]);
invariants.HELP_DOCUMENTS_SURFACES = helpRelationships.passed && helpExplain.passed && helpRelate.passed;

run('B1', 'initialize database', ['init', '--json'], 0, [jsonCheck('reports healthy storage', (json) => json.health?.ok === true)]);
const createdNamespace = run('B2', 'create isolated namespace', ['namespace', 'create', NAMESPACE, '--json'], 0, [jsonCheck('returns exact namespace', (json) => json.name === NAMESPACE)]);
cleanupRegistered = createdNamespace.passed;
const source = run('B3', 'create source record', ['add', '--namespace', NAMESPACE, '--type', 'decision', '--logical-id', SOURCE, '--title', 'Postgres relationship decision', '--content', 'We selected PostgreSQL for relationship storage.', '--json'], 0, [jsonCheck('creates exact source', (json) => json.logicalId === SOURCE && typeof json.recordId === 'string')]);
const target = run('B4', 'create target record', ['add', '--namespace', NAMESPACE, '--type', 'decision', '--logical-id', TARGET, '--title', 'Postgres evidence', '--content', 'PostgreSQL supports durable queries.', '--json'], 0, [jsonCheck('creates exact target', (json) => json.logicalId === TARGET)]);
const raceTarget = run('B4a', 'create target for concurrent duplicate-relationship race', ['add', '--namespace', NAMESPACE, '--type', 'decision', '--logical-id', RACE_TARGET, '--title', 'Relationship race target', '--content', 'Target used to prove duplicate edge atomicity.', '--json'], 0, [jsonCheck('creates race target', (json) => json.logicalId === RACE_TARGET && typeof json.recordId === 'string')]);
sourceRecordId = source.json?.recordId;
raceTargetRecordId = raceTarget.json?.recordId;
const logicalEdge = run('B5', 'create outgoing logical relationship', ['relate', SOURCE, TARGET, '--namespace', NAMESPACE, '--type', 'depends-on', '--category', 'logical', '--json'], 0, [jsonCheck('creates fully scoped logical relationship', (json) => json.created?.category === 'logical' && json.created?.namespace === NAMESPACE && json.created?.fromRef?.namespace === NAMESPACE && json.created?.fromRef?.logicalId === SOURCE && json.created?.toRef?.namespace === NAMESPACE && json.created?.toRef?.logicalId === TARGET)]);
run('B6', 'create incoming evidentiary relationship', ['relate', TARGET, SOURCE, '--namespace', NAMESPACE, '--type', 'supported-by', '--category', 'evidentiary', '--json'], 0, [
  jsonCheck('creates evidentiary relationship', (json) => json.created?.category === 'evidentiary' && json.created?.namespace === NAMESPACE),
  jsonCheck('resolves the protected evidentiary fallback', (json) => json.definition?.logicalId === 'relationship_definition_core_evidentiary_default' && json.definition?.source === 'core-default'),
]);
run('B7', 'reject user-created lineage relationship', ['relate', SOURCE, TARGET, '--namespace', NAMESPACE, '--type', 'derived-from', '--category', 'lineage', '--json'], 1, [jsonCheck('protects system-managed lineage provenance', (json) => json.error === 'VALIDATION_FAILED')]);
const defaultRelationships = run('B8', 'list relationships without lineage', ['relationships', SOURCE, '--namespace', NAMESPACE, '--json'], 0, [
  jsonCheck('returns namespace-scoped outgoing and incoming views', (json) => json.namespace === NAMESPACE && json.logicalId === SOURCE && json.relationships?.logical?.some((r) => r.direction === 'outgoing' && r.counterpartRef?.namespace === NAMESPACE && r.counterpartRef?.logicalId === TARGET) && json.relationships?.evidentiary?.some((r) => r.direction === 'incoming' && r.counterpartRef?.namespace === NAMESPACE && r.counterpartRef?.logicalId === TARGET)),
  jsonCheck('omits lineage by default', (json) => json.relationships?.lineage?.length === 0 && json.total === 2),
]);
const withLineage = run('B9', 'list relationships with lineage', ['relationships', SOURCE, '--namespace', NAMESPACE, '--include-lineage', '--json'], 0, [jsonCheck('does not fabricate rejected lineage edges', (json) => json.relationships?.lineage?.length === 0)]);
const targetView = run('B9a', 'list target relationships', ['relationships', TARGET, '--namespace', NAMESPACE, '--include-lineage', '--json'], 0, [jsonCheck('reverses directions at the target', (json) => json.relationships?.logical?.some((r) => r.direction === 'incoming' && r.counterpartRef?.logicalId === SOURCE) && json.relationships?.evidentiary?.some((r) => r.direction === 'outgoing' && r.counterpartRef?.logicalId === SOURCE))], ['B5', 'B6']);
invariants.RELATIONSHIPS_ARE_GROUPED_WITH_DIRECTION = createdNamespace.passed && source.passed && target.passed && logicalEdge.passed && defaultRelationships.passed && targetView.passed;
invariants.LINEAGE_IS_OPT_IN = defaultRelationships.passed && withLineage.passed;

console.log(`\n${'='.repeat(100)}\nB9b: race duplicate relationship creation`);
const raceArgs = ['relate', SOURCE, RACE_TARGET, '--namespace', NAMESPACE, '--type', 'concurrent-link', '--category', 'logical', '--json'];
const [relationshipRaceA, relationshipRaceB] = await Promise.all([start(raceArgs), start(raceArgs)]);
for (const [label, outcome] of [['A', relationshipRaceA], ['B', relationshipRaceB]]) console.log(`writer ${label}: exit=${outcome.exit}\n${outcome.stdout}${outcome.stderr}`);
const isDuplicateContract = (result) => result.exit === 1 && result.json?.error === 'RELATIONSHIP_CONTRACT_INVALID' && result.json?.details?.violations?.some((violation) => violation.code === 'RELATIONSHIP_DUPLICATE');
const winner = [relationshipRaceA, relationshipRaceB].find((result) => result.exit === 0);
const relationshipRacePassed = [relationshipRaceA, relationshipRaceB].filter((result) => result.exit === 0).length === 1 && [relationshipRaceA, relationshipRaceB].filter(isDuplicateContract).length === 1 && winner?.json?.receipt?.source?.recordId === sourceRecordId && winner?.json?.receipt?.target?.recordId === raceTargetRecordId;
const raceResult = { id: 'B9b', status: relationshipRacePassed ? 'pass' : 'fail', passed: relationshipRacePassed, evidence: [`${relationshipRacePassed ? 'PASS' : 'FAIL'} concurrent duplicate edge creation has one winner, one canonical duplicate contract rejection, and the pre-created exact endpoint versions`] };
results.push(raceResult); resultById.set(raceResult.id, raceResult);
console.log(`- ${relationshipRacePassed ? 'PASS' : 'FAIL'} concurrent duplicate edge creation has one winner, one canonical duplicate contract rejection, and the pre-created exact endpoint versions`);
const relationshipRaceState = run('B9c', 'verify duplicate relationship race persisted exactly one new edge', ['relationships', SOURCE, '--namespace', NAMESPACE, '--json'], 0, [jsonCheck('contains exactly one concurrent-link edge and three total direct relationships', (json) => json.total === 3 && json.relationships?.logical?.filter((relationship) => relationship.relationshipType === 'concurrent-link' && relationship.counterpartRef?.logicalId === RACE_TARGET).length === 1)]);
invariants.DUPLICATE_RELATIONSHIP_CREATION_IS_ATOMIC = raceTarget.passed && relationshipRacePassed && relationshipRaceState.passed;

const explainWithoutQuery = run('B10', 'explain without a query', ['explain', SOURCE, '--namespace', NAMESPACE, '--json'], 0, [jsonCheck('returns unevaluated context and keeps lineage hidden', (json) => json.record?.logicalId === SOURCE && json.explanation?.evaluated === false && !('score' in json.explanation) && json.relationships?.lineage?.length === 0)]);
const explainLineage = run('B10a', 'explain with lineage opt-in', ['explain', SOURCE, '--namespace', NAMESPACE, '--include-lineage', '--json'], 0, [jsonCheck('returns no user-forged lineage when opted in', (json) => json.relationships?.lineage?.length === 0)]);
invariants.LINEAGE_IS_OPT_IN = defaultRelationships.passed && withLineage.passed && explainWithoutQuery.passed && explainLineage.passed;
const search = run('B11', 'search exact keyword result', ['search', 'PostgreSQL relationship', '--namespace', NAMESPACE, '--keyword', '--json'], 0, [jsonCheck('returns source as a keyword result', (json) => json.mode === 'keyword' && json.hits?.some((hit) => hit.logicalId === SOURCE && typeof hit.score === 'number'))]);
const explainQuery = run('B12', 'explain exact keyword-search result', ['explain', SOURCE, '--namespace', NAMESPACE, '--for-query', 'PostgreSQL relationship', '--json'], 0, [jsonCheck('returns a score equal to the CLI search result', (json) => { const hit = search.json?.hits?.find((candidate) => candidate.logicalId === SOURCE); return json.record?.logicalId === SOURCE && json.explanation?.evaluated === true && json.explanation?.query === 'PostgreSQL relationship' && json.explanation?.searchMode === search.json?.mode && typeof hit?.score === 'number' && json.explanation?.score === hit.score; })]);
const noMatchExplain = run('B12a', 'explain unmatched query', ['explain', SOURCE, '--namespace', NAMESPACE, '--for-query', 'unmatched_term_zzzz', '--json'], 0, [jsonCheck('does not assign a score outside search results', (json) => json.explanation?.evaluated === true && json.explanation?.matched === false && json.explanation?.score === null)]);
invariants.EXPLAIN_SCORE_MATCHES_SEARCH_RESULT = search.passed && explainQuery.passed && noMatchExplain.passed;

const missingSource = run('B13', 'reject missing relationship source without creating an edge', ['relate', MISSING, TARGET, '--namespace', NAMESPACE, '--type', 'missing-source', '--json'], 1, [jsonCheck('returns canonical not-found error', (json) => json.error === 'NOT_FOUND')]);
const missingTarget = run('B14', 'reject missing relationship target without creating an edge', ['relate', SOURCE, MISSING, '--namespace', NAMESPACE, '--type', 'missing-target', '--json'], 1, [jsonCheck('returns canonical not-found error', (json) => json.error === 'NOT_FOUND')]);
const duplicate = run('B15', 'reject an identical relationship edge', ['relate', SOURCE, TARGET, '--namespace', NAMESPACE, '--type', 'depends-on', '--category', 'logical', '--json'], 1, [jsonCheck('returns canonical duplicate contract violation', (json) => json.error === 'RELATIONSHIP_CONTRACT_INVALID' && json.details?.violations?.some((violation) => violation.code === 'RELATIONSHIP_DUPLICATE'))]);
const missingRelationships = run('B16', 'reject unknown relationship record', ['relationships', MISSING, '--namespace', NAMESPACE, '--json'], 1, [jsonCheck('returns canonical not-found error', (json) => json.error === 'NOT_FOUND')]);
const missingExplain = run('B17', 'reject unknown explanation record', ['explain', MISSING, '--namespace', NAMESPACE, '--json'], 1, [jsonCheck('returns canonical not-found error', (json) => json.error === 'NOT_FOUND')]);
const unchanged = run('B18', 'prove rejected operations did not alter relationships', ['relationships', SOURCE, '--namespace', NAMESPACE, '--include-lineage', '--json'], 0, [jsonCheck('preserves exactly the two original edges plus the single concurrent-race winner', (json) => json.total === 3 && json.relationships?.logical?.filter((relationship) => relationship.relationshipType === 'concurrent-link').length === 1)]);
invariants.REJECTED_LOOKUPS_ARE_NON_MUTATING = missingSource.passed && missingTarget.passed && duplicate.passed && missingRelationships.passed && missingExplain.passed && unchanged.passed;

const otherNamespace = run('B19', 'create a namespace with duplicate logical IDs', ['namespace', 'create', OTHER_NAMESPACE, '--json'], 0, [jsonCheck('creates comparison namespace', (json) => json.name === OTHER_NAMESPACE)]);
const otherSource = run('B20', 'create duplicate source in comparison namespace', ['add', '--namespace', OTHER_NAMESPACE, '--type', 'decision', '--logical-id', SOURCE, '--title', 'Other namespace source', '--content', 'Same logical id in another namespace.', '--json'], 0, [jsonCheck('creates scoped duplicate source', (json) => json.namespace === OTHER_NAMESPACE)]);
const otherTarget = run('B21', 'create duplicate target in comparison namespace', ['add', '--namespace', OTHER_NAMESPACE, '--type', 'decision', '--logical-id', TARGET, '--title', 'Other namespace target', '--content', 'Same target id in another namespace.', '--json'], 0, [jsonCheck('creates scoped duplicate target', (json) => json.namespace === OTHER_NAMESPACE)]);
const isolated = run('B22', 'verify relationship namespace isolation', ['relationships', SOURCE, '--namespace', OTHER_NAMESPACE, '--include-lineage', '--json'], 0, [jsonCheck('does not expose edges from the first namespace', (json) => json.namespace === OTHER_NAMESPACE && json.total === 0)]);
const deleteOther = run('T1', 'tear down comparison namespace', ['namespace', 'delete', OTHER_NAMESPACE, '--force', '--json'], 0, [jsonCheck('deletes comparison namespace', (json) => json.name === OTHER_NAMESPACE && json.deleted === true)]);
const deleteMain = run('T2', 'tear down audit namespace', ['namespace', 'delete', NAMESPACE, '--force', '--json'], 0, [jsonCheck('deletes audit namespace', (json) => json.name === NAMESPACE && json.deleted === true)]);
const verifyTeardown = run('T3', 'verify fixtures are absent after teardown', ['namespace', 'list', '--json'], 0, [jsonCheck('lists neither generated namespace', (json) => !json.namespaces?.some((entry) => entry.name === NAMESPACE || entry.name === OTHER_NAMESPACE))]);
invariants.FIXTURES_ARE_TORN_DOWN = otherNamespace.passed && otherSource.passed && otherTarget.passed && isolated.passed && deleteOther.passed && deleteMain.passed && verifyTeardown.passed;
cleanupRegistered = false;

console.log(`\n${'='.repeat(100)}\nAudit summary`);
for (const result of results) console.log(`${result.status.toUpperCase()} ${result.id}: ${result.evidence.join(' | ')}`);
for (const [name, proven] of Object.entries(invariants)) console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${name}`);
const success = results.every((result) => result.status === 'pass') && Object.values(invariants).every(Boolean);
console.log(success ? 'Relationships and explain audit PASS' : 'Relationships and explain audit FAIL');
managedServer.stop();
if (STRICT && !success) process.exit(1);