#!/usr/bin/env node
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);

/** Operator audit for schema compatibility reports and non-destructive quarantine. */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const tsx = join(root, 'node_modules', '.bin', 'tsx');
const cli = join(root, 'src', 'cli', 'main.ts');
const strict = process.argv.includes('--strict');
const reportOnly = process.argv.includes('--report');
const runId = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const namespace = `schema_lifecycle_${runId}`;
const target = `governed_task_${runId}`;
const schemaId = `schema_${target}`;
const recordId = `task_${runId}`;
const audit = [];
let createdNamespace = false;

const compatible = {
  type: 'object', required: ['title'], properties: { title: { type: 'string', minLength: 3 } }, additionalProperties: true,
};
const incompatible = {
  type: 'object', required: ['title', 'metadata'], properties: {
    title: { type: 'string', minLength: 3 }, metadata: { type: 'object', required: ['owner'] },
  }, additionalProperties: true,
};

// `init` is a storage bootstrap command and stays on the explicit local path; every other
// command is routed through the managed Vector HTTP server.
function localPrefix(args) { return args[0] === 'init' ? ['--local'] : []; }

function run(id, purpose, args, expectedExit, check) {
  console.log(`\nSTEP ${id}: ${purpose}`);
  console.log(`  vector ${args.map(JSON.stringify).join(' ')}`);
  const result = spawnSync(tsx, [cli, ...localPrefix(args), ...args, ...databaseArgs], { cwd: root, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } });
  const stdout = result.stdout || '';
  const stderr = result.stderr || '';
  const exitCode = typeof result.status === 'number' ? result.status : 1;
  const json = parseJson(stdout) ?? parseJson(stderr);
  let passed = exitCode === expectedExit;
  let detail = `exit expected=${expectedExit} actual=${exitCode}`;
  try {
    const checkPassed = check({ json, stdout, stderr, exitCode });
    passed &&= checkPassed;
    detail += `; ${checkPassed ? 'PASS' : 'FAIL'} named assertion`;
  } catch (error) {
    passed = false;
    detail += `; FAIL assertion threw ${formatError(error)}`;
  }
  console.log(`  stdout: ${stdout.trim() || '(empty)'}`);
  console.log(`  stderr: ${stderr.trim() || '(empty)'}`);
  console.log(`  ${passed ? 'PASS' : 'FAIL'} :: ${detail}`);
  audit.push({ id, purpose, passed, detail });
  return { passed, json };
}

function parseJson(text) {
  for (let offset = text.indexOf('{'); offset >= 0; offset = text.indexOf('{', offset + 1)) {
    try { return JSON.parse(text.slice(offset)); } catch { /* try later object boundary */ }
  }
  return undefined;
}

function formatError(error) { return error instanceof Error ? `${error.name}: ${error.message}` : String(error); }

function printSummary() {
  console.log('\nSchema Lifecycle Operator Audit Summary');
  for (const item of audit) console.log(`${item.passed ? 'PASS' : 'FAIL'} :: ${item.id} :: ${item.purpose} :: ${item.detail}`);
  const failed = audit.filter((item) => !item.passed).length;
  console.log(`Totals: passed=${audit.length - failed}, failed=${failed}, total=${audit.length}`);
  return failed;
}

function cleanup() {
  if (!createdNamespace) return;
  const teardown = run('T1', 'Remove generated lifecycle fixtures', ['namespace', 'delete', namespace, '--force', '--json'], 0,
    ({ json }) => json?.name === namespace && json.deleted === true);
  run('T2', 'Verify generated lifecycle namespace is absent', ['namespace', 'list', '--json'], 0,
    ({ json }) => !json?.namespaces?.some((entry) => entry.name === namespace));
  createdNamespace = !teardown.passed;
}

function main() {
  console.log('Schema Lifecycle Operator Audit');
  console.log('Scope: command-visible compatibility reports, incompatible candidate quarantine, prior-schema preservation, and fixture teardown.');
  console.log('Non-goal: report history pagination or manual database inspection.');
  try {
    run('L1', 'Initialize storage', ['init', '--json'], 0, ({ json }) => json?.health?.ok === true);
    const namespaceResult = run('L2', 'Create isolated namespace', ['namespace', 'create', namespace, '--json'], 0,
      ({ json }) => json?.name === namespace);
    createdNamespace = namespaceResult.json?.name === namespace;
    run('L3', 'Register compatible baseline schema', ['schema', 'register', '--namespace', namespace, '--target', target, '--logical-id', schemaId, '--schema', JSON.stringify(compatible), '--json'], 0,
      ({ json }) => json?.logicalId === schemaId && json.version === 1);
    run('L4', 'Read compatible candidate report', ['schema', 'revalidation-report', schemaId, '--namespace', namespace, '--json'], 0,
      ({ json }) => json?.report?.outcome === 'compatible' && json.report.scanned === 0 && json.report.invalid === 0);
    run('L5', 'Create governed record valid under baseline schema', ['add', '--namespace', namespace, '--type', target, '--logical-id', recordId, '--title', 'Baseline task', '--content', 'A governed record for lifecycle compatibility verification.', '--json'], 0,
      ({ json }) => json?.logicalId === recordId && json.validatedBySchemaLogicalId === schemaId && json.validatedBySchemaVersion === 1);
    run('L6', 'Reject incompatible candidate and return durable report details', ['schema', 'register', '--namespace', namespace, '--target', target, '--logical-id', schemaId, '--schema', JSON.stringify(incompatible), '--json'], 1,
      ({ json }) => json?.error === 'SCHEMA_VALIDATION_FAILED' && json.details?.outcome === 'incompatible' && json.details?.invalid === 1 && json.details?.findings?.[0]?.logicalId === recordId);
    run('L7', 'Read quarantined finding through operator command', ['schema', 'revalidation-report', schemaId, '--namespace', namespace, '--json'], 0,
      ({ json }) => json?.report?.outcome === 'incompatible' && json.report.invalid === 1 && json.report.findings?.length === 1 && json.report.findings[0]?.logicalId === recordId && json.report.findings[0]?.disposition === 'quarantined');
    run('L8', 'Confirm rejected candidate left baseline schema current', ['schema', 'show', schemaId, '--namespace', namespace, '--json'], 0,
      ({ json }) => json?.schema?.version === 1 && json.schema?.payload?.jsonSchema?.required?.join(',') === 'title');
    run('L9', 'Confirm governed record remained current and unchanged', ['get', recordId, '--namespace', namespace, '--json'], 0,
      ({ json }) => json?.currentVersion === 1 && json?.title === 'Baseline task' && json?.validatedBySchemaVersion === 1);
  } catch (error) {
    audit.push({ id: 'HARNESS', purpose: 'Unexpected audit error', passed: false, detail: formatError(error) });
  } finally {
    cleanup();
    managedServer.stop();
    const failed = printSummary();
    if (failed && strict && !reportOnly) process.exitCode = 1;
  }
}

const managedServer = await startManagedVectorServer({ database: auditDatabase });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });
main();