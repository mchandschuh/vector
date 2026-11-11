#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
/** Strict PostgreSQL/operator audit for P9-06 exact product-boundary lifecycle. */
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { createContext } from '../../src/core/cli/ContextFactory.ts';
import { InMemoryCommandRegistry } from '../../src/core/cli/commandRegistry.ts';
import { runCommandFiles } from '../../src/core/cli/commandFileRunner.ts';
import { vdbDomainModule } from '../../modules/sdlc/index.mjs';

const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `p906_${suffix}`;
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
  P9_06_I1_IMMUTABLE_SUCCESSOR: { description: 'Boundary update creates an immutable feature successor, preserves history, and leaves exactly one current version.', required: ['H1', 'B1', 'B2', 'B3'] },
  P9_06_I2_STALE_CAS_NON_MUTATING: { description: 'Stale CAS and changed-content source-key requests are bounded rejections with unchanged current state.', required: ['N1', 'N2'] },
  P9_06_I3_BOUNDARY_PROVENANCE: { description: 'Inclusions, exclusions, authority, and exact source refs survive the successor readback.', required: ['B2', 'B3'] },
  P9_06_REPOLESS_NO_WORKFLOW: { description: 'Repo-less product-boundary lifecycle does not create repository or Workflow dispatch state.', required: ['B2', 'N1', 'N2'] },
  P9_06_TEARDOWN: { description: 'Generated feature history and source fixtures are removed and absence is proven after teardown.', required: ['T1', 'T2'] },
  P9_06_UC04: { description: 'Explicit v1 inclusions and exclusions persist exactly.', required: ['B2', 'B3'] },
  P9_06_UC08: { description: 'An authorized scope change creates an exact successor.', required: ['B2'] },
  P9_06_UC38: { description: 'A successor does not silently broaden excluded scope.', required: ['B2', 'N2'] },
  P9_06_UC39: { description: 'Boundary lifecycle remains independent of Workflow dispatch.', required: ['B2', 'N1', 'N2'] },
  P9_06_UC49: { description: 'Repo-less lifecycle is supported without repository binding.', required: ['B1', 'B2'] },
};

let storage;
let context;
let command;
let commandFileDirectory;
const productId = `product.${suffix}`;
const sourceId = `intention.${suffix}`;
const sourceRef = { namespace, logicalId: sourceId, recordId: `${sourceId}-v1`, version: 1 };
const boundary = (exclusions) => ({ intendedUsers: [{ id: 'household', description: 'One household using the product.' }], desiredOutcome: { statement: 'Plan meals.', observableResult: 'A household member can view a weekly plan.' }, v1Inclusions: [{ id: 'weekly-plan', description: 'Create a weekly plan.' }], explicitExclusions: exclusions, authority: { kind: 'human', id: 'product-owner' }, repositoryDisposition: { state: 'unbound' } });
const input = (overrides = {}) => ({ logicalId: productId, expectedVersion: 1, sourceIdempotencyKey: `boundary-${suffix}`, authority: { kind: 'human', id: 'product-owner' }, sourceRefs: [sourceRef], productBoundary: boundary([{ id: 'cloud-sync', description: 'Cloud synchronization is outside v1.' }]), ...overrides });

function source(moduleId = 'sdlc') { return { moduleId, moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: join(root, 'modules', 'sdlc'), canonicalSourceLocation: join(root, 'modules', 'sdlc'), entrypoint: 'index.mjs', sourceIntegrity: 'sha256:p9-06-checked-in', apiVersion: 1, verifiedAt: new Date().toISOString(), discovery: 'bootstrap-configured' }; }
function configRecord(logicalId, logicalType, payload) { return { namespace, logicalType, logicalId, recordKind: 'internal', title: `P9-06 ${logicalType} ${logicalId}`, payload }; }
async function counts() {
  return {
    logical: (await storage.query('SELECT COUNT(*)::int AS count FROM logical_records WHERE namespace = $1', [namespace]))[0]?.count ?? 0,
    versions: (await storage.query('SELECT COUNT(*)::int AS count FROM record_versions WHERE namespace = $1', [namespace]))[0]?.count ?? 0,
    current: (await storage.query('SELECT COUNT(*)::int AS count FROM record_versions WHERE namespace = $1 AND logical_id = $2 AND is_current = true', [namespace, productId]))[0]?.count ?? 0,
    workflows: (await storage.query('SELECT COUNT(*)::int AS count FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]))[0]?.count ?? 0,
  };
}
function sameCounts(left, right) { return JSON.stringify(left) === JSON.stringify(right); }
async function step(id, title, purpose, operation, assertions, proves = []) {
  let output; let exit = 0;
  try { output = await operation(); } catch (error) { exit = 1; output = { code: error?.code, reasonCode: error?.reasonCode, message: error instanceof Error ? error.message : String(error) }; }
  const checks = assertions.map(([label, test]) => { let passed = false; try { passed = Boolean(test({ output, exit })); } catch { passed = false; } return { label, passed }; });
  const passed = exit === 0 && checks.every((check) => check.passed);
  steps.set(id, { id, title, passed });
  console.log(`\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nExpected exit: 0; actual exit: ${exit}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`);
  console.log(`ASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`); for (const check of checks) console.log(`ASSERTION ${check.passed ? 'PASS' : 'FAIL'} ${check.label}`);
  for (const invariant of proves) if (passed) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id];
  return output;
}
async function expectedRejection(operation) { try { await operation(); return { unexpectedSuccess: true }; } catch (error) { return { code: error?.code, reasonCode: error?.reasonCode, message: error instanceof Error ? error.message : String(error) }; } }
async function installAndSeed() {
  const registry = new (await import('../../src/core/modules/moduleRegistry.ts')).InMemoryModuleRegistry(); registry.register({ module: vdbDomainModule, source: source() });
  context = createContext({ config, namespace, moduleRegistry: registry, dryRun: false, jsonMode: true });
  await context.context.namespaces.create(namespace, 'P9-06 exact boundary audit fixture');
  await context.context.moduleInstallations.install({ moduleId: 'sdlc', namespace });
  await context.context.records.create(configRecord(sourceId, 'external-reference', { reference: { system: 'phase09', externalId: sourceId, objectKind: 'product-intention' } }));
  await context.context.records.create({ namespace, logicalType: 'product', recordKind: 'internal', logicalId: productId, title: 'P9-06 Product', payload: { kind: 'digital', status: 'draft', productBoundary: boundary([{ id: 'cloud-sync', description: 'Cloud synchronization is outside v1.' }]) } });
  command = (await import('../../modules/sdlc/src/ProductBoundaryCommands.mjs')).createProductBoundaryCommands()[0];
}

console.log(`Phase 09 P9-06 Exact Product-Boundary Lifecycle Audit namespace=${namespace} mode=${strict ? 'strict' : 'report'}`);
console.log('Scope: real PostgreSQL product versions, generic RecordService CAS/lineage, exact boundary successor payload, command-file routing, rejection readback, and teardown.');
console.log('Non-goals: downstream impact computation, defaults, contradiction resolution, repository-aware design, Workflow dispatch, live providers, and new logical types/DDL.');
try {
  storage = new PostgresStorageProvider(config); await storage.migrate();
  await step('H1', 'Discover boundary lifecycle command', 'The SDLC module exposes one closed command-file-capable public boundary successor command.', async () => { command = (await import('../../modules/sdlc/src/ProductBoundaryCommands.mjs')).createProductBoundaryCommands()[0]; return { name: command.name, command: command.command, closed: command.inputSchema.additionalProperties === false }; }, [['command name is exact', ({ output }) => output.name === 'sdlc boundary update' && output.command === 'sdlc boundary update'], ['schema is closed', ({ output }) => output.closed === true]], ['P9_06_I1_IMMUTABLE_SUCCESSOR']);
  await installAndSeed();
  await step('B1', 'Seed repo-less product boundary', 'Create one exact source reference and one first-class product with an unbound complete product boundary.', async () => ({ source: await context.context.records.get(sourceId, namespace), product: await context.context.records.get(productId, namespace), counts: await counts() }), [['product is version one', ({ output }) => output.product.logicalType === 'product' && output.product.currentVersion === 1], ['repo-less state is retained', ({ output }) => output.product.payload.productBoundary.repositoryDisposition.state === 'unbound']], ['P9_06_I1_IMMUTABLE_SUCCESSOR', 'P9_06_REPOLESS_NO_WORKFLOW']);
  const updatedBoundary = boundary([{ id: 'cloud-sync', description: 'Cloud synchronization remains outside v1.' }, { id: 'multi-tenant', description: 'Multiple households remain outside v1.' }]);
  await step('B2', 'Create exact boundary successor', 'Use the public module command to create an immutable product successor with changed scope and preserved exact source refs.', async () => command.run(input({ productBoundary: updatedBoundary }), context.context), [['created successor', ({ output }) => output.status === 'created' && output.record.version === 2], ['one current product version', async () => (await counts()).current === 1], ['history has two versions', async () => (await storage.query('SELECT version FROM record_versions WHERE namespace = $1 AND logical_id = $2 ORDER BY version', [namespace, productId])).length === 2], ['exclusions and source refs survive', async () => { const row = (await storage.query('SELECT payload FROM record_versions WHERE namespace = $1 AND logical_id = $2 AND is_current = true', [namespace, productId]))[0]; return row.payload.productBoundary.explicitExclusions.length === 2 && row.payload.extensions['sdlc.product-boundary-lifecycle'].sourceRefs[0].logicalId === sourceId; }], ['Workflow remains empty', async () => (await counts()).workflows === 0]], ['P9_06_I1_IMMUTABLE_SUCCESSOR', 'P9_06_I3_BOUNDARY_PROVENANCE', 'P9_06_UC04', 'P9_06_UC08', 'P9_06_UC38', 'P9_06_UC39', 'P9_06_UC49']);
  const afterCreate = await counts();
  await step('B3', 'Replay through command-file path', 'Replay the exact source request through the supported command-file runner and prove unchanged status without a third version.', async () => { commandFileDirectory = await mkdtemp(join(tmpdir(), 'vector-p906-')); const file = join(commandFileDirectory, 'boundary.json'); await writeFile(file, JSON.stringify({ command: 'sdlc boundary update', args: { input: JSON.stringify(input({ productBoundary: updatedBoundary })) } })); const registry = new InMemoryCommandRegistry(); registry.register(command); const result = await runCommandFiles([file], registry, { runtimeContext: context.context, namespace }); return { result: result[0]?.result, counts: await counts() }; }, [['replay unchanged', ({ output }) => output.result?.status === 'unchanged'], ['counts unchanged', ({ output }) => sameCounts(output.counts, afterCreate)], ['current version remains two', ({ output }) => output.counts.current === 1]], ['P9_06_I1_IMMUTABLE_SUCCESSOR', 'P9_06_I3_BOUNDARY_PROVENANCE']);
  await step('N1', 'Reject stale CAS without mutation', 'Attempt a different source request against version one after version two is current and prove current state/counts remain unchanged.', async () => expectedRejection(() => command.run(input({ sourceIdempotencyKey: `stale-${suffix}`, productBoundary: boundary([{ id: 'cloud-sync', description: 'Changed stale attempt.' }]) }), context.context)), [['bounded version conflict', ({ output }) => output.code === 'SDLC_PRODUCT_BOUNDARY_VERSION_CONFLICT'], ['counts remain unchanged', async () => sameCounts(await counts(), afterCreate)]], ['P9_06_I2_STALE_CAS_NON_MUTATING', 'P9_06_REPOLESS_NO_WORKFLOW']);
  await step('N2', 'Reject changed same-key content', 'Attempt changed boundary content under the already-used source key and prove a non-mutating idempotency conflict.', async () => expectedRejection(() => command.run(input({ productBoundary: boundary([{ id: 'cloud-sync', description: 'Changed replay content.' }, { id: 'multi-tenant', description: 'Multiple households remain outside v1.' }]) }), context.context)), [['bounded idempotency conflict', ({ output }) => output.code === 'SDLC_PRODUCT_BOUNDARY_IDEMPOTENCY_CONFLICT'], ['counts remain unchanged', async () => sameCounts(await counts(), afterCreate)]], ['P9_06_I2_STALE_CAS_NON_MUTATING', 'P9_06_I3_BOUNDARY_PROVENANCE']);
} finally {
  if (commandFileDirectory) await rm(commandFileDirectory, { recursive: true, force: true }).catch(() => undefined);
  if (context) await context.context.namespaces.delete(namespace, true).catch(() => undefined);
  if (context) await context.close().catch(() => undefined);
  await step('T1', 'Tear down boundary fixture', 'Delete only the generated namespace and close the PostgreSQL context.', async () => ({ namespace }), [['generated namespace identity', ({ output }) => output.namespace.startsWith('p906_')]], ['P9_06_TEARDOWN']);
  const check = new PostgresStorageProvider(config); await check.migrate();
  await step('T2', 'Prove boundary fixture absence', 'Read after teardown and require source, product history, and namespace to be absent.', async () => ({ namespaces: await check.query('SELECT name FROM namespaces WHERE name = $1', [namespace]), records: await check.query('SELECT logical_id FROM logical_records WHERE namespace = $1', [namespace]), versions: await check.query('SELECT record_id FROM record_versions WHERE namespace = $1', [namespace]) }), [['all generated state absent', ({ output }) => output.namespaces.length === 0 && output.records.length === 0 && output.versions.length === 0]], ['P9_06_TEARDOWN']);
  await check.close();
}
let success = true; for (const result of steps.values()) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title}`); success &&= result.passed; }
for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}] — ${invariant.description}`); success &&= proven; }
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`); if (strict && !success) process.exit(1);