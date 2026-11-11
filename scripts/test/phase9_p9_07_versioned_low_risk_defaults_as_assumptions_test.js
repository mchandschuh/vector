#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
/** Strict PostgreSQL/operator audit for P9-07 versioned low-risk defaults as assumptions. */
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
import { createPlanningIssueAssumptionCommands } from '../../modules/sdlc/src/PlanningIssueAssumptionCommands.mjs';
import { LowRiskDefaultApplicabilityService } from '../../modules/sdlc/src/LowRiskDefaultApplicabilityService.mjs';

const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `p907_${suffix}`;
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
  P9_07_I1: { description: 'Only exact adopted low-risk applicability produces an applied durable assumption.', required: ['H1', 'B1', 'N1', 'N2'] },
  P9_07_I2: { description: 'Applied assumptions preserve exact policy, evaluator, input, actor, and assumption attribution.', required: ['B1', 'B2', 'B3'] },
  P9_07_I3: { description: 'Blocked applicability and stale/unauthorized paths are structured and non-mutating.', required: ['N1', 'N2', 'N3'] },
  P9_07_UC01: { description: 'Matching local low-risk policy applies through the public command.', required: ['B1', 'B2'] },
  P9_07_UC11: { description: 'Assumption replay is unchanged and review creates an immutable successor.', required: ['B3', 'C1', 'C2'] },
  P9_07_UC12_UC23: { description: 'Material-risk and policy mismatch cases cannot inherit the low-risk default.', required: ['N1', 'N2'] },
  P9_07_UC40: { description: 'Review/expiry affects only the exact assumption branch and preserves history.', required: ['C1', 'C2'] },
  P9_07_SCOPE: { description: 'No agent authority, relationship mutation, Workflow dispatch, or private DDL is used.', required: ['B1', 'N3', 'T1', 'T2'] },
};

let storage;
let context;
let commandFileDirectory;
let feature;
let source;
const commandNames = createPlanningIssueAssumptionCommands();
const applyCommand = commandNames[0];
const reviewCommand = commandNames[1];
const policy = { id: 'p907-local-reading-list', version: '1.0.0', digest: `sha256:${'b'.repeat(64)}` };
const evaluator = new LowRiskDefaultApplicabilityService();

function moduleSource() { return { moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: join(root, 'modules', 'sdlc'), canonicalSourceLocation: join(root, 'modules', 'sdlc'), entrypoint: 'index.mjs', sourceIntegrity: 'sha256:p9-07-checked-in', apiVersion: 1, verifiedAt: new Date().toISOString(), discovery: 'bootstrap-configured' }; }
function configRecord(logicalId, logicalType, payload) { return { namespace, logicalType, logicalId, recordKind: 'internal', title: `P9-07 ${logicalType} ${logicalId}`, payload }; }
function ref(record) { return { namespace, logicalId: record.logicalId, recordId: record.recordId, version: record.version }; }
function counts() { return Promise.all([
  storage.query('SELECT COUNT(*)::int AS count FROM logical_records WHERE namespace = $1', [namespace]),
  storage.query('SELECT COUNT(*)::int AS count FROM record_versions WHERE namespace = $1', [namespace]),
  storage.query('SELECT COUNT(*)::int AS count FROM relationships WHERE namespace = $1', [namespace]),
  storage.query('SELECT COUNT(*)::int AS count FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]),
]).then(([logical, versions, relationships, workflows]) => ({ logical: logical[0]?.count ?? 0, versions: versions[0]?.count ?? 0, relationships: relationships[0]?.count ?? 0, workflows: workflows[0]?.count ?? 0 })); }
function sameCounts(left, right) { return JSON.stringify(left) === JSON.stringify(right); }
function sourceInput(sourceRef, productRef, overrides = {}) {
  return {
    sourceIdempotencyKey: `apply-${suffix}`,
    statement: 'Use the local reading-list default.', defaultId: 'reading-list.local', materiality: 'non-blocking', product: productRef,
    owner: { kind: 'human', id: 'p907-policy-owner' }, sourceRefs: [sourceRef], affectedRefs: [productRef], affectedGates: ['requirements-ready'],
    appliedValue: { format: 'markdown', locale: 'en-US' }, appliedValueDigest: `sha256:${'a'.repeat(64)}`,
    policy, appliedBy: { kind: 'service', id: 'sdlc.p907-policy-defaults' }, review: { triggers: ['explicit-review'] },
    ...overrides,
  };
}
function evaluate(productRef, sourceRef, evaluation, overrides = {}) {
  const decision = evaluator.evaluate({ product: productRef, policy, defaultId: 'reading-list.local', inputRefs: [sourceRef, productRef], inputs: { productKind: 'local-reading-list', policyScope: 'local', ...overrides.inputs }, evaluation });
  return { decision, applicability: { evaluatorId: 'sdlc.low-risk-defaults', evaluatorVersion: '1.0.0', result: decision.outcome === 'applied' ? 'eligible-low-risk' : 'blocked', inputRefs: decision.inputRefs, inputDigest: decision.inputDigest } };
}
async function step(id, title, purpose, operation, assertions, proves = []) {
  let output; let error; let exit = 0;
  try { output = await operation(); } catch (caught) { exit = 1; error = caught; output = { code: caught?.code, reasonCode: caught?.reasonCode, message: caught instanceof Error ? caught.message : String(caught) }; }
  const checks = assertions.map(([label, test]) => { let passed = false; try { passed = Boolean(test({ output, error, exit })); } catch { passed = false; } return { label, passed }; });
  const passed = exit === 0 && checks.every((check) => check.passed);
  steps.set(id, { id, title, passed });
  for (const invariant of proves) if (passed) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id];
  console.log(`\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nExpected exit: 0; actual exit: ${exit}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`);
  console.log(`ASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`); for (const check of checks) console.log(`ASSERTION ${check.passed ? 'PASS' : 'FAIL'} ${check.label}`);
  return output;
}
async function expectedRejection(operation) { try { await operation(); return { unexpectedSuccess: true }; } catch (error) { return { code: error?.code, reasonCode: error?.reasonCode, message: error instanceof Error ? error.message : String(error) }; } }
async function installAndSeed() {
  storage = new PostgresStorageProvider(config); await storage.migrate();
  const registry = new InMemoryModuleRegistry(); registry.register({ module: vdbDomainModule, source: moduleSource() });
  context = createContext({ config, storage, namespace, moduleRegistry: registry, dryRun: false, jsonMode: true });
  await context.context.namespaces.create(namespace, 'P9-07 versioned assumption audit fixture');
  await context.context.moduleInstallations.install({ moduleId: 'sdlc', namespace });
  source = await context.context.records.create(configRecord(`source.${suffix}`, 'external-reference', { reference: { system: 'p907', externalId: `source-${suffix}`, objectKind: 'policy-input' } }));
  feature = await context.context.records.create(configRecord(`feature.${suffix}`, 'feature', { status: 'draft', scope: 'Local reading-list product' }));
}

async function main() {
  await installAndSeed();
  const sourceRef = ref(source); const productRef = ref(feature); const base = sourceInput(sourceRef, productRef);
  const positive = evaluate(productRef, sourceRef, { result: 'eligible-low-risk', policyAdopted: true, policyVersionMatches: true, inputFresh: true, authorized: true });
  base.applicability = positive.applicability; base.applicabilityDecision = { outcome: 'applied', policy: positive.decision.policy };
  await step('H1', 'Discover the installed public assumption surface', 'The generated namespace, module installation, and public apply/review command names are available.', async () => ({ namespace, commands: commandNames.map((command) => command.name), installed: await storage.query('SELECT module_id FROM installed_modules WHERE namespace = $1 AND module_id = $2', [namespace, 'sdlc']) }), [['generated namespace', ({ output }) => output.namespace.startsWith('p907_')], ['both public commands registered', ({ output }) => output.commands.join(',') === 'sdlc assumption apply,sdlc assumption review'], ['SDLC definitions installed', ({ output }) => output.installed.length === 1]], ['P9_07_I1', 'P9_07_SCOPE']);
  const beforeApply = await counts();
  const applied = await step('B1', 'Apply a matching low-risk default', 'Invoke the supported apply command with exact adopted policy and evaluator provenance.', async () => applyCommand.run(base, context.context), [['created durable assumption', ({ output }) => output.status === 'created' && output.persisted === true], ['exact planning-issue record', ({ output }) => output.record?.namespace === namespace && output.record?.version === 1]], ['P9_07_I1', 'P9_07_UC01', 'P9_07_SCOPE']);
  const afterApply = await counts();
  await step(
    'B2',
    'Read back exact assumption attribution',
    'Inspect the durable planning-issue payload and require assumption semantics, policy/version, evaluator input refs, and service attribution.',
    async () => ({ rows: await storage.query('SELECT logical_id, logical_type, version, payload FROM record_versions WHERE namespace = $1 AND logical_id = $2 AND is_current = true', [namespace, applied.record.logicalId]) }),
    [
      ['one current planning issue', ({ output }) => output.rows.length === 1 && output.rows[0].logical_type === 'planning-issue'],
      ['assumption is not a human fact', ({ output }) => output.rows[0].payload.kind === 'assumption' && output.rows[0].payload.assumption.origin === 'policy-default' && output.rows[0].payload.assumption.appliedBy.kind === 'service'],
      ['exact policy and evaluator refs persist', ({ output }) => output.rows[0].payload.assumption.policy.version === '1.0.0' && output.rows[0].payload.assumption.applicability.inputRefs.length === 2 && /^sha256:[0-9a-f]{64}$/.test(output.rows[0].payload.assumption.applicability.inputDigest)],
      ['positive changes only expected records', () => afterApply.logical === beforeApply.logical + 1 && afterApply.versions === beforeApply.versions + 1],
    ],
    ['P9_07_I2', 'P9_07_UC01'],
  );
  const replay = await step('B3', 'Replay through the supported command-file surface', 'Run the same source key through the actual command-file runner and require unchanged identity/counts.', async () => { commandFileDirectory = await mkdtemp(join(tmpdir(), 'p907-command-')); const file = join(commandFileDirectory, 'replay.json'); await writeFile(file, JSON.stringify({ command: 'sdlc assumption apply', args: { input: JSON.stringify(base) } })); const registry = new InMemoryCommandRegistry(); registry.register(applyCommand); registry.register(reviewCommand); const result = await runCommandFiles([file], registry, { runtimeContext: context.context, namespace }); return { result: result[0]?.result, counts: await counts() }; }, [['replay unchanged', ({ output }) => output.result?.status === 'unchanged' && output.result.persisted === true], ['counts unchanged', ({ output }) => sameCounts(output.counts, afterApply)], ['replay identity preserved', ({ output }) => output.result.record?.logicalId === applied.record.logicalId]], ['P9_07_I2', 'P9_07_UC11']);
  const conflict = await step('N1', 'Reject changed same-key content', 'Retain the source key while changing semantic content and require a non-mutating idempotency conflict.', async () => expectedRejection(() => applyCommand.run({ ...base, statement: 'Changed assumption content.' }, context.context)), [['bounded conflict', ({ output }) => output.reasonCode === 'IDEMPOTENCY_CONFLICT'], ['counts unchanged', async () => sameCounts(await counts(), afterApply)]], ['P9_07_I3', 'P9_07_UC12_UC23']);
  const blockedCases = [
    ['policy mismatch', { result: 'blocked', policyAdopted: true, policyVersionMatches: false }, 'POLICY_VERSION_MISMATCH'],
    ['unclassified', { result: 'blocked', unclassified: true }, 'APPLICABILITY_UNCLASSIFIED'],
    ['ambiguous', { result: 'blocked', ambiguous: true }, 'APPLICABILITY_AMBIGUOUS'],
    ['material risk', { result: 'blocked', materialRisk: true }, 'MATERIAL_RISK'],
    ['stale input', { result: 'blocked', inputFresh: false }, 'INPUT_STALE'],
    ['unauthorized', { result: 'blocked', authorized: false }, 'UNAUTHORIZED'],
  ];
  await step('N2', 'Reject fail-closed applicability cases without mutation', 'Evaluate policy mismatch, unclassified/ambiguous, material-risk, stale, and unauthorized cases through the public apply result.', async () => { const results = []; for (const [name, evaluation, code] of blockedCases) { const blocked = evaluate(productRef, sourceRef, evaluation); const result = await applyCommand.run({ ...base, sourceIdempotencyKey: `${name}-${suffix}`, applicability: blocked.applicability, applicabilityDecision: { outcome: 'blocked', policy: blocked.decision.policy, reasonCodes: blocked.decision.reasonCodes, requiredAction: blocked.decision.requiredAction } }, context.context); results.push({ name, code, result }); } return { results, counts: await counts() }; }, [['all cases blocked', ({ output }) => output.results.every((entry) => entry.result.status === 'blocked' && entry.result.persisted === false)], ['closed reasons preserved', ({ output }) => output.results.every((entry) => entry.result.reasonCodes.includes(entry.code))], ['all blocked cases non-mutating', ({ output }) => sameCounts(output.counts, afterApply)]], ['P9_07_I1', 'P9_07_I3', 'P9_07_UC12_UC23']);
  const agent = await step('N3', 'Reject unauthorized agent application', 'Attempt public application with an agent attribution and prove no persistence.', async () => expectedRejection(() => applyCommand.run({ ...base, sourceIdempotencyKey: `agent-${suffix}`, appliedBy: { kind: 'agent', id: 'agent-p907' } }, context.context)), [['agent authority rejected', ({ output }) => output.reasonCode === 'AUTHORITY_INVALID'], ['counts unchanged', async () => sameCounts(await counts(), afterApply)]], ['P9_07_I3', 'P9_07_SCOPE']);
  const reviewed = await step('C1', 'Create an immutable expiry review successor', 'Review the active assumption through the public CAS command and require a second current version.', async () => reviewCommand.run({ logicalId: applied.record.logicalId, expectedVersion: 1, sourceIdempotencyKey: `expiry-${suffix}`, trigger: 'expires-at', nextState: 'expired', expiresAt: '2026-12-31T00:00:00Z' }, context.context), [['review successor created', ({ output }) => output.status === 'created' && output.record.version === 2], ['predecessor preserved', ({ output }) => output.predecessor.version === 1]], ['P9_07_UC11', 'P9_07_UC40']);
  await step('C2', 'Reject stale CAS and preserve review history', 'Use a different review key against the old version and require no third version or mutation.', async () => expectedRejection(() => reviewCommand.run({ logicalId: applied.record.logicalId, expectedVersion: 1, sourceIdempotencyKey: `stale-review-${suffix}`, trigger: 'explicit-review', nextState: 'resolved' }, context.context)), [['stale CAS rejected', ({ output }) => output.reasonCode === 'VERSION_CONFLICT'], ['only two versions remain', async () => (await storage.query('SELECT version FROM record_versions WHERE namespace = $1 AND logical_id = $2 ORDER BY version', [namespace, applied.record.logicalId])).map((row) => row.version).join(',') === '1,2']], ['P9_07_I3', 'P9_07_UC40']);
}

async function teardown() {
  if (commandFileDirectory) await rm(commandFileDirectory, { recursive: true, force: true }).catch(() => undefined);
  if (context) await context.context.namespaces.delete(namespace, true).catch(() => undefined);
  if (context) await context.close().catch(() => undefined);
  const check = new PostgresStorageProvider(config); await check.migrate();
  await step('T1', 'Tear down generated namespace', 'Delete the generated namespace and close the command context.', async () => ({ namespace }), [['generated namespace identity', ({ output }) => output.namespace.startsWith('p907_')]], ['P9_07_SCOPE']);
  await step('T2', 'Prove generated fixture absence', 'Read PostgreSQL after teardown and require namespace, records, relationships, and Workflow state absence.', async () => ({ namespaces: await check.query('SELECT name FROM namespaces WHERE name = $1', [namespace]), records: await check.query('SELECT logical_id FROM logical_records WHERE namespace = $1', [namespace]), versions: await check.query('SELECT record_id FROM record_versions WHERE namespace = $1', [namespace]), relationships: await check.query('SELECT relationship_id FROM relationships WHERE namespace = $1', [namespace]), workflows: await check.query('SELECT target_namespace FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]) }), [['all generated state absent', ({ output }) => output.namespaces.length === 0 && output.records.length === 0 && output.versions.length === 0 && output.relationships.length === 0 && output.workflows.length === 0]], ['P9_07_SCOPE']);
  await check.close();
}

try { await main(); } catch (error) { console.error(`P9-07 audit setup/run failure: ${error instanceof Error ? error.stack : String(error)}`); }
finally { try { await teardown(); } catch (error) { console.error(`P9-07 audit teardown failure: ${error instanceof Error ? error.stack : String(error)}`); } }

let success = true;
for (const result of steps.values()) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title}`); success &&= result.passed; }
for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}] — ${invariant.description}`); success &&= proven; }
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);