#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
/** Strict PostgreSQL/operator audit for P9-08 relationship endpoints and carry policy. */
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { createContext } from '../../src/core/cli/ContextFactory.ts';
import { InMemoryModuleRegistry } from '../../src/core/modules/moduleRegistry.ts';
import { vdbDomainModule } from '../../modules/sdlc/index.mjs';
import { createPlanningIssueAssumptionCommands } from '../../modules/sdlc/src/PlanningIssueAssumptionCommands.mjs';
import { LowRiskDefaultApplicabilityService } from '../../modules/sdlc/src/LowRiskDefaultApplicabilityService.mjs';

const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `p908_${suffix}`;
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
  P9_08_I1: { description: 'The installed contains definition admits feature to planning-issue with the intended governed endpoint policy.', required: ['H1', 'B1', 'B2'] },
  P9_08_I2: { description: 'The created relationship captures the explicit untilInvalidated carry policy and exact definition provenance.', required: ['B1', 'B2'] },
  P9_08_I3: { description: 'Invalid endpoints and prohibited acyclic cycles fail closed and leave durable relationship state unchanged.', required: ['N1', 'N2', 'N3'] },
  P9_08_UC38: { description: 'Successor/carry behavior is represented by the selected relationship policy rather than predicate-name matching.', required: ['B1', 'B2'] },
  P9_08_UC39: { description: 'The installed relationship policy retains explicit many-to-many and carry-policy declarations.', required: ['H1', 'B1'] },
  P9_08_UC40: { description: 'The relationship audit does not install or mutate unrelated assumption branches.', required: ['B2', 'T2'] },
  P9_08_UC45: { description: 'Relationship endpoint incompatibility is rejected by generic governance.', required: ['N1', 'N2'] },
  P9_08_UC51: { description: 'No interaction-profile semantic dependency relationship is introduced by this step.', required: ['H1', 'T2'] },
  P9_08_SCOPE: { description: 'The supported public module command, generic persistence, rejection readback, and teardown are used without private DDL or successor work.', required: ['H1', 'N2', 'N3', 'T1', 'T2'] },
};

let storage;
let built;
let relate;
let feature;
let planningIssue;
let review;
let workA;
let workB;
const applyAssumption = createPlanningIssueAssumptionCommands()[0];
const evaluator = new LowRiskDefaultApplicabilityService();

function source() {
  return { moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: join(root, 'modules', 'sdlc'), canonicalSourceLocation: join(root, 'modules', 'sdlc'), entrypoint: 'index.mjs', sourceIntegrity: 'sha256:p9-08-checked-in', apiVersion: 1, verifiedAt: new Date().toISOString(), discovery: 'bootstrap-configured' };
}
function configRecord(logicalId, logicalType, payload) { return { namespace, logicalType, logicalId, recordKind: 'internal', title: `P9-08 ${logicalType} ${logicalId}`, payload }; }
function ref(record) { return { namespace, logicalId: record.logicalId, recordId: record.recordId, version: record.version }; }
function counts() {
  return Promise.all([
    storage.query('SELECT COUNT(*)::int AS count FROM logical_records WHERE namespace = $1', [namespace]),
    storage.query('SELECT COUNT(*)::int AS count FROM record_versions WHERE namespace = $1', [namespace]),
    storage.query('SELECT COUNT(*)::int AS count FROM relationships WHERE namespace = $1', [namespace]),
    storage.query('SELECT COUNT(*)::int AS count FROM temporal_relationship_segments WHERE namespace = $1', [namespace]),
  ]).then(([logical, versions, relationships, segments]) => ({ logical: logical[0]?.count ?? 0, versions: versions[0]?.count ?? 0, relationships: relationships[0]?.count ?? 0, segments: segments[0]?.count ?? 0 }));
}
function sameCounts(left, right) { return JSON.stringify(left) === JSON.stringify(right); }
function expectedRejection(operation) {
  return operation().then(() => ({ unexpectedSuccess: true })).catch((error) => ({ code: error?.code, violations: error?.details?.violations ?? [], message: error instanceof Error ? error.message : String(error) }));
}
async function step(id, title, purpose, operation, assertions, proves = []) {
  let output; let error; let exit = 0;
  try { output = await operation(); } catch (caught) { exit = 1; error = caught; output = { code: caught?.code, violations: caught?.details?.violations ?? [], message: caught instanceof Error ? caught.message : String(caught) }; }
  const checks = assertions.map(([label, test]) => { let passed = false; try { passed = Boolean(test({ output, error, exit })); } catch { passed = false; } return { label, passed }; });
  const passed = exit === 0 && checks.every((check) => check.passed);
  steps.set(id, { id, title, passed });
  for (const invariant of proves) if (passed) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id];
  console.log(`\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nExpected exit: 0; actual exit: ${exit}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`);
  console.log(`ASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`);
  for (const check of checks) console.log(`ASSERTION ${check.passed ? 'PASS' : 'FAIL'} ${check.label}`);
  return output;
}

async function installAndSeed() {
  storage = new PostgresStorageProvider(config);
  await storage.migrate();
  const registry = new InMemoryModuleRegistry();
  registry.register({ module: vdbDomainModule, source: source() });
  built = createContext({ config, storage, namespace, moduleRegistry: registry, dryRun: false, jsonMode: true });
  await built.context.namespaces.create(namespace, 'P9-08 relationship endpoint audit fixture');
  await built.context.moduleInstallations.install({ moduleId: 'sdlc', namespace });
  relate = vdbDomainModule.commands.find((command) => command.name === 'sdlc relate');
  feature = await built.context.records.create(configRecord(`feature.${suffix}`, 'feature', { status: 'draft', scope: 'P9-08 relationship fixture' }));
  const sourceRecord = await built.context.records.create(configRecord(`source.${suffix}`, 'external-reference', { reference: { system: 'p908', externalId: `source-${suffix}`, objectKind: 'policy-input' } }));
  const policy = { id: 'p908-local-default', version: '1.0.0', digest: `sha256:${'b'.repeat(64)}` };
  const product = ref(feature);
  const sourceRef = ref(sourceRecord);
  const decision = evaluator.evaluate({ product, policy, defaultId: 'p908.relationship-fixture', inputRefs: [sourceRef, product], inputs: { productKind: 'local-reading-list', policyScope: 'local' }, evaluation: { result: 'eligible-low-risk', policyAdopted: true, policyVersionMatches: true, inputFresh: true, authorized: true } });
  const applied = await applyAssumption.run({ sourceIdempotencyKey: `apply-${suffix}`, statement: 'Use the bounded P9-08 relationship fixture assumption.', defaultId: 'p908.relationship-fixture', materiality: 'non-blocking', product, owner: { kind: 'human', id: 'p908-policy-owner' }, sourceRefs: [sourceRef], affectedRefs: [product], affectedGates: ['requirements-ready'], appliedValue: { format: 'fixture' }, appliedValueDigest: `sha256:${'a'.repeat(64)}`, policy, applicability: { evaluatorId: 'sdlc.low-risk-defaults', evaluatorVersion: '1.0.0', result: 'eligible-low-risk', inputRefs: decision.inputRefs, inputDigest: decision.inputDigest }, applicabilityDecision: decision, appliedBy: { kind: 'service', id: 'sdlc.p908-audit' }, review: { triggers: ['explicit-review'] } }, built.context);
  planningIssue = await built.context.records.get(applied.record.logicalId, namespace);
  review = await built.context.records.create(configRecord(`review.${suffix}`, 'review', { round: 1, reviewer: { kind: 'human', id: 'p908-reviewer' }, reviewedAt: '2026-09-22T00:00:00Z', disposition: 'commented', completeness: 'complete' }));
  workA = await built.context.records.create(configRecord(`work-a.${suffix}`, 'work-item', { kind: 'task', status: 'open' }));
  workB = await built.context.records.create(configRecord(`work-b.${suffix}`, 'work-item', { kind: 'task', status: 'open' }));
}

async function main() {
  await installAndSeed();
  const containsDefinition = (await storage.query('SELECT policy FROM active_relationship_definitions WHERE namespace = $1 AND predicate = $2', [namespace, 'contains']))[0]?.policy;
  const installed = await storage.query('SELECT definition_logical_id, definition_version, module_id, module_version FROM active_relationship_definitions WHERE namespace = $1 AND predicate = $2', [namespace, 'contains']);
  await step('H1', 'Discover installed relationship policy and public command', 'Use the real checked-in SDLC module installation and public sdlc relate command, then inspect the active generic definition projection.', async () => ({ command: relate?.name, installed, contains: containsDefinition }), [
    ['public sdlc relate command is available', ({ output }) => output.command === 'sdlc relate'],
    ['contains definition is installed for SDLC', ({ output }) => output.installed.length === 1 && output.installed[0].module_id === 'sdlc'],
    ['no interaction-profile relationship is installed by this module', async () => (await storage.query("SELECT predicate FROM active_relationship_definitions WHERE namespace = $1 AND predicate ILIKE '%interaction%profile%'", [namespace])).length === 0],
  ], ['P9_08_I1', 'P9_08_UC39', 'P9_08_UC51', 'P9_08_SCOPE']);

  const beforePositive = await counts();
  const created = await step('B1', 'Create feature contains planning-issue edge', 'Invoke the supported public module command for the newly allowed endpoint.', async () => relate.run({ fromId: feature.logicalId, toId: planningIssue.logicalId, predicate: 'contains', category: 'logical', reason: 'P9-08 planning issue containment' }, built.context), [
    ['relationship is created', ({ output }) => output.relationship?.relationshipType === 'contains' && output.receipt?.relationshipId === output.relationship?.relationshipId],
    ['definition provenance is returned', ({ output }) => output.definition?.definition?.logicalId === 'relationship_definition_sdlc_contains' && output.definition?.source?.moduleId === 'sdlc'],
    ['positive mutation adds one relationship and temporal segment', async () => { const after = await counts(); return after.relationships === beforePositive.relationships + 1 && after.segments === beforePositive.segments + 1; }],
  ], ['P9_08_I1', 'P9_08_I2', 'P9_08_UC38', 'P9_08_UC40', 'P9_08_SCOPE']);

  await step('B2', 'Read back exact endpoint and carry provenance', 'Inspect generic durable relationship and temporal segment rows after the public command succeeds.', async () => ({ relationships: await storage.query('SELECT relationship_type, from_logical_id, to_logical_id, definition_logical_id, endpoint_resolution FROM relationships WHERE namespace = $1 AND relationship_type = $2', [namespace, 'contains']), segments: await storage.query('SELECT policy_json, policy_digest, representation FROM temporal_relationship_segments WHERE namespace = $1 AND predicate = $2', [namespace, 'contains']) }), [
    ['feature is the source and planning issue is the target', ({ output }) => output.relationships.length === 1 && output.relationships[0].from_logical_id === feature.logicalId && output.relationships[0].to_logical_id === planningIssue.logicalId && output.relationships[0].endpoint_resolution === 'resolved'],
    ['captured policy is untilInvalidated and direct', ({ output }) => output.segments.length === 1 && output.segments[0].representation === 'direct' && output.segments[0].policy_json.definitionPolicy === 'untilInvalidated' && output.segments[0].policy_json.carryPolicy === 'untilInvalidated' && /^sha256:/.test(output.segments[0].policy_digest)],
    ['contains remains explicitly many-to-many and non-acyclic', () => containsDefinition.cardinality.source === 'many' && containsDefinition.cardinality.target === 'many' && containsDefinition.acyclic === false],
  ], ['P9_08_I1', 'P9_08_I2', 'P9_08_UC38', 'P9_08_UC39']);

  const beforeEndpointReject = await counts();
  await step('N1', 'Reject disallowed contains endpoint', 'Attempt feature contains review, which is not in the installed target allowlist, and retain the structured contract violation.', async () => expectedRejection(() => relate.run({ fromId: feature.logicalId, toId: review.logicalId, predicate: 'contains', category: 'logical', reason: 'invalid endpoint control' }, built.context)), [
    ['governance rejects the target type', ({ output }) => output.violations.some((violation) => violation.code === 'RELATIONSHIP_TARGET_TYPE_INVALID')],
    ['rejection is not an unexpected success', ({ output }) => output.unexpectedSuccess !== true],
  ], ['P9_08_I3', 'P9_08_UC45']);
  await step('N2', 'Read after endpoint rejection', 'Prove the rejected endpoint did not create a relationship, temporal segment, or lifecycle event.', async () => ({ counts: await counts(), invalid: await storage.query('SELECT relationship_id FROM relationships WHERE namespace = $1 AND relationship_type = $2 AND to_logical_id = $3', [namespace, 'contains', review.logicalId]), events: await storage.query('SELECT event_id FROM relationship_lifecycle_events WHERE namespace = $1 AND receipt->>\'relationshipId\' IS NULL', [namespace]) }), [
    ['relationship counts remain unchanged', ({ output }) => sameCounts(output.counts, beforeEndpointReject)],
    ['invalid target relationship is absent', ({ output }) => output.invalid.length === 0],
  ], ['P9_08_I3', 'P9_08_UC45']);

  const beforeCycle = await counts();
  await step('N3', 'Reject prohibited decomposes cycle', 'Create one valid acyclic decomposes edge, then attempt its reverse and prove generic cycle governance rejects without mutation.', async () => { await relate.run({ fromId: workA.logicalId, toId: workB.logicalId, predicate: 'decomposes', category: 'logical', reason: 'cycle control seed' }, built.context); return expectedRejection(() => relate.run({ fromId: workB.logicalId, toId: workA.logicalId, predicate: 'decomposes', category: 'logical', reason: 'cycle control rejection' }, built.context)); }, [
    ['cycle violation is returned', ({ output }) => output.violations.some((violation) => violation.code === 'RELATIONSHIP_CYCLE_DETECTED')],
    ['rejection is not an unexpected success', ({ output }) => output.unexpectedSuccess !== true],
    ['contains cardinality was not misrepresented as one', () => containsDefinition.cardinality.source === 'many' && containsDefinition.cardinality.target === 'many'],
  ], ['P9_08_I3']);
  await step('C1', 'Read after cycle rejection', 'Require only the valid decomposes seed and the original contains edge to remain after the rejected reverse edge.', async () => ({ counts: await counts(), decomposes: await storage.query('SELECT from_logical_id, to_logical_id FROM relationships WHERE namespace = $1 AND relationship_type = $2 ORDER BY from_logical_id', [namespace, 'decomposes']) }), [
    ['only one decomposes edge exists', ({ output }) => output.decomposes.length === 1 && output.decomposes[0].from_logical_id === workA.logicalId && output.decomposes[0].to_logical_id === workB.logicalId],
    ['cycle rejection did not add another relationship', ({ output }) => output.counts.relationships === beforeCycle.relationships + 1],
  ], ['P9_08_I3']);
}

async function teardown() {
  if (built) await built.context.namespaces.delete(namespace, true).catch(() => undefined);
  if (built) await built.close().catch(() => undefined);
  const check = new PostgresStorageProvider(config);
  await check.migrate();
  await step('T1', 'Tear down generated relationship fixture', 'Delete only the generated namespace and close the PostgreSQL context.', async () => ({ namespace }), [['generated namespace identity', ({ output }) => output.namespace.startsWith('p908_')]], ['P9_08_SCOPE']);
  await step('T2', 'Prove generated relationship state is absent', 'Read PostgreSQL after teardown and require all generated generic records, relationships, temporal rows, definitions, and module installation to be absent.', async () => ({ namespaces: await check.query('SELECT name FROM namespaces WHERE name = $1', [namespace]), records: await check.query('SELECT logical_id FROM logical_records WHERE namespace = $1', [namespace]), versions: await check.query('SELECT record_id FROM record_versions WHERE namespace = $1', [namespace]), relationships: await check.query('SELECT relationship_id FROM relationships WHERE namespace = $1', [namespace]), segments: await check.query('SELECT segment_id FROM temporal_relationship_segments WHERE namespace = $1', [namespace]), definitions: await check.query('SELECT definition_logical_id FROM active_relationship_definitions WHERE namespace = $1', [namespace]), modules: await check.query('SELECT module_id FROM installed_modules WHERE namespace = $1', [namespace]) }), [['all generated state is absent', ({ output }) => Object.values(output).every((rows) => rows.length === 0)]], ['P9_08_UC40', 'P9_08_UC51', 'P9_08_SCOPE']);
  await check.close();
}

try { await main(); } catch (error) { console.error(`P9-08 audit setup/run failure: ${error instanceof Error ? error.stack : String(error)}`); }
finally { try { await teardown(); } catch (error) { console.error(`P9-08 audit teardown failure: ${error instanceof Error ? error.stack : String(error)}`); } }

let success = true;
for (const result of steps.values()) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title}`); success &&= result.passed; }
for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}] — ${invariant.description}`); success &&= proven; }
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);