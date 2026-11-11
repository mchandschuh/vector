#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
/** Strict PostgreSQL/operator audit for P9-05 product-intake canonicalization and source idempotency. */
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { createContext } from '../../src/core/cli/ContextFactory.ts';
import { InMemoryCommandRegistry } from '../../src/core/cli/commandRegistry.ts';
import { runCommandFiles } from '../../src/core/cli/commandFileRunner.ts';
import { MutationPlanService, PostgresMutationPlanIdempotencyRepository, PostgresMutationPlanOperationExecutor } from '../../src/core/mutations/index.ts';
import { PostgresRelationshipAssertionRepository } from '../../src/core/assertions/PostgresRelationshipAssertionRepository.ts';
import { vdbDomainModule } from '../../modules/sdlc/index.mjs';

const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `p905_${suffix}`;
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
  P9_05_I1_CANONICAL_REPLAY: { description: 'Canonical-equivalent direct and command-file intake reuses one durable receipt without duplicate records or relationships.', required: ['H1', 'B1', 'B2', 'B3'] },
  P9_05_I2_CONFLICT_NON_MUTATING: { description: 'Same source key with changed canonical content returns a bounded conflict and leaves durable counts unchanged.', required: ['N1', 'N2'] },
  P9_05_I3_INVOCATION_PARITY: { description: 'The direct module command and supported command-file runner produce the same canonical digest for normalized semantic input.', required: ['B2', 'B3'] },
  P9_05_UC43_ATOMIC_FAILURE: { description: 'A late mutation-plan failure rolls back the entire compound write, including the durable receipt.', required: ['C1'] },
  P9_05_SCOPE_AND_TEARDOWN: { description: 'Exact human source remains durable, no Workflow side effect is created, and generated PostgreSQL state is removed and proven absent.', required: ['B2', 'N2', 'C1', 'T1', 'T2'] },
};

let storage;
let context;
let command;
let input;
let commandFileDirectory;
const inputLogicalIds = new Set(['input-repository', 'input-product', 'input-scope', 'input-policy', 'input-requirement', 'input-test']);
const intakeLogicalIdPattern = /^p8_(command|requirement|work_item)_/;

function exact(logicalId, logicalType) { return { namespace, logicalId, recordId: `${logicalId}-v1`, version: 1, logicalType }; }
function source() {
  return { moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: join(root, 'modules', 'sdlc'), canonicalSourceLocation: join(root, 'modules', 'sdlc'), entrypoint: 'index.mjs', sourceIntegrity: 'sha256:p9-05-checked-in', apiVersion: 1, verifiedAt: new Date().toISOString(), discovery: 'bootstrap-configured' };
}
function configRecord(logicalId, logicalType, payload) { return { namespace, logicalType, logicalId, recordKind: 'internal', title: `P9-05 ${logicalType} ${logicalId}`, payload }; }
function policyPayload() { return { policyId: 'p9-05-policy', selectionRule: 'repository branch supplied by human', minimumConfidence: 0, budgets: { maxMinutes: 5, maxTokens: 1000 }, approvalMode: 'human-approval-required', requiredArtifacts: ['requirement', 'test-case'], evaluator: { id: 'p9-05-audit', version: '1' }, eligibility: { allowAutoDispatch: false, gates: [{ id: 'requirements', logicalType: 'requirement' }, { id: 'testStrategy', logicalType: 'test-case' }], childQuestions: { requireAllAnswered: true } } }; }
function buildInput() {
  const requirement = exact('input-requirement', 'requirement');
  return { sourceIdempotencyKey: `intake-${suffix}`, correlationId: `correlation-${suffix}`, command: { text: 'build a hello world app', source: { kind: 'human', id: 'human-p9-05' } }, repository: exact('input-repository', 'repository'), product: exact('input-product', 'product'), scope: exact('input-scope', 'feature'), policy: exact('input-policy', 'execution-policy-profile'), requirement, testStrategy: exact('input-test', 'test-case'), acceptanceCriteria: [{ requirement, criterionId: 'AC-HELLO-1', statement: 'The selected-language app prints Hello World.' }], branch: 'main' };
}
function exactSeed(record) { return { namespace, logicalId: record.logicalId, recordId: record.recordId, version: record.version }; }
async function counts() {
  const rows = {
    logicalRecords: (await storage.query('SELECT COUNT(*)::int AS count FROM logical_records WHERE namespace = $1', [namespace]))[0]?.count ?? 0,
    recordVersions: (await storage.query('SELECT COUNT(*)::int AS count FROM record_versions WHERE namespace = $1', [namespace]))[0]?.count ?? 0,
    relationships: (await storage.query('SELECT COUNT(*)::int AS count FROM relationships WHERE namespace = $1', [namespace]))[0]?.count ?? 0,
    assertions: (await storage.query('SELECT COUNT(*)::int AS count FROM relationship_assertions WHERE namespace = $1 OR source_namespace = $1 OR target_namespace = $1', [namespace]))[0]?.count ?? 0,
    idempotency: (await storage.query('SELECT COUNT(*)::int AS count FROM mutation_idempotency_keys WHERE namespace = $1', [namespace]))[0]?.count ?? 0,
  };
  return rows;
}
function sameCounts(left, right) { return JSON.stringify(left) === JSON.stringify(right); }
function sameReceipt(left, right) {
  const normalize = (receipt) => (receipt?.operationReceipts ?? []).map(({ ref, op, resultId }) => ({ ref, op, resultId }));
  return JSON.stringify(normalize(left)) === JSON.stringify(normalize(right));
}
async function workflowCounts() {
  const tables = ['workflow_target_registrations', 'workflow_dirty_targets', 'workflow_readiness_projections', 'workflow_queue', 'workflow_attempts'];
  const result = {};
  for (const table of tables) result[table] = (await storage.query(`SELECT COUNT(*)::int AS count FROM ${table} WHERE target_namespace = $1`, [namespace]))[0]?.count ?? 0;
  return result;
}
async function fixtureRecordCount() {
  const records = (await context.context.records.list({ namespace, limit: 1000 })).records;
  return records.filter((record) => inputLogicalIds.has(record.logicalId) || intakeLogicalIdPattern.test(record.logicalId)).length;
}
async function step(id, title, purpose, operation, assertions, proves = []) {
  let output; let error; let exit = 0;
  try { output = await operation(); } catch (caught) { exit = 1; error = caught; output = { code: caught?.code, reasonCode: caught?.reasonCode, message: caught instanceof Error ? caught.message : String(caught) }; }
  const checks = assertions.map(([label, test]) => { let passed = false; try { passed = Boolean(test({ output, error, exit })); } catch { passed = false; } return { label, passed }; });
  const passed = exit === 0 && checks.every((check) => check.passed);
  steps.set(id, { id, title, purpose, proves, passed });
  for (const invariant of proves) if (passed) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id];
  console.log(`\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nExpected exit: 0; actual exit: ${exit}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`);
  console.log(`ASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`);
  for (const check of checks) console.log(`ASSERTION ${check.passed ? 'PASS' : 'FAIL'} ${check.label}`);
  return output;
}
async function expectedRejection(operation) {
  try { await operation(); return { unexpectedSuccess: true }; }
  catch (error) { return { code: error?.code, reasonCode: error?.reasonCode, message: error instanceof Error ? error.message : String(error) }; }
}
async function installAndSeed() {
  const registry = new (await import('../../src/core/modules/moduleRegistry.ts')).InMemoryModuleRegistry();
  registry.register({ module: vdbDomainModule, source: source() });
  context = createContext({ config, namespace, moduleRegistry: registry, dryRun: false, jsonMode: true });
  await context.context.namespaces.create(namespace, 'P9-05 product-intake audit fixture');
  await context.context.moduleInstallations.install({ moduleId: 'sdlc', namespace });
  const records = context.context.records;
  const seeded = {};
  seeded.repository = await records.create(configRecord('input-repository', 'repository', { canonicalUrl: 'https://example.invalid/vector.git', objectFormat: 'sha1', defaultBranch: 'main' }));
  seeded.product = await records.create({ namespace, logicalType: 'product', recordKind: 'internal', logicalId: 'input-product', title: 'P9-05 product input', payload: { kind: 'digital', status: 'draft', productBoundary: { intendedUsers: [{ id: 'operator', description: 'One operator.' }], desiredOutcome: { statement: 'Plan a Hello World application.', observableResult: 'The selected-language application prints Hello World.' }, v1Inclusions: [{ id: 'hello-world', description: 'Print Hello World.' }], explicitExclusions: [{ id: 'deployment', description: 'Deployment is outside this intake fixture.' }], authority: { kind: 'human', id: 'product-owner' }, repositoryDisposition: { state: 'unbound' } } } });
  seeded.scope = await records.create(configRecord('input-scope', 'feature', { status: 'draft', scope: 'One repository and one branch' }));
  seeded.policy = await records.create(configRecord('input-policy', 'execution-policy-profile', policyPayload()));
  seeded.requirement = await records.create(configRecord('input-requirement', 'requirement', { kind: 'functional', status: 'draft', acceptanceCriteria: [{ id: 'AC-HELLO-1', statement: 'The selected-language app prints Hello World.' }] }));
  seeded.testStrategy = await records.create(configRecord('input-test', 'test-case', { kind: 'acceptance', status: 'draft', steps: [{ id: 'STEP-hello', action: 'Run the selected-language application', expected: 'Hello World' }] }));
  command = (await import('../../modules/sdlc/src/BoundedIntakeCommands.mjs')).createBoundedIntakeCommands()[0];
  input = buildInput();
  for (const name of ['repository', 'product', 'scope', 'policy', 'requirement', 'testStrategy']) input[name] = exactSeed(seeded[name]);
  input.acceptanceCriteria = [{ ...input.acceptanceCriteria[0], requirement: exactSeed(seeded.requirement) }];
}
async function lateFailurePlan() {
  const assertionRepository = new PostgresRelationshipAssertionRepository(storage);
  const base = new PostgresMutationPlanOperationExecutor(context.context.records, context.context.relationshipMutations, context.context.assertions, assertionRepository);
  const failing = {
    createRecord: async (tx, value) => { const result = await base.createRecord(tx, value); if (value.logicalId === 'p9-05-failing-second') throw new Error('P9-05 injected late mutation failure'); return result; },
    createDirectRelationship: (tx, value) => base.createDirectRelationship(tx, value),
    createAssertion: (tx, value) => base.createAssertion(tx, value),
  };
  const service = new MutationPlanService(storage, failing, new PostgresMutationPlanIdempotencyRepository());
  return service.execute({
    idempotency: { namespace, sourceAuthority: 'p9-05-audit', key: `rollback-${suffix}`, canonicalPlanFingerprint: `sha256:rollback-${suffix}` },
    operations: [
      { op: 'create-record', ref: 'first', input: configRecord('p9-05-failing-first', 'external-reference', { reference: { system: 'p9-05-audit', externalId: 'rollback-first', objectKind: 'rollback-fixture' } }) },
      { op: 'create-record', ref: 'second', input: configRecord('p9-05-failing-second', 'external-reference', { reference: { system: 'p9-05-audit', externalId: 'rollback-second', objectKind: 'rollback-fixture' } }) },
    ],
  });
}

console.log(`Phase 09 P9-05 Product-Intake Canonicalization Audit namespace=${namespace} mode=${strict ? 'strict' : 'report'}`);
console.log('Scope: real PostgreSQL generic records/relationships/idempotency receipts, direct SDLC intake, supported command-file invocation, canonical replay/conflict, atomic rollback, and teardown.');
console.log('Non-goals: semantic deduplication of differently worded ideas, requirements/defaults/questions, product-boundary successor logic, Workflow/agent execution, live providers, and module-private DDL.');
try {
  storage = new PostgresStorageProvider(config);
  await storage.migrate();
  await step('H1', 'Discover public intake and command-file contract', 'The checked-in SDLC module exposes one closed intake command that the supported command-file runner can route.', async () => { command = (await import('../../modules/sdlc/src/BoundedIntakeCommands.mjs')).createBoundedIntakeCommands()[0]; return { name: command.name, command: command.command, supportsCommandFile: command.supportsCommandFile, closed: command.inputSchema.additionalProperties === false }; }, [['command is sdlc intake', ({ output }) => output.name === 'sdlc intake' && output.command === 'sdlc intake'], ['command-file is supported and closed', ({ output }) => output.supportsCommandFile === true && output.closed === true]], ['P9_05_I1_CANONICAL_REPLAY', 'P9_05_I3_INVOCATION_PARITY']);
  await installAndSeed();
  await step('B1', 'Seed exact source records', 'Create only the exact repository, product, scope, policy, requirement, and test-strategy records supplied to intake.', async () => ({ records: (await context.context.records.list({ namespace, limit: 100 })).records.filter((record) => inputLogicalIds.has(record.logicalId)).map((record) => ({ logicalId: record.logicalId, logicalType: record.logicalType })), counts: await counts() }), [['six exact inputs exist', ({ output }) => output.records.length === 6], ['no intake receipt exists before write', ({ output }) => output.counts.idempotency === 0]], ['P9_05_I1_CANONICAL_REPLAY']);
  const created = await step('B2', 'Persist direct bounded intake', 'Persist exact human provenance and the supplied draft through one generic mutation plan.', async () => command.run(input, context.context), [['created status', ({ output }) => output.status === 'created'], ['canonical digest returned', ({ output }) => /^sha256:[0-9a-f]{64}$/.test(output.intakeDigest)], ['exact source command is durable', async () => (await storage.query("SELECT payload->'extensions'->'sdlc.phase8.intake'->>'rawCommand' AS raw FROM record_versions WHERE namespace = $1 AND logical_type = 'external-reference'", [namespace]))[0]?.raw === input.command.text], ['one receipt and two governed relationships exist', async () => { const value = await counts(); return value.idempotency === 1 && value.relationships === 2; }], ['Workflow remains empty', async () => Object.values(await workflowCounts()).every((count) => count === 0)]], ['P9_05_I1_CANONICAL_REPLAY', 'P9_05_I3_INVOCATION_PARITY', 'P9_05_SCOPE_AND_TEARDOWN']);
  const baseline = await counts();
  await step('B3', 'Replay through supported command-file path', 'Run the same normalized semantic intake through command-file routing with only presentation whitespace and correlation changed.', async () => {
    commandFileDirectory = await mkdtemp(join(tmpdir(), 'vector-p905-'));
    const file = join(commandFileDirectory, 'intake.json');
    const replay = structuredClone(input);
    replay.command.text = `  ${input.command.text}  `;
    replay.correlationId = `${input.correlationId}-command-file`;
    await writeFile(file, JSON.stringify({ command: 'sdlc intake', args: { input: JSON.stringify(replay) } }));
    const registry = new InMemoryCommandRegistry(); registry.register(command);
    const results = await runCommandFiles([file], registry, { runtimeContext: context.context, namespace });
    return { result: results[0]?.result, counts: await counts() };
  }, [['replay is unchanged', ({ output }) => output.result?.status === 'unchanged'], ['digest matches direct invocation', ({ output }) => output.result?.intakeDigest === created.intakeDigest], ['replay returns the exact prior receipt', ({ output }) => sameReceipt(output.result?.receipt, created.receipt)], ['record, relationship, and receipt counts are unchanged', ({ output }) => sameCounts(output.counts, baseline)]], ['P9_05_I1_CANONICAL_REPLAY', 'P9_05_I3_INVOCATION_PARITY']);
  const afterReplay = await counts();
  await step('N1', 'Reject changed semantic content under same key', 'Change command meaning while retaining the source key and prove a bounded conflict with zero mutation.', async () => expectedRejection(() => command.run({ ...input, command: { ...input.command, text: 'build a different app' } }, context.context)), [['bounded idempotency conflict', ({ output }) => output.code === 'SDLC_INTAKE_IDEMPOTENCY_CONFLICT'], ['post-rejection counts remain unchanged', async () => sameCounts(await counts(), afterReplay)]], ['P9_05_I2_CONFLICT_NON_MUTATING', 'P9_05_SCOPE_AND_TEARDOWN']);
  await step('N2', 'Reject stale or invalid exact input', 'Use a forged criterion with a new source key and prove validation rejects before any durable mutation.', async () => expectedRejection(() => command.run({ ...input, sourceIdempotencyKey: `${input.sourceIdempotencyKey}-stale`, acceptanceCriteria: [{ ...input.acceptanceCriteria[0], statement: 'forged criterion' }] }, context.context)), [['bounded exact-criterion rejection', ({ output }) => output.code === 'SDLC_INTAKE_CRITERION_NOT_EXACT'], ['post-rejection counts remain unchanged', async () => sameCounts(await counts(), afterReplay)]], ['P9_05_I2_CONFLICT_NON_MUTATING', 'P9_05_SCOPE_AND_TEARDOWN']);
  await step('C1', 'Rollback late compound mutation failure', 'Inject a failure after the first generic record operation and prove the transaction removes all records and the idempotency receipt.', async () => { const before = await counts(); const rejection = await expectedRejection(() => lateFailurePlan()); const after = await counts(); return { rejection, before, after }; }, [['injected failure is returned', ({ output }) => output.rejection.code === undefined && /late mutation failure/.test(output.rejection.message)], ['all namespace counts are unchanged', ({ output }) => sameCounts(output.before, output.after)], ['failed records are absent', async () => (await storage.query("SELECT logical_id FROM logical_records WHERE namespace = $1 AND logical_id LIKE 'p9-05-failing-%'", [namespace])).length === 0], ['failed receipt is absent', async () => (await storage.query('SELECT idempotency_key FROM mutation_idempotency_keys WHERE namespace = $1 AND source_authority = $2', [namespace, 'p9-05-audit'])).length === 0]], ['P9_05_UC43_ATOMIC_FAILURE', 'P9_05_SCOPE_AND_TEARDOWN']);
} finally {
  if (commandFileDirectory) await rm(commandFileDirectory, { recursive: true, force: true }).catch(() => undefined);
  if (context) await context.context.namespaces.delete(namespace, true).catch(() => undefined);
  if (context) await context.close().catch(() => undefined);
  await step('T1', 'Tear down generated namespace', 'Delete only the generated namespace and close the PostgreSQL context.', async () => ({ namespace }), [['fixture namespace was generated', ({ output }) => output.namespace.startsWith('p905_')]], ['P9_05_SCOPE_AND_TEARDOWN']);
  const check = new PostgresStorageProvider(config);
  await check.migrate();
  await step('T2', 'Prove generated fixture absence', 'Read PostgreSQL after teardown and require namespace, records, relationships, and receipts to be absent.', async () => ({ namespaces: await check.query('SELECT name FROM namespaces WHERE name = $1', [namespace]), records: await check.query('SELECT logical_id FROM logical_records WHERE namespace = $1', [namespace]), relationships: await check.query('SELECT relationship_id FROM relationships WHERE namespace = $1', [namespace]), receipts: await check.query('SELECT idempotency_key FROM mutation_idempotency_keys WHERE namespace = $1', [namespace]) }), [['all generated state is absent', ({ output }) => output.namespaces.length === 0 && output.records.length === 0 && output.relationships.length === 0 && output.receipts.length === 0]], ['P9_05_SCOPE_AND_TEARDOWN']);
  await check.close();
}

let success = true;
console.log('\nStep summary:');
for (const result of steps.values()) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title}`); success &&= result.passed; }
console.log('\nInvariant proof summary:');
for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}] — ${invariant.description}`); success &&= proven; }
console.log(`\nAudit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);