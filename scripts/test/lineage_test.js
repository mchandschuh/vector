#!/usr/bin/env node
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);

/** Operator-facing lineage audit. Requires a reachable PostgreSQL vdb instance. */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');
const STRICT = process.argv.includes('--strict');
const RUN_ID = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const NAMESPACE = `lineage_audit_${RUN_ID}`;
const SUBJECT = `log_lineage_subject_${RUN_ID}`;
const PARENT = `log_lineage_parent_${RUN_ID}`;
const results = [];
let cleanupRegistered = false;
const managedServer = await startManagedVectorServer({ database: auditDatabase });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });
const invariants = { HELP_DOCUMENTS_CONTRACT: false, VERSION_CHAIN_IS_A_DAG: false, USER_LINEAGE_MUTATION_IS_REJECTED: false, ACTIVE_FILTER_AND_ERRORS_ARE_TRUTHFUL: false, FIXTURES_ARE_TORN_DOWN: false };

function parseJson(text) { for (let index = text.indexOf('{'); index >= 0; index = text.indexOf('{', index + 1)) { try { return JSON.parse(text.slice(index).trim()); } catch { /* next candidate */ } } return undefined; }
function check(label, predicate) { const fn = ({ json }) => json !== undefined && predicate(json); fn.label = label; return fn; }
function text(label, value) { const fn = ({ stdout, stderr }) => `${stdout}\n${stderr}`.includes(value); fn.label = label; return fn; }
function run(id, purpose, args, expectedExit, checks) {
  console.log(`\n${'='.repeat(100)}\n${id}: ${purpose}\nUser command: vector ${args.map((arg) => JSON.stringify(arg)).join(' ')}\nProcess: ${TSX} ${CLI} ${args.map((arg) => JSON.stringify(arg)).join(' ')}`);
  const result = spawnSync(TSX, [CLI, ...args, ...databaseArgs], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } });
  const stdout = result.stdout || ''; const stderr = result.stderr || ''; const exitCode = result.status ?? 1; const json = parseJson(stdout) ?? parseJson(stderr);
  console.log(`--- STDOUT ---\n${stdout || '(empty)'}--- STDERR ---\n${stderr || '(empty)'}--- EXIT ---\n${exitCode}`);
  let passed = exitCode === expectedExit; const evidence = [`${passed ? 'PASS' : 'FAIL'} exit ${exitCode} (expected ${expectedExit})`];
  for (const assertion of checks) { const ok = assertion({ stdout, stderr, json }); evidence.push(`${ok ? 'PASS' : 'FAIL'} ${assertion.label}`); passed &&= ok; }
  evidence.forEach((entry) => console.log(`- ${entry}`)); results.push({ id, passed, evidence }); return { passed, json };
}
function cleanup() { if (cleanupRegistered) spawnSync(TSX, [CLI, ...databaseArgs, 'namespace', 'delete', NAMESPACE, '--force', '--json'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } }); }
process.once('exit', cleanup);

console.log('Lineage feature audit context'); console.log(`Repository: ${ROOT}`); console.log(`Run ID: ${RUN_ID}`); console.log(`Namespace: ${NAMESPACE}`); console.log('Invariants: help contract, canonical version DAG, rejected user provenance mutation, filtering/errors, and cleanup.');
const help = run('H1', 'lineage help documents the positional and traversal filters', ['lineage', '--help'], 0, [text('identifies lineage command', 'vector lineage <logical-id>'), text('documents depth', '--depth'), text('documents active-only', '--active-only')]);
invariants.HELP_DOCUMENTS_CONTRACT = help.passed;
const init = run('B1', 'initialize storage', ['init', '--json'], 0, [check('storage is healthy', (json) => json.health?.ok === true)]);
const createNamespace = run('B2', 'create isolated audit namespace', ['namespace', 'create', NAMESPACE, '--json'], 0, [check('creates exact namespace', (json) => json.name === NAMESPACE)]); cleanupRegistered = createNamespace.passed;
const createSubject = run('B3', 'create lineage subject version one', ['add', '--namespace', NAMESPACE, '--type', 'decision', '--logical-id', SUBJECT, '--title', 'Subject v1', '--content', 'Lineage subject version one.', '--json'], 0, [check('returns first version', (json) => json.logicalId === SUBJECT && json.version === 1)]);
const updateSubject = run('B4', 'create lineage subject version two', ['update', SUBJECT, '--namespace', NAMESPACE, '--title', 'Subject v2', '--json'], 0, [check('returns second version', (json) => json.logicalId === SUBJECT && json.version === 2)]);
const chain = run('B5', 'show canonical version lineage', ['lineage', SUBJECT, '--namespace', NAMESPACE, '--json'], 0, [check('returns ascending two-node DAG with canonical revisionOf edge', (json) => json.logicalId === SUBJECT && json.nodes?.length === 2 && json.nodes?.map((node) => node.version).join(',') === '1,2' && json.edges?.length === 1 && json.edges[0].type === 'revisionOf' && json.edges[0].from === json.nodes[1].recordId && json.edges[0].to === json.nodes[0].recordId)]);
invariants.VERSION_CHAIN_IS_A_DAG = init.passed && createNamespace.passed && createSubject.passed && updateSubject.passed && chain.passed;
const createParent = run('B6', 'create independent merge parent', ['add', '--namespace', NAMESPACE, '--type', 'decision', '--logical-id', PARENT, '--title', 'Parent', '--content', 'Independent lineage parent.', '--json'], 0, [check('creates parent', (json) => json.logicalId === PARENT)]);
const rejectedMerge = run('B7', 'reject user-created lineage provenance edges', ['relate', SUBJECT, PARENT, '--namespace', NAMESPACE, '--category', 'lineage', '--type', 'merged-from', '--json'], 1, [check('rejects unanchored lineage edge', (json) => json.error === 'VALIDATION_FAILED')]);
const graph = run('B8', 'verify lineage graph does not drift through user relationships', ['lineage', SUBJECT, '--namespace', NAMESPACE, '--depth', '2', '--json'], 0, [check('keeps version graph self-contained after rejection', (json) => !json.nodes?.some((node) => node.logicalId === PARENT) && !json.edges?.some((edge) => edge.type === 'merged-from'))]);
invariants.USER_LINEAGE_MUTATION_IS_REJECTED = createParent.passed && rejectedMerge.passed && graph.passed;
const active = run('B9', 'filter to active versions', ['lineage', SUBJECT, '--namespace', NAMESPACE, '--active-only', '--json'], 0, [check('removes superseded node and dangling previous-version edge', (json) => json.nodes?.every((node) => node.status === 'active') && !json.edges?.some((edge) => edge.type === 'previous-version'))]);
const missing = run('B10', 'reject unknown lineage record', ['lineage', `missing_${RUN_ID}`, '--namespace', NAMESPACE, '--json'], 1, [check('returns NOT_FOUND', (json) => json.error === 'NOT_FOUND')]);
invariants.ACTIVE_FILTER_AND_ERRORS_ARE_TRUTHFUL = active.passed && missing.passed;
const teardown = run('T1', 'tear down isolated audit namespace', ['namespace', 'delete', NAMESPACE, '--force', '--json'], 0, [check('deletes generated namespace', (json) => json.name === NAMESPACE && json.deleted === true)]);
const verify = run('T2', 'verify audit fixtures are absent', ['namespace', 'list', '--json'], 0, [check('does not list generated namespace', (json) => !json.namespaces?.some((entry) => entry.name === NAMESPACE))]); cleanupRegistered = false;
invariants.FIXTURES_ARE_TORN_DOWN = teardown.passed && verify.passed;
console.log(`\n${'='.repeat(100)}\nAudit summary`); for (const result of results) console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.evidence.join(' | ')}`); for (const [name, proven] of Object.entries(invariants)) console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${name}`); const success = results.every((result) => result.passed) && Object.values(invariants).every(Boolean); console.log(success ? 'Lineage audit PASS' : 'Lineage audit FAIL'); managedServer.stop(); if (STRICT && !success) process.exit(1);