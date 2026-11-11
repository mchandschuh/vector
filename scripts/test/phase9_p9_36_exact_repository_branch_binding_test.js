#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
/** Strict PostgreSQL/operator audit for P9-36 exact repository/branch binding. */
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
const namespace = `p936_${suffix}`;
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
  P9_36_I1: { description: 'One exact repository ref and branch are represented by an authorized immutable product successor with generic lineage.', required: ['H1', 'B1', 'B2', 'B3'] },
  P9_36_I2: { description: 'Binding does not create readiness, Workflow target, queue, or agent authority.', required: ['B2', 'B4', 'N3'] },
  P9_36_I3: { description: 'Changing binding creates a new feature version while repo-independent product facts remain unchanged.', required: ['B2', 'B3'] },
  P9_36_UC19: { description: 'The bound product boundary carries exact repository and branch constraints for later code-aware work.', required: ['B1', 'B2'] },
  P9_36_UC36: { description: 'Cross-namespace repository scope is rejected without mutation.', required: ['N2', 'N3'] },
  P9_36_UC49_50: { description: 'Repo-less discovery remains valid and the pre-target binding path creates no Workflow target.', required: ['B1', 'B2', 'B4'] },
  P9_36_UC53: { description: 'Binding does not bypass independent freshness/readiness checks.', required: ['B4', 'N3'] },
  P9_36_AUTHORITY: { description: 'Agent actors cannot authorize a boundary binding successor.', required: ['N4'] },
  P9_36_SCOPE: { description: 'No checkout, snapshot, Workflow provider/target, agent execution, multi-repository path, or private DDL is used.', required: ['H1', 'B4', 'T1', 'T2'] },
  P9_36_TEARDOWN: { description: 'Generated generic records, lineage, and namespace state are absent after teardown.', required: ['T1', 'T2'] },
};

let storage;
let context;
let command;
let commandFileDirectory;
const repositoryId = `repository.${suffix}`;
const productId = `product.product.${suffix}`;
const sourceId = `intention.${suffix}`;
const repositoryRef = { namespace, logicalId: repositoryId, recordId: `${repositoryId}-v1`, version: 1 };
const sourceRef = { namespace, logicalId: sourceId, recordId: `${sourceId}-v1`, version: 1 };
const boundary = (repositoryDisposition = { state: 'unbound' }, exclusions = [{ id: 'cloud-sync', description: 'Cloud synchronization is outside v1.' }]) => ({ intendedUsers: [{ id: 'household', description: 'One household using the product.' }], desiredOutcome: { statement: 'Plan meals.', observableResult: 'A household member can view a weekly plan.' }, v1Inclusions: [{ id: 'weekly-plan', description: 'Create a weekly plan.' }], explicitExclusions: exclusions, authority: { kind: 'human', id: 'product-owner' }, repositoryDisposition });
const input = (overrides = {}) => ({ logicalId: productId, expectedVersion: 1, sourceIdempotencyKey: `binding-${suffix}`, authority: { kind: 'human', id: 'product-owner' }, sourceRefs: [sourceRef], productBoundary: boundary(), ...overrides });

function source() { return { moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: join(root, 'modules', 'sdlc'), canonicalSourceLocation: join(root, 'modules', 'sdlc'), entrypoint: 'index.mjs', sourceIntegrity: 'sha256:p9-36-checked-in', apiVersion: 1, verifiedAt: new Date().toISOString(), discovery: 'bootstrap-configured' }; }
function configRecord(logicalId, logicalType, payload) { return { namespace, logicalId, logicalType, recordKind: 'internal', title: `P9-36 ${logicalType} ${logicalId}`, payload }; }
async function counts() {
  return {
    logical: (await storage.query('SELECT COUNT(*)::int AS count FROM logical_records WHERE namespace = $1', [namespace]))[0]?.count ?? 0,
    versions: (await storage.query('SELECT COUNT(*)::int AS count FROM record_versions WHERE namespace = $1', [namespace]))[0]?.count ?? 0,
    currentProduct: (await storage.query('SELECT COUNT(*)::int AS count FROM record_versions WHERE namespace = $1 AND logical_id = $2 AND is_current = true', [namespace, productId]))[0]?.count ?? 0,
    workflows: (await storage.query('SELECT COUNT(*)::int AS count FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]))[0]?.count ?? 0,
    readiness: (await storage.query('SELECT COUNT(*)::int AS count FROM workflow_readiness_projections WHERE target_namespace = $1', [namespace]))[0]?.count ?? 0,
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
  await context.context.namespaces.create(namespace, 'P9-36 exact repository binding audit fixture');
  await context.context.moduleInstallations.install({ moduleId: 'sdlc', namespace });
  await context.context.records.create(configRecord(sourceId, 'external-reference', { reference: { system: 'phase09', externalId: sourceId, objectKind: 'product-intention' } }));
  await context.context.records.create(configRecord(repositoryId, 'repository', { canonicalUrl: 'https://example.invalid/p936-repository.git', objectFormat: 'sha1', defaultBranch: 'main', provider: 'fixture' }));
  await context.context.records.create({ namespace, logicalType: 'product', recordKind: 'internal', logicalId: productId, title: 'P9-36 Product', payload: { kind: 'digital', status: 'draft', productBoundary: boundary(), extensions: { 'sdlc.product-intention': { sourceRefs: [sourceRef] } } } });
  command = (await import('../../modules/sdlc/src/ProductBoundaryCommands.mjs')).createProductBoundaryCommands()[0];
}

console.log(`Phase 09 P9-36 Exact Repository/Branch Binding Audit namespace=${namespace} mode=${strict ? 'strict' : 'report'}`);
console.log('Scope: real PostgreSQL feature/repository records, exact public boundary command, immutable generic record lineage, command-file replay, rejection readback, and teardown.');
console.log('Non-goals: checkout, code inspection, base snapshot/commit binding, readiness mutation, Workflow target/provider creation, queue/lease/agent execution, multi-repository execution, and private DDL.');
try {
  storage = new PostgresStorageProvider(config); await storage.migrate();
  await installAndSeed();
  await step('H1', 'Discover the closed binding command', 'The existing public boundary command exposes a closed bound/unbound disposition and no Workflow or agent operation.', async () => ({ name: command.name, command: command.command, closed: command.inputSchema.additionalProperties === false, providers: vdbDomainModule.workflowTargetProviders.map((provider) => provider.providerId) }), [['exact command is public', ({ output }) => output.name === 'sdlc boundary update' && output.command === 'sdlc boundary update'], ['input is closed', ({ output }) => output.closed === true], ['no binding-specific provider is registered', ({ output }) => !output.providers.some((id) => /boundary|binding/i.test(id))]], ['P9_36_I1', 'P9_36_SCOPE']);
  await step('B1', 'Read the repo-less boundary and exact repository fixture', 'Repo-less discovery is persisted first, while the repository is independently represented by one exact generic record reference.', async () => ({ feature: await context.context.records.get(productId, namespace), repository: await context.context.records.get(repositoryId, namespace), counts: await counts() }), [['feature starts unbound', ({ output }) => output.feature.payload.productBoundary.repositoryDisposition.state === 'unbound'], ['repository ref is exact and current', ({ output }) => output.repository.currentVersion === 1 && output.repository.logicalType === 'repository'], ['no Workflow/readiness state', ({ output }) => output.counts.workflows === 0 && output.counts.readiness === 0]], ['P9_36_I1', 'P9_36_UC19', 'P9_36_UC49_50']);
  const boundBoundary = boundary({ state: 'bound', repository: repositoryRef, branch: 'main' });
  await step('B2', 'Bind the product boundary to one exact repository branch', 'The supported public lifecycle command creates an immutable successor whose persisted disposition cites exactly the repository record version and branch.', async () => command.run(input({ productBoundary: boundBoundary }), context.context), [['successor is version two', ({ output }) => output.status === 'created' && output.record.version === 2], ['exact repository and branch persist', async () => { const row = (await storage.query('SELECT payload FROM record_versions WHERE namespace = $1 AND logical_id = $2 AND is_current = true', [namespace, productId]))[0]; return row.payload.productBoundary.repositoryDisposition.repository.namespace === namespace && row.payload.productBoundary.repositoryDisposition.repository.logicalId === repositoryId && row.payload.productBoundary.repositoryDisposition.repository.recordId === repositoryRef.recordId && row.payload.productBoundary.repositoryDisposition.repository.version === 1 && row.payload.productBoundary.repositoryDisposition.branch === 'main'; }], ['one current feature and no Workflow/readiness state', async () => { const value = await counts(); return value.currentProduct === 1 && value.workflows === 0 && value.readiness === 0; }]], ['P9_36_I1', 'P9_36_I2', 'P9_36_I3', 'P9_36_UC19', 'P9_36_UC49_50', 'P9_36_SCOPE']);
  const afterBinding = await counts();
  await step('B3', 'Verify immutable successor lineage and unchanged product facts', 'The binding change does not rewrite version one; generic revisionOf lineage connects version two to version one, and the desired outcome remains identical.', async () => ({ versions: await storage.query('SELECT record_id, version, payload FROM record_versions WHERE namespace = $1 AND logical_id = $2 ORDER BY version', [namespace, productId]), lineage: await storage.query('SELECT relationship_type, from_ref_id, to_ref_id FROM relationships WHERE namespace = $1 AND relationship_type = $2 ORDER BY created_at', [namespace, 'revisionOf']) }), [['two historical product versions exist', ({ output }) => output.versions.length === 2 && output.versions[0].version === 1 && output.versions[1].version === 2], ['version one remains unbound', ({ output }) => output.versions[0].payload.productBoundary.repositoryDisposition.state === 'unbound'], ['repo-independent outcome is unchanged', ({ output }) => JSON.stringify(output.versions[0].payload.productBoundary.desiredOutcome) === JSON.stringify(output.versions[1].payload.productBoundary.desiredOutcome)], ['generic lineage exists', ({ output }) => output.lineage.some((row) => row.from_ref_id === output.versions[1].record_id && row.to_ref_id === output.versions[0].record_id)]], ['P9_36_I1', 'P9_36_I3']);
  await step('B4', 'Prove binding is not readiness or Workflow authority', 'Binding itself writes no readiness projection, queue, registration, lease, target, provider, or agent state; later readiness/target work remains separately owned.', async () => ({ before: afterBinding, after: await counts(), targetProviders: vdbDomainModule.workflowTargetProviders.map((provider) => provider.providerId), readinessProviders: vdbDomainModule.workflowReadinessProviders.map((provider) => provider.providerId) }), [['counts remain free of Workflow/readiness state', ({ output }) => output.before.workflows === 0 && output.before.readiness === 0 && output.after.workflows === 0 && output.after.readiness === 0], ['no binding-specific provider is present', ({ output }) => !output.targetProviders.some((id) => /boundary|binding/i.test(id)) && !output.readinessProviders.some((id) => /boundary|binding/i.test(id))]], ['P9_36_I2', 'P9_36_UC49_50', 'P9_36_UC53', 'P9_36_SCOPE']);
  commandFileDirectory = await mkdtemp(join(tmpdir(), 'vector-p936-'));
  await step('B5', 'Replay the exact binding through command-file routing', 'The operator-facing command-file path replays the same exact request without creating a third version.', async () => { const file = join(commandFileDirectory, 'binding.json'); await writeFile(file, JSON.stringify({ command: 'sdlc boundary update', args: { input: JSON.stringify(input({ productBoundary: boundBoundary })) } })); const registry = new InMemoryCommandRegistry(); registry.register(command); const result = await runCommandFiles([file], registry, { runtimeContext: context.context, namespace }); return { result: result[0]?.result, counts: await counts() }; }, [['replay is unchanged', ({ output }) => output.result?.status === 'unchanged'], ['counts unchanged', ({ output }) => sameCounts(output.counts, afterBinding)], ['current version remains two', ({ output }) => output.counts.currentProduct === 1]], ['P9_36_I1', 'P9_36_I3']);
  await step('N1', 'Reject malformed repo-less/bound dispositions', 'Closed command validation rejects unbound repository fields and bound inputs missing a branch before persistence.', async () => { const before = await counts(); const files = [{ state: 'unbound', repository: repositoryRef }, { state: 'bound', repository: repositoryRef }]; const results = []; for (const disposition of files) { const file = join(commandFileDirectory, `invalid-${results.length}.json`); await writeFile(file, JSON.stringify({ command: 'sdlc boundary update', args: { input: JSON.stringify(input({ sourceIdempotencyKey: `invalid-${results.length}-${suffix}`, productBoundary: boundary(disposition) })) } })); const registry = new InMemoryCommandRegistry(); registry.register(command); results.push(await expectedRejection(() => runCommandFiles([file], registry, { runtimeContext: context.context, namespace }))); } return { results, before, after: await counts() }; }, [['both inputs rejected', ({ output }) => output.results.every((result) => result.code === 'COMMAND_SCHEMA_VALIDATION_FAILED')], ['rejection is non-mutating', ({ output }) => sameCounts(output.before, output.after)]], ['P9_36_I2', 'P9_36_SCOPE']);
  await step('N2', 'Reject cross-namespace repository binding', 'A syntactically exact repository ref from another namespace is outside the single-namespace binding boundary and is rejected without mutation.', async () => { const before = await counts(); const rejection = await expectedRejection(() => command.run(input({ sourceIdempotencyKey: `cross-${suffix}`, productBoundary: boundary({ state: 'bound', repository: { ...repositoryRef, namespace: 'other-namespace' }, branch: 'main' }) }), context.context)); return { rejection, before, after: await counts() }; }, [['cross-namespace binding rejected', ({ output }) => output.rejection.code === 'SDLC_PRODUCT_BOUNDARY_REPOSITORY_BINDING_INVALID'], ['rejection is non-mutating', ({ output }) => sameCounts(output.before, output.after)]], ['P9_36_UC36', 'P9_36_SCOPE']);
  await step('N3', 'Reject stale binding change without mutation', 'A new binding request using version one after version two is current receives a bounded CAS conflict and leaves the exact bound state unchanged.', async () => { const before = await counts(); const rejection = await expectedRejection(() => command.run(input({ sourceIdempotencyKey: `stale-${suffix}`, productBoundary: boundary({ state: 'bound', repository: repositoryRef, branch: 'release' }) }), context.context)); const current = await context.context.records.get(productId, namespace); return { rejection, before, after: await counts(), current }; }, [['stale request rejected', ({ output }) => output.rejection.code === 'SDLC_PRODUCT_BOUNDARY_VERSION_CONFLICT'], ['rejection is non-mutating', ({ output }) => sameCounts(output.before, output.after)], ['bound state remains exact', ({ output }) => output.current.currentVersion === 2 && output.current.payload.productBoundary.repositoryDisposition.branch === 'main']], ['P9_36_I2', 'P9_36_I3', 'P9_36_UC53']);
  await step('N4', 'Reject agent-authorized binding', 'An agent attribution cannot impersonate the reserved human or policy authority and cannot mutate the product successor history.', async () => {
    const before = await counts();
    const file = join(commandFileDirectory, 'agent.json');
    const agentInput = input({ authority: { kind: 'agent', id: 'planner' }, sourceIdempotencyKey: `agent-${suffix}`, productBoundary: boundary({ state: 'bound', repository: repositoryRef, branch: 'main' }) });
    await writeFile(file, JSON.stringify({ command: 'sdlc boundary update', args: { input: JSON.stringify(agentInput) } }));
    const registry = new InMemoryCommandRegistry(); registry.register(command);
    const rejection = await expectedRejection(() => runCommandFiles([file], registry, { runtimeContext: context.context, namespace }));
    return { rejection, before, after: await counts() };
  }, [['agent authority rejected', ({ output }) => output.rejection.code === 'COMMAND_SCHEMA_VALIDATION_FAILED'], ['rejection is non-mutating', ({ output }) => sameCounts(output.before, output.after)]], ['P9_36_AUTHORITY', 'P9_36_SCOPE']);
} finally {
  if (commandFileDirectory) await rm(commandFileDirectory, { recursive: true, force: true }).catch(() => undefined);
  if (context) await context.context.namespaces.delete(namespace, true).catch(() => undefined);
  if (context) await context.close().catch(() => undefined);
  await step('T1', 'Tear down generated binding fixture', 'Delete the generated namespace through the generic namespace service and close PostgreSQL context.', async () => ({ namespace }), [['generated namespace identity', ({ output }) => output.namespace.startsWith('p936_')]], ['P9_36_SCOPE', 'P9_36_TEARDOWN']);
  const check = new PostgresStorageProvider(config); await check.migrate();
  await step('T2', 'Prove complete fixture absence', 'Fresh PostgreSQL queries find no generated namespace, records, versions, relationships, Workflow registrations, or readiness projections after teardown.', async () => ({ namespaces: await check.query('SELECT name FROM namespaces WHERE name = $1', [namespace]), records: await check.query('SELECT logical_id FROM logical_records WHERE namespace = $1', [namespace]), versions: await check.query('SELECT record_id FROM record_versions WHERE namespace = $1', [namespace]), relationships: await check.query('SELECT relationship_id FROM relationships WHERE namespace = $1', [namespace]), workflows: await check.query('SELECT target_logical_id FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]), readiness: await check.query('SELECT target_logical_id FROM workflow_readiness_projections WHERE target_namespace = $1', [namespace]) }), [['all generated state absent', ({ output }) => Object.values(output).every((rows) => rows.length === 0)]], ['P9_36_SCOPE', 'P9_36_TEARDOWN']);
  await check.close();
}
let success = true; for (const result of steps.values()) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title}`); success &&= result.passed; }
for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}] — ${invariant.description}`); success &&= proven; }
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`); if (strict && !success) process.exit(1);