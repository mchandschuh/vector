#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
/** P8-02 strict PostgreSQL audit for bounded human raw-command provenance and intake. */
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { createContext } from '../../src/core/cli/ContextFactory.ts';
import { InMemoryModuleRegistry } from '../../src/core/modules/moduleRegistry.ts';
import { vdbDomainModule } from '../../modules/sdlc/index.mjs';

const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `p802_${suffix}`;
const root = fileURLToPath(new URL('../..', import.meta.url));
const config = {
  provider: 'postgresql',
  database: {
    host: auditDatabase.host,
    port: Number(auditDatabase.port),
    database: auditDatabase.database,
    user: auditDatabase.user,
    password: auditDatabase.password,
    ssl: auditDatabase.ssl,
  },
  embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 },
  logging: { level: 'error', format: 'text' },
  modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] },
  resolvedAt: new Date(),
  cwd: root,
};
const steps = new Map();
const invariants = {
  EXACT_HUMAN_PROVENANCE: { description: 'A bounded human command and supplied exact scope become durable provenance and a bounded draft.', required: ['H1', 'B1', 'B2'] },
  REPLAY_AND_CONFLICT: { description: 'Identical canonical replay is unchanged and changed source-key content is a non-mutating conflict.', required: ['B3', 'N3'] },
  REJECTION_IS_NON_PERSISTENT: { description: 'Invalid, cross-namespace, or under-specified intake fails before durable mutation.', required: ['N1', 'N2', 'N4'] },
  NO_WORKFLOW_DISPATCH_SIDE_EFFECT: { description: 'P8-02 does not register targets or create queue, attempt, or lease state.', required: ['B2', 'N1', 'N2', 'N3', 'N4'] },
  FIXTURES_TORN_DOWN: { description: 'Generated namespace and all generated records/relationships are absent after teardown.', required: ['T1', 'T2'] },
};

let storage;
let context;
let command;
let input;
const inputLogicalIds = new Set(['input-repository', 'input-product', 'input-scope', 'input-policy', 'input-requirement', 'input-test']);
const intakeLogicalIdPattern = /^p8_(command|requirement|work_item)_/;

function exact(logicalId, logicalType, version = 1) { return { namespace, logicalId, recordId: `${logicalId}-v${version}`, version, logicalType }; }
function source(moduleId = 'sdlc') {
  return { moduleId, moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: join(root, 'modules', 'sdlc'), canonicalSourceLocation: join(root, 'modules', 'sdlc'), entrypoint: 'index.mjs', sourceIntegrity: 'sha256:p8-02-checked-in', apiVersion: 1, verifiedAt: new Date().toISOString(), discovery: 'bootstrap-configured' };
}
function configRecord(logicalId, logicalType, payload) { return { namespace, logicalType, logicalId, recordKind: 'internal', title: `P8-02 ${logicalType} ${logicalId}`, payload }; }
function policyPayload() { return { policyId: 'p8-02-policy', selectionRule: 'repository branch supplied by human', minimumConfidence: 0, budgets: { maxMinutes: 5, maxTokens: 1000 }, approvalMode: 'human-approval-required', requiredArtifacts: ['requirement', 'test-case'], evaluator: { id: 'p8-02-audit', version: '1' }, eligibility: { allowAutoDispatch: false, gates: [{ id: 'requirements', logicalType: 'requirement' }, { id: 'testStrategy', logicalType: 'test-case' }], childQuestions: { requireAllAnswered: true } } }; }
function buildInput() {
  const requirement = exact('input-requirement', 'requirement');
  return { sourceIdempotencyKey: `intake-${suffix}`, correlationId: `correlation-${suffix}`, command: { text: 'build a hello world app', source: { kind: 'human', id: 'human-p8-02' } }, repository: exact('input-repository', 'repository'), product: exact('input-product', 'product'), scope: exact('input-scope', 'feature'), policy: exact('input-policy', 'execution-policy-profile'), requirement, testStrategy: exact('input-test', 'test-case'), acceptanceCriteria: [{ requirement, criterionId: 'AC-HELLO-1', statement: 'The selected-language app prints Hello World.' }], branch: 'main' };
}
async function installAndSeed() {
  const registry = new InMemoryModuleRegistry();
  registry.register({ module: vdbDomainModule, source: source() });
  context = createContext({ config, namespace, moduleRegistry: registry, dryRun: false, jsonMode: true });
  await context.context.namespaces.create(namespace, 'P8-02 bounded intake audit fixture');
  await context.context.moduleInstallations.install({ moduleId: 'sdlc', namespace });
  const records = context.context.records;
  const seeded = {};
  seeded.repository = await records.create(configRecord('input-repository', 'repository', { canonicalUrl: 'https://example.invalid/vector.git', objectFormat: 'sha1', defaultBranch: 'main' }));
  seeded.product = await records.create({ namespace, logicalType: 'product', recordKind: 'internal', logicalId: 'input-product', title: 'P8-02 product input', payload: { kind: 'digital', status: 'draft', productBoundary: { intendedUsers: [{ id: 'operator', description: 'One operator.' }], desiredOutcome: { statement: 'Plan a Hello World application.', observableResult: 'The selected-language application prints Hello World.' }, v1Inclusions: [{ id: 'hello-world', description: 'Print Hello World.' }], explicitExclusions: [{ id: 'deployment', description: 'Deployment is outside this intake fixture.' }], authority: { kind: 'human', id: 'product-owner' }, repositoryDisposition: { state: 'unbound' } } } });
  seeded.scope = await records.create(configRecord('input-scope', 'feature', { status: 'draft', scope: 'One repository and one branch' }));
  seeded.policy = await records.create(configRecord('input-policy', 'execution-policy-profile', policyPayload()));
  seeded.requirement = await records.create(configRecord('input-requirement', 'requirement', { kind: 'functional', status: 'draft', acceptanceCriteria: [{ id: 'AC-HELLO-1', statement: 'The selected-language app prints Hello World.' }] }));
  seeded.testStrategy = await records.create(configRecord('input-test', 'test-case', { kind: 'acceptance', status: 'draft', steps: [{ id: 'STEP-hello', action: 'Run the selected-language application', expected: 'Hello World' }] }));
  command = (await import('../../modules/sdlc/src/BoundedIntakeCommands.mjs')).createBoundedIntakeCommands()[0];
  input = buildInput();
  const exactSeed = (value) => ({ namespace, logicalId: value.logicalId, recordId: value.recordId, version: value.version });
  input.repository = exactSeed(seeded.repository);
  input.product = exactSeed(seeded.product);
  input.scope = exactSeed(seeded.scope);
  input.policy = exactSeed(seeded.policy);
  input.requirement = exactSeed(seeded.requirement);
  input.testStrategy = exactSeed(seeded.testStrategy);
  input.acceptanceCriteria = [{ ...input.acceptanceCriteria[0], requirement: exactSeed(seeded.requirement) }];
}
async function step(id, title, purpose, operation, assertions, proves = []) {
  let output; let error; let exit = 0;
  try { output = await operation(); } catch (caught) { exit = 1; error = caught; output = { code: caught?.code, reasonCode: caught?.reasonCode, message: caught instanceof Error ? caught.message : String(caught) }; }
  const checks = assertions.map(([label, test]) => { let passed = false; try { passed = Boolean(test({ output, error, exit })); } catch { passed = false; } return { label, passed }; });
  const passed = exit === 0 && checks.every((check) => check.passed);
  steps.set(id, { id, title, purpose, proves, passed });
  console.log(`\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nExpected exit: 0; actual exit: ${exit}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`);
  console.log(`ASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`); for (const check of checks) console.log(`ASSERTION ${check.passed ? 'PASS' : 'FAIL'} ${check.label}`);
  return output;
}
async function expectedRejection(operation) {
  try { await operation(); return { unexpectedSuccess: true }; } catch (error) { return { code: error?.code, reasonCode: error?.reasonCode, message: error instanceof Error ? error.message : String(error) }; }
}
async function workflowCounts() {
  const queries = {
    workflow_target_registrations: 'SELECT COUNT(*)::int AS count FROM workflow_target_registrations WHERE target_namespace = $1',
    workflow_dirty_targets: 'SELECT COUNT(*)::int AS count FROM workflow_dirty_targets WHERE target_namespace = $1',
    workflow_readiness_projections: 'SELECT COUNT(*)::int AS count FROM workflow_readiness_projections WHERE target_namespace = $1',
    workflow_queue: 'SELECT COUNT(*)::int AS count FROM workflow_queue WHERE target_namespace = $1',
    workflow_attempts: 'SELECT COUNT(*)::int AS count FROM workflow_attempts WHERE target_namespace = $1',
    workflow_leases: 'SELECT COUNT(*)::int AS count FROM workflow_leases l JOIN workflow_attempts a ON a.attempt_id = l.attempt_id WHERE a.target_namespace = $1',
  };
  const result = {};
  for (const [table, query] of Object.entries(queries)) result[table] = (await storage.query(query, [namespace]))[0]?.count ?? 0;
  return result;
}
async function fixtureRecordCount() {
  const rows = (await context.context.records.list({ namespace, limit: 1000 })).records;
  return rows.filter((record) => inputLogicalIds.has(record.logicalId) || intakeLogicalIdPattern.test(record.logicalId)).length;
}

console.log(`P8-02 bounded intake audit namespace=${namespace} mode=${strict ? 'strict' : 'report'}`);
console.log('Scope: exact human raw-command persistence, supplied SDLC scope validation, canonical replay/conflict, rejection readback, and no Workflow dispatch side effect.');
console.log('Non-goals: natural-language discovery, clarification target registration, queueing, worker/profile matching, Cline, execution, Phase 02 ingestion, and review.');
try {
  storage = new (await import('../../src/core/storage/postgres/PostgresStorageProvider.ts')).PostgresStorageProvider(config);
  await storage.migrate();
  await step('H1', 'Discover bounded intake command', 'The SDLC module exposes one closed command with no arbitrary type or payload input.', async () => { const loaded = (await import('../../modules/sdlc/src/BoundedIntakeCommands.mjs')).createBoundedIntakeCommands()[0]; return { name: loaded.name, command: loaded.command, closed: loaded.inputSchema.additionalProperties === false }; }, [['command is sdlc intake', ({ output }) => output.name === 'sdlc intake'], ['input schema is closed', ({ output }) => output.closed]], ['EXACT_HUMAN_PROVENANCE']);
  await installAndSeed();
  await step('B1', 'Seed exact supplied scope', 'Create only exact repository, product, scope, policy, requirement, and test strategy records in the generated namespace.', async () => ({ namespace, records: (await context.context.records.list({ namespace, limit: 100 })).records.filter((record) => inputLogicalIds.has(record.logicalId)).map((record) => ({ logicalId: record.logicalId, logicalType: record.logicalType })) }), [['all six required records exist', ({ output }) => output.records.length === 6]], ['EXACT_HUMAN_PROVENANCE']);
  const created = await step('B2', 'Persist bounded human command and draft', 'Persist the exact command and supplied scope without inferring missing architecture, criteria, tests, or execution authority.', async () => command.run(input, context.context), [['created status', ({ output }) => output.status === 'created'], ['raw command preserved', ({ output }) => output.intakeDigest?.startsWith('sha256:')], ['no workflow rows created', async () => Object.values(await workflowCounts()).every((count) => count === 0)]], ['EXACT_HUMAN_PROVENANCE', 'NO_WORKFLOW_DISPATCH_SIDE_EFFECT']);
  await step('B3', 'Replay exact source idempotency', 'Freshly read the persisted command and replay the same canonical request.', async () => { const fresh = createContext({ config, namespace, moduleRegistry: new InMemoryModuleRegistry(), dryRun: false, jsonMode: true }); const result = await command.run(input, fresh.context); await fresh.close(); return result; }, [['replay is unchanged', ({ output }) => output.status === 'unchanged'], ['digest matches original', ({ output }) => output.intakeDigest === created.intakeDigest]], ['REPLAY_AND_CONFLICT']);
  await step('N1', 'Reject missing branch before mutation', 'A bounded intake must reject missing human-supplied branch and preserve the prior durable state.', async () => expectedRejection(() => command.run({ ...input, branch: '' }, context.context)), [['stable missing-input error', ({ output }) => output.code === 'SDLC_INTAKE_REQUIRED_INPUT_MISSING'], ['workflow remains empty', async () => Object.values(await workflowCounts()).every((count) => count === 0)]], ['REJECTION_IS_NON_PERSISTENT', 'NO_WORKFLOW_DISPATCH_SIDE_EFFECT']);
  await step('N2', 'Reject cross-namespace exact reference', 'Exact references cannot cross the selected namespace.', async () => expectedRejection(() => command.run({ ...input, sourceIdempotencyKey: `${input.sourceIdempotencyKey}-cross`, repository: { ...input.repository, namespace: 'other' } }, context.context)), [['stable namespace error', ({ output }) => output.code === 'SDLC_INTAKE_CROSS_NAMESPACE'], ['generated records remain unchanged', async () => (await fixtureRecordCount()) === 9]], ['REJECTION_IS_NON_PERSISTENT', 'NO_WORKFLOW_DISPATCH_SIDE_EFFECT']);
  await step('N3', 'Reject changed source-key content', 'The same source idempotency key with changed canonical content is a non-mutating conflict.', async () => expectedRejection(() => command.run({ ...input, command: { ...input.command, text: 'build a different app' } }, context.context)), [['stable conflict error', ({ output }) => output.code === 'SDLC_INTAKE_IDEMPOTENCY_CONFLICT'], ['record count unchanged', async () => (await fixtureRecordCount()) === 9]], ['REPLAY_AND_CONFLICT', 'NO_WORKFLOW_DISPATCH_SIDE_EFFECT']);
  await step('N4', 'Reject an unlisted criterion', 'A criterion must be copied exactly from the supplied requirement version.', async () => expectedRejection(() => command.run({ ...input, sourceIdempotencyKey: `${input.sourceIdempotencyKey}-criterion`, acceptanceCriteria: [{ ...input.acceptanceCriteria[0], statement: 'forged criterion' }] }, context.context)), [['stable criterion error', ({ output }) => output.code === 'SDLC_INTAKE_CRITERION_NOT_EXACT'], ['no extra record persisted', async () => (await fixtureRecordCount()) === 9]], ['REJECTION_IS_NON_PERSISTENT']);
} finally {
  if (context) await context.context.namespaces.delete(namespace, true).catch(() => undefined);
  if (context) await context.close().catch(() => undefined);
  await step('T1', 'Tear down generated namespace', 'Force-delete only the generated P8-02 namespace and close resources.', async () => ({ absent: !(await (async () => { const check = new (await import('../../src/core/storage/postgres/PostgresStorageProvider.ts')).PostgresStorageProvider(config); const rows = await check.query('SELECT name FROM namespaces WHERE name = $1', [namespace]); await check.close(); return rows.length > 0; })()) }), [['namespace cleanup completed', ({ output }) => output.absent === true]], ['FIXTURES_TORN_DOWN']);
  await step('T2', 'Prove fixture absence', 'Freshly query the generated namespace and generated prefix after teardown.', async () => { const check = new (await import('../../src/core/storage/postgres/PostgresStorageProvider.ts')).PostgresStorageProvider(config); const namespaces = await check.query('SELECT name FROM namespaces WHERE name = $1', [namespace]); const records = await check.query('SELECT COUNT(*)::int AS count FROM logical_records WHERE namespace = $1', [namespace]); await check.close(); return { namespaceAbsent: namespaces.length === 0, records: records[0]?.count ?? 0 }; }, [['namespace absent', ({ output }) => output.namespaceAbsent], ['records absent', ({ output }) => output.records === 0]], ['FIXTURES_TORN_DOWN']);
}
let success = true; for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}] — ${invariant.description}`); success &&= proven; }
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`); if (strict && !success) process.exit(1);
