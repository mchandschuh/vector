#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
/** Strict PostgreSQL/operator audit for the P9-13 durable criterion allocator. */
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { createContext } from '../../src/core/cli/ContextFactory.ts';
import { InMemoryCommandRegistry } from '../../src/core/cli/commandRegistry.ts';
import { runCommandFiles } from '../../src/core/cli/commandFileRunner.ts';
import { InMemoryModuleRegistry } from '../../src/core/modules/moduleRegistry.ts';
import { vdbDomainModule } from '../../modules/sdlc/index.mjs';
import { createAcceptanceCriterionAllocatorCommands } from '../../modules/sdlc/src/AcceptanceCriterionAllocatorCommands.mjs';
import { createInitialAllocatorState } from '../../modules/sdlc/src/AcceptanceCriterionAllocatorService.mjs';

const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `p913_${suffix}`;
const root = fileURLToPath(new URL('../..', import.meta.url));
const config = {
  provider: 'postgresql',
  database: { host: auditDatabase.host, port: Number(auditDatabase.port), database: auditDatabase.database, user: auditDatabase.user, password: auditDatabase.password, ssl: auditDatabase.ssl },
  embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 },
  logging: { level: 'error', format: 'text' },
  modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] },
  resolvedAt: new Date(), cwd: root,
};

const steps = new Map();
const invariants = {
  P9_13_I1: { description: 'Concurrent durable allocations against one allocator state produce unique criterion numbers.', required: ['C1', 'B3'] },
  P9_13_I2: { description: 'A stale CAS loser is bounded, retries only within policy, and never commits a duplicate allocation.', required: ['C1', 'C2', 'C2R'] },
  P9_13_I3: { description: 'Allocator state uses generic immutable records/CAS only and creates no module-private DDL or side-effect records.', required: ['H1', 'B3', 'T2'] },
  P9_13_UC42: { description: 'Concurrent criterion allocation remains unique through the supported public module command.', required: ['C1', 'B3'] },
  P9_13_UC43: { description: 'Allocator writes do not create requirement or relationship side effects; compound mutation remains successor-owned.', required: ['B3', 'N1R', 'C2R'] },
  P9_13_UC06: { description: 'Multiple criteria for one product remain distinct, monotonic, retained, and auditable.', required: ['B1', 'C1', 'B3', 'T2'] },
  P9_13_SCOPE: { description: 'The audit proves only P9-13 durable allocator behavior and does not claim P9-14 mutation, P9-15 correspondence, P7 traceability, readiness, agents, or live providers.', required: ['H1', 'B3', 'T2'] },
};

let storage; let built; let commandFiles;
const [command] = createAcceptanceCriterionAllocatorCommands();
const productA = { namespace, logicalId: `product.a.${suffix}` };
const productB = { namespace, logicalId: `product.b.${suffix}` };

function source() {
  return { moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: join(root, 'modules', 'sdlc'), canonicalSourceLocation: join(root, 'modules', 'sdlc'), entrypoint: 'index.mjs', sourceIntegrity: 'sha256:p9-13-checked-in', apiVersion: 1, verifiedAt: new Date().toISOString(), discovery: 'bootstrap-configured' };
}
function request(productScope, key, statement, maxRetries = 3) {
  return { productScope, statement, sourceIdempotencyKey: key, maxRetries, allocatorState: createInitialAllocatorState(productScope, { maxRetries }) };
}
function safeError(error) { return { code: error?.code, reasonCode: error?.reasonCode, message: error instanceof Error ? error.message : String(error) }; }
async function counts() {
  const query = async (sql, values) => (await storage.query(sql, values))[0]?.count ?? 0;
  return {
    allocatorRecords: await query('SELECT COUNT(*)::int AS count FROM logical_records WHERE namespace = $1 AND logical_type = $2', [namespace, 'criterion-allocator']),
    allocatorVersions: await query('SELECT COUNT(*)::int AS count FROM record_versions WHERE namespace = $1 AND logical_type = $2', [namespace, 'criterion-allocator']),
    requirements: await query('SELECT COUNT(*)::int AS count FROM logical_records WHERE namespace = $1 AND logical_type = $2', [namespace, 'requirement']),
    relationships: await query('SELECT COUNT(*)::int AS count FROM relationships WHERE namespace = $1', [namespace]),
  };
}
function sameCounts(left, right) { return JSON.stringify(left) === JSON.stringify(right); }
async function step(id, title, purpose, operation, assertions, proves = []) {
  let output; let error; let exit = 0;
  try { output = await operation(); } catch (caught) { exit = 1; error = caught; output = safeError(caught); }
  const checks = assertions.map(([label, test]) => { let passed = false; try { passed = Boolean(test({ output, error, exit })); } catch { passed = false; } return { label, passed }; });
  const passed = exit === 0 && checks.every((check) => check.passed);
  steps.set(id, { id, title, passed });
  if (passed) for (const invariant of proves) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id];
  console.log(`\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nExpected exit: 0; actual exit: ${exit}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`);
  console.log(`ASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`);
  checks.forEach((check) => console.log(`ASSERTION ${check.passed ? 'PASS' : 'FAIL'} ${check.label}`));
  return output;
}

async function setup() {
  storage = new PostgresStorageProvider(config);
  await storage.migrate();
  const moduleRegistry = new InMemoryModuleRegistry();
  moduleRegistry.register({ module: vdbDomainModule, source: source() });
  built = createContext({ config, storage, namespace, moduleRegistry, dryRun: false, jsonMode: true });
  await built.context.namespaces.create(namespace, 'P9-13 CAS-backed allocator audit fixture');
  await built.context.moduleInstallations.install({ moduleId: 'sdlc', namespace });
}

async function main() {
  console.log(`Phase 09 P9-13 CAS-backed Allocator State Audit namespace=${namespace} mode=${strict ? 'strict' : 'report'}`);
  console.log('Scope: supported sdlc criterion allocate command, generic immutable allocator records, expected-version CAS, bounded stale recovery, durable history, rejection readback, and teardown absence.');
  console.log('Non-goals: requirement creation/finalization, atomic allocator-plus-requirement mutation (P9-14), criterion correspondence (P9-15), P7 traceability/coverage, readiness, agents, live providers, module-private DDL, sequences, lock tables, and raw transactions.');
  await setup();
  await step('H1', 'Discover the supported durable allocator surface', 'Confirm the actual public module command is closed, command-file capable, and explicitly scoped to generic-record CAS.', async () => ({ name: command.name, supportsCommandFile: command.supportsCommandFile, closed: command.inputSchema.additionalProperties === false, required: command.inputSchema.required, nonGoals: ['p9-14-mutation', 'p9-15-correspondence', 'p7-traceability', 'readiness', 'live-providers'] }), [
    ['exact command name', ({ output }) => output.name === 'sdlc criterion allocate'],
    ['command-file support is enabled', ({ output }) => output.supportsCommandFile === true],
    ['input schema is closed', ({ output }) => output.closed === true],
    ['compatibility request state remains explicit', ({ output }) => output.required.includes('allocatorState')],
  ], ['P9_13_I3', 'P9_13_SCOPE']);

  const first = await step('B1', 'Create the first durable allocator allocation', 'Invoke the supported public command and require one generic allocator record at version one with AC-1 history.', async () => { const result = await command.run(request(productA, `first-${suffix}`, 'The application starts without an error.'), built.context); const record = await built.context.records.get(`criterion-allocator:${namespace}:${productA.logicalId}`, namespace); return { result, record, counts: await counts() }; }, [
    ['created result is durable', ({ output }) => output.result.status === 'created' && output.result.persisted === true && output.result.record.version === 1],
    ['generic allocator logical type is persisted', ({ output }) => output.record.logicalType === 'criterion-allocator' && output.record.recordKind === 'system'],
    ['first criterion and next number are retained', ({ output }) => output.record.payload.allocations.length === 1 && output.record.payload.allocations[0].criterionId === 'AC-1-the-application-starts-without-an-error' && output.record.payload.nextNumber === 2],
  ], ['P9_13_I3', 'P9_13_UC06']);

  const afterFirst = await counts();
  await step('B2', 'Replay through command-file routing', 'Use the supported command-file runner with the exact request and require no successor version.', async () => { commandFiles = await mkdtemp(join(tmpdir(), 'p913-command-')); const file = join(commandFiles, 'replay.json'); await writeFile(file, JSON.stringify({ command: command.name, args: { input: JSON.stringify(request(productA, `first-${suffix}`, 'The application starts without an error.')), namespace } })); const registry = new InMemoryCommandRegistry(); registry.register(command); const result = await runCommandFiles([file], registry, { runtimeContext: built.context, namespace }); return { result: result[0]?.result, counts: await counts() }; }, [
    ['replay is unchanged', ({ output }) => output.result?.status === 'unchanged' && output.result.persisted === true],
    ['replay counts remain unchanged', ({ output }) => sameCounts(output.counts, afterFirst)],
    ['replay preserves AC-1', ({ output }) => output.result?.allocation?.criterionId === 'AC-1-the-application-starts-without-an-error'],
  ], ['P9_13_I3', 'P9_13_UC06', 'P9_13_SCOPE']);

  await step('C1', 'Allocate concurrently against one persisted version', 'Start two public allocations simultaneously and require distinct AC numbers plus successful bounded stale retry.', async () => { const results = await Promise.all([command.run(request(productA, `second-${suffix}`, 'The application stops without an error.'), built.context), command.run(request(productA, `third-${suffix}`, 'The application reports its current state.'), built.context)]); const record = await built.context.records.get(`criterion-allocator:${namespace}:${productA.logicalId}`, namespace); return { results, record }; }, [
    ['both public allocations complete', ({ output }) => output.results.every((result) => result.persisted === true)],
    ['concurrent criterion IDs are distinct', ({ output }) => new Set(output.results.map((result) => result.allocation.criterionId)).size === 2],
    ['durable history retains three allocations', ({ output }) => output.record.payload.allocations.length === 3 && output.record.payload.nextNumber === 4],
    ['allocator reaches version three', ({ output }) => output.record.currentVersion === 3],
  ], ['P9_13_I1', 'P9_13_I2', 'P9_13_UC42', 'P9_13_UC06']);

  await step('B3', 'Read durable state and authority boundaries', 'Inspect the persisted allocator payload and generic lineage state, proving no requirement or non-lineage domain relationship was created.', async () => ({ counts: await counts(), record: await built.context.records.get(`criterion-allocator:${namespace}:${productA.logicalId}`, namespace), relationships: await storage.query('SELECT category, relationship_type FROM relationships WHERE namespace = $1', [namespace]) }), [
    ['allocator payload is durable and auditable', ({ output }) => output.record.payload.allocations.length === 3 && output.record.payload.nextNumber === 4],
    ['no requirement records exist', ({ output }) => output.counts.requirements === 0],
    ['only core immutable-version lineage exists', ({ output }) => output.relationships.every((row) => row.category === 'lineage' && row.relationship_type === 'revisionOf')],
  ], ['P9_13_I1', 'P9_13_I3', 'P9_13_UC42', 'P9_13_UC43', 'P9_13_UC06', 'P9_13_SCOPE']);

  const beforeConflict = await counts();
  await step('N1', 'Reject changed content under one source key', 'Change the statement while retaining the exact source key and require bounded idempotency conflict.', async () => { try { await command.run(request(productA, `first-${suffix}`, 'Changed content.'), built.context); return { unexpectedSuccess: true }; } catch (error) { return { rejection: safeError(error), counts: await counts() }; } }, [
    ['idempotency conflict is bounded', ({ output }) => output.rejection.reasonCode === 'IDEMPOTENCY_CONFLICT'],
    ['rejection leaves durable counts unchanged', ({ output }) => sameCounts(output.counts, beforeConflict)],
  ], ['P9_13_UC43']);
  await step('N1R', 'Read after changed-content rejection', 'Read the allocator record after rejection and require the original three history entries only.', async () => ({ record: await built.context.records.get(`criterion-allocator:${namespace}:${productA.logicalId}`, namespace), counts: await counts() }), [
    ['three committed allocations remain', ({ output }) => output.record.payload.allocations.length === 3 && output.counts.allocatorVersions === 3],
  ], ['P9_13_I3', 'P9_13_UC43']);

  await step('C2', 'Prove bounded stale-CAS exhaustion', 'Create a second product allocator with maxRetries zero and race two public allocations; exactly one stale loser must be bounded without a duplicate.', async () => { await command.run(request(productB, `first-b-${suffix}`, 'The bounded allocator starts.', 0), built.context); const results = await Promise.all([command.run(request(productB, `second-b-${suffix}`, 'The bounded allocator accepts one update.', 0), built.context).then((result) => ({ ok: result })).catch((error) => ({ error: safeError(error) })), command.run(request(productB, `third-b-${suffix}`, 'The bounded allocator rejects one stale update.', 0), built.context).then((result) => ({ ok: result })).catch((error) => ({ error: safeError(error) }))]); const record = await built.context.records.get(`criterion-allocator:${namespace}:${productB.logicalId}`, namespace); return { results, record }; }, [
    ['one allocation succeeds and one stale attempt exhausts', ({ output }) => output.results.filter((result) => result.ok).length === 1 && output.results.filter((result) => result.error?.reasonCode === 'CAS_RETRY_EXHAUSTED').length === 1],
    ['no duplicate committed criterion survives', ({ output }) => output.record.payload.allocations.length === 2 && output.record.payload.nextNumber === 3],
    ['bounded state remains current at version two', ({ output }) => output.record.currentVersion === 2],
  ], ['P9_13_I2', 'P9_13_UC42']);
  await step('C2R', 'Read after stale-CAS exhaustion', 'Require the exhausted loser did not create a requirement, non-lineage domain relationship, or duplicate allocator history row.', async () => ({ counts: await counts(), records: await storage.query('SELECT logical_id, version FROM record_versions WHERE namespace = $1 AND logical_type = $2 ORDER BY logical_id, version', [namespace, 'criterion-allocator']), requirements: await storage.query('SELECT logical_id FROM logical_records WHERE namespace = $1 AND logical_type = $2', [namespace, 'requirement']), relationships: await storage.query('SELECT category, relationship_type FROM relationships WHERE namespace = $1', [namespace]) }), [
    ['allocator versions are only product-a three plus product-b two', ({ output }) => output.records.length === 5],
    ['no requirement side effects', ({ output }) => output.requirements.length === 0],
    ['no non-lineage relationship side effects', ({ output }) => output.relationships.every((row) => row.category === 'lineage' && row.relationship_type === 'revisionOf')],
  ], ['P9_13_I3', 'P9_13_UC43']);
}

async function teardown() {
  if (commandFiles) await rm(commandFiles, { recursive: true, force: true }).catch(() => undefined);
  if (built) await built.context.namespaces.delete(namespace, true).catch(() => undefined);
  if (built) await built.close().catch(() => undefined);
  const check = new PostgresStorageProvider(config);
  try {
    await check.migrate();
    await step('T1', 'Tear down generated allocator fixture', 'Delete only the generated P9-13 namespace and close the context.', async () => ({ namespace }), [['generated namespace identity', ({ output }) => output.namespace.startsWith('p913_')]], ['P9_13_SCOPE']);
    await step('T2', 'Prove generated allocator state is absent', 'Read PostgreSQL after teardown and require namespace, allocator records, versions, requirements, and relationships to be absent.', async () => ({ namespaces: await check.query('SELECT name FROM namespaces WHERE name = $1', [namespace]), records: await check.query('SELECT logical_id FROM logical_records WHERE namespace = $1', [namespace]), versions: await check.query('SELECT record_id FROM record_versions WHERE namespace = $1', [namespace]), requirements: await check.query('SELECT logical_id FROM logical_records WHERE namespace = $1 AND logical_type = $2', [namespace, 'requirement']), relationships: await check.query('SELECT relationship_id FROM relationships WHERE namespace = $1', [namespace]) }), [['all generated state absent', ({ output }) => Object.values(output).every((rows) => rows.length === 0)]], ['P9_13_I3', 'P9_13_UC06', 'P9_13_SCOPE']);
  } finally { await check.close(); }
}

try { await main(); } catch (error) { console.error(`P9-13 audit setup/run failure: ${error instanceof Error ? error.stack : String(error)}`); } finally { try { await teardown(); } catch (error) { console.error(`P9-13 audit teardown failure: ${error instanceof Error ? error.stack : String(error)}`); } }
let success = true;
for (const result of steps.values()) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title}`); success &&= result.passed; }
for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}] — ${invariant.description}`); success &&= proven; }
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);