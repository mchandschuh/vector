#!/usr/bin/env node
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);

/** Operator evidence for governed direct relationships. */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');
const STRICT = process.argv.includes('--strict');
const REPORT_ONLY = process.argv.includes('--report');
const runId = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const namespace = `relationship_governance_${runId}`;
const source = `relationship_a_${runId}`;
const target = `relationship_b_${runId}`;
const audit = [];
let fixtureCreated = false;
let initialSourceRecordId;

const INVARIANTS = {
  HELP_SURFACES: { description: 'Operators can discover relationship mutation and module installation surfaces.', required: ['H1', 'H2'] },
  GENERIC_DEFAULT_SUCCEEDS: { description: 'A generic relation resolves through the permissive core default.', required: ['B1', 'B2', 'B3', 'B4', 'B5'] },
  GOVERNED_MUTATION_RECEIPT_IS_AUDITABLE: { description: 'A successful governed relationship creation returns durable policy, endpoint, warning, and correlation receipt fields.', required: ['B5'] },
  STALE_ENDPOINTS_ARE_EXPLICIT: { description: 'Updating an endpoint preserves logical navigation but explicitly exposes its captured version as stale.', required: ['B5', 'B6', 'B7'] },
  DUPLICATE_REJECTS_AND_DOES_NOT_PERSIST: { description: 'Duplicate direct relationships are rejected without creating another edge.', required: ['B1', 'B2', 'B3', 'B4', 'B5', 'R1', 'R2'] },
  LINEAGE_REJECTS_AND_DOES_NOT_PERSIST: { description: 'Public revisionOf writes are rejected without altering existing edges.', required: ['B1', 'B2', 'B3', 'B4', 'B5', 'R3', 'R4'] },
  DISTINCT_ENDPOINT_VERSION_IS_ALLOWED: { description: 'A relationship captured against a newly created immutable endpoint version is a distinct permitted edge.', required: ['B5', 'B6', 'B8', 'B9'] },
  FIXTURES_ABSENT: { description: 'The generated namespace is deleted and its absence verified.', required: ['T1', 'T2'] },
};

function parseJson(text) {
  for (let offset = text.indexOf('{'); offset >= 0; offset = text.indexOf('{', offset + 1)) {
    try { return JSON.parse(text.slice(offset)); } catch { /* find trailing JSON document */ }
  }
  return undefined;
}

function quote(value) { return /^[a-zA-Z0-9_./:-]+$/.test(value) ? value : JSON.stringify(value); }
function formatError(error) { return error instanceof Error ? `${error.name}: ${error.message}` : String(error); }

// `init` is a storage bootstrap command and stays on the explicit local path; every other
// command is routed through the managed Vector HTTP server.
function localPrefix(args) { return args[0] === 'init' ? ['--local'] : []; }

function call(step) {
  console.log(`\n${'-'.repeat(100)}\nSTEP ${step.id}: ${step.title}\n${'-'.repeat(100)}`);
  console.log(`Purpose: ${step.purpose}`);
  console.log(`Command under test: vector ${step.args.map(quote).join(' ')}`);
  const result = spawnSync(TSX, [CLI, ...localPrefix(step.args), ...step.args, ...databaseArgs], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } });
  const stdout = result.stdout || '';
  const stderr = result.stderr || '';
  const exitCode = typeof result.status === 'number' ? result.status : 1;
  const json = parseJson(stdout) ?? parseJson(stderr);
  let passed = exitCode === step.expectExit;
  const checks = [];
  if (!passed) checks.push(`FAIL :: expected exit ${step.expectExit}, received ${exitCode}`);
  for (const check of step.checks) {
    try {
      const ok = check.test({ json, stdout, stderr, exitCode });
      checks.push(`${ok ? 'PASS' : 'FAIL'} :: ${check.label}`);
      passed &&= ok;
    } catch (error) {
      checks.push(`FAIL :: ${check.label} (threw ${formatError(error)})`);
      passed = false;
    }
  }
  console.log(`--- STDOUT ---\n${stdout.trim() || '(empty)'}\n--- STDERR ---\n${stderr.trim() || '(empty)'}\n--- EXIT CODE ---\n${exitCode}`);
  console.log(`Checks:\n${checks.map((check) => `- ${check}`).join('\n')}`);
  audit.push({ id: step.id, title: step.title, passed, checks });
  return { passed, json };
}

function cleanup() {
  if (!fixtureCreated) return;
  call({ id: 'T-EMERGENCY', title: 'Emergency fixture cleanup', purpose: 'Avoid leaving a generated namespace after an unexpected harness failure.', args: ['namespace', 'delete', namespace, '--force', '--json'], expectExit: 0, checks: [{ label: 'generated namespace deleted', test: ({ json }) => json?.deleted === true }] });
  fixtureCreated = false;
}

function printSummary() {
  console.log(`\n${'='.repeat(100)}\nRelationship Governance Audit Summary\n${'='.repeat(100)}`);
  for (const item of audit) console.log(`${item.passed ? 'PASS' : 'FAIL'} :: STEP ${item.id}: ${item.title}\n  ${item.checks.join(' | ')}`);
  const states = Object.fromEntries(Object.entries(INVARIANTS).map(([id, item]) => [id, item.required.every((stepId) => audit.some((entry) => entry.id === stepId && entry.passed))]));
  console.log('\nInvariant Summary:');
  for (const [id, item] of Object.entries(INVARIANTS)) console.log(`${states[id] ? 'PROVEN' : 'NOT PROVEN'} :: ${id}\n  ${item.description}\n  Required evidence: ${item.required.join(', ')}`);
  const failed = audit.filter((item) => !item.passed).length;
  console.log(`\nStep totals => passed: ${audit.length - failed}, failed: ${failed}, total: ${audit.length}`);
  return { failed, allProven: Object.values(states).every(Boolean) };
}

function main() {
  console.log('Relationship Governance Operator Audit');
  console.log(`Namespace: ${namespace}`);
  console.log('Scope: generic relationship resolution, receipts, exact-version duplicate rejection, distinct-version allowance, stale endpoint visibility, lineage rejection, non-persistence, and teardown.');
  console.log('Non-goals: assertion lifecycle, bitemporal carry policy, cross-repository authorization.');
  try {
    const steps = [
      { id: 'H1', title: 'Discover relate help', purpose: 'Expose direct relationship mutation flags.', args: ['relate', '--help'], expectExit: 0, checks: [{ label: 'help lists type and category flags', test: ({ stdout }) => stdout.includes('--type') && stdout.includes('--category') }] },
      { id: 'H2', title: 'Discover module install help', purpose: 'Expose module installation surface used by governed domains.', args: ['module', 'install', '--help'], expectExit: 0, checks: [{ label: 'help describes verified module installation', test: ({ stdout }) => stdout.includes('Install a verified loaded domain module') }] },
      { id: 'B1', title: 'Initialize storage', purpose: 'Ensure migrations and baseline definitions are present.', args: ['init', '--json'], expectExit: 0, checks: [{ label: 'health reports ok', test: ({ json }) => json?.health?.ok === true }] },
      { id: 'B2', title: 'Create isolated namespace', purpose: 'Contain all relationship fixtures for this run.', args: ['namespace', 'create', namespace, '--json'], expectExit: 0, checks: [{ label: 'created exact namespace', test: ({ json }) => json?.name === namespace }] },
      { id: 'B3', title: 'Create source note', purpose: 'Establish source endpoint.', args: ['add', '--namespace', namespace, '--logical-id', source, '--type', 'note', '--title', 'Source', '--content', 'source', '--metadata', '{"note_time":"2026-01-01T00:00:00.000Z"}', '--json'], expectExit: 0, checks: [{ label: 'source logical ID returned', test: ({ json }) => json?.logicalId === source }] },
      { id: 'B4', title: 'Create target note', purpose: 'Establish target endpoint.', args: ['add', '--namespace', namespace, '--logical-id', target, '--type', 'note', '--title', 'Target', '--content', 'target', '--metadata', '{"note_time":"2026-01-01T00:00:00.000Z"}', '--json'], expectExit: 0, checks: [{ label: 'target logical ID returned', test: ({ json }) => json?.logicalId === target }] },
      { id: 'B5', title: 'Create generic related edge', purpose: 'Prove the permissive core default resolves an unregistered predicate and returns a governed receipt.', args: ['relate', source, target, '--namespace', namespace, '--type', 'related', '--category', 'logical', '--json'], expectExit: 0, checks: [{ label: 'relationship was created with definition provenance', test: ({ json }) => json?.action === 'create' && typeof json?.definition?.logicalId === 'string' }, { label: 'receipt exposes correlation, exact endpoint versions, policy provenance, and warnings', test: ({ json }) => typeof json?.receipt?.correlationId === 'string' && json.receipt.correlationId.startsWith('mut_') && json.receipt.source?.logicalId === source && typeof json.receipt.source?.recordId === 'string' && json.receipt.target?.logicalId === target && typeof json.receipt.definitionLogicalId === 'string' && typeof json.receipt.moduleId === 'string' && Array.isArray(json.receipt.warnings) }] },
      { id: 'R1', title: 'Reject exact-version duplicate edge', purpose: 'Prove a second mutation with B5’s unchanged captured endpoints fails as a duplicate.', args: ['relate', source, target, '--namespace', namespace, '--type', 'related', '--category', 'logical', '--json'], expectExit: 1, checks: [{ label: 'returns canonical duplicate contract violation', test: ({ json }) => json?.error === 'RELATIONSHIP_CONTRACT_INVALID' && json.details?.violations?.some((violation) => violation.code === 'RELATIONSHIP_DUPLICATE') }] },
      { id: 'R2', title: 'Verify exact-version duplicate did not persist', purpose: 'Confirm the B5 edge remains the sole source relationship.', args: ['relate', source, '--namespace', namespace, '--list', '--json'], expectExit: 0, checks: [{ label: 'exactly one relationship remains', test: ({ json }) => json?.relationships?.length === 1 }] },
      { id: 'R3', title: 'Reject public lineage edge', purpose: 'Prove revisionOf remains protected from public mutation.', args: ['relate', source, target, '--namespace', namespace, '--type', 'revisionOf', '--category', 'lineage', '--json'], expectExit: 1, checks: [{ label: 'returns validation error', test: ({ json }) => json?.error === 'VALIDATION_FAILED' }] },
      { id: 'R4', title: 'Verify lineage rejection did not persist', purpose: 'Confirm rejected lineage did not add an edge.', args: ['relate', source, '--namespace', namespace, '--list', '--json'], expectExit: 0, checks: [{ label: 'exactly one relationship remains', test: ({ json }) => json?.relationships?.length === 1 }] },
      { id: 'B6', title: 'Update source endpoint', purpose: 'Create a new immutable source version without rewriting the direct edge.', args: ['update', source, '--namespace', namespace, '--content', 'source revision', '--json'], expectExit: 0, checks: [{ label: 'creates source version two', test: ({ json }) => json?.logicalId === source && json?.version === 2 }] },
      { id: 'B7', title: 'List stale endpoint relationship', purpose: 'Prove current-state navigation retains logical IDs while showing captured/current version divergence.', args: ['relate', source, '--namespace', namespace, '--list', '--json'], expectExit: 0, checks: [{ label: 'one relationship retains logical navigation and marks source version stale', test: ({ json }) => json?.relationships?.length === 1 && json.relationships[0]?.fromRefId === source && json.relationships[0]?.endpointVersions?.source?.status === 'version-stale' && json.relationships[0]?.endpointVersions?.source?.capturedRecordId !== json.relationships[0]?.endpointVersions?.source?.currentRecordId && json.relationships[0]?.endpointVersions?.target?.status === 'current' }] },
      { id: 'B8', title: 'Create distinct successor-version edge', purpose: 'Prove migration 030 permits a new edge when the source’s captured immutable version differs from B5.', args: ['relate', source, target, '--namespace', namespace, '--type', 'related', '--category', 'logical', '--json'], expectExit: 0, checks: [{ label: 'creates an edge using a source version distinct from B5', test: ({ json }) => json?.action === 'create' && typeof initialSourceRecordId === 'string' && json?.receipt?.source?.recordId !== initialSourceRecordId && json?.receipt?.target?.logicalId === target }] },
      { id: 'B9', title: 'List exact-version relationship history', purpose: 'Prove both immutable source-version edges remain visible, with one stale and one current endpoint.', args: ['relate', source, '--namespace', namespace, '--list', '--json'], expectExit: 0, checks: [{ label: 'two edges retain distinct captured source versions', test: ({ json }) => json?.relationships?.length === 2 && new Set(json.relationships.map((relationship) => relationship?.endpointVersions?.source?.capturedRecordId)).size === 2 && json.relationships.filter((relationship) => relationship?.endpointVersions?.source?.status === 'version-stale').length === 1 && json.relationships.filter((relationship) => relationship?.endpointVersions?.source?.status === 'current').length === 1 }] },
    ];
    for (const step of steps) {
      const result = call(step);
      if (step.id === 'B2') fixtureCreated = result.json?.name === namespace;
      if (step.id === 'B5') initialSourceRecordId = result.json?.receipt?.source?.recordId;
    }
    const teardown = call({ id: 'T1', title: 'Delete generated namespace', purpose: 'Remove all relationship fixtures.', args: ['namespace', 'delete', namespace, '--force', '--json'], expectExit: 0, checks: [{ label: 'namespace deletion confirmed', test: ({ json }) => json?.name === namespace && json?.deleted === true }] });
    fixtureCreated = !teardown.passed;
    call({ id: 'T2', title: 'Verify generated namespace absence', purpose: 'Prove no namespace-scoped fixture survived.', args: ['namespace', 'list', '--json'], expectExit: 0, checks: [{ label: 'namespace is absent', test: ({ json }) => !json?.namespaces?.some((entry) => entry.name === namespace) }] });
  } catch (error) {
    audit.push({ id: 'HARNESS', title: 'Unexpected harness error', passed: false, checks: [`FAIL :: ${formatError(error)}`] });
  } finally {
    cleanup();
    managedServer.stop();
    const { failed, allProven } = printSummary();
    if (STRICT && !REPORT_ONLY && (failed > 0 || !allProven)) process.exitCode = 1;
  }
}

const managedServer = await startManagedVectorServer({ database: auditDatabase });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });
main();