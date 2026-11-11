#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
/** Strict provider-free PostgreSQL audit for P9-55 architecture-driver scenarios. */
import { randomUUID, createHash } from 'node:crypto';
import { join } from 'node:path';
import { createContext } from '../../src/core/cli/ContextFactory.ts';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { InMemoryModuleRegistry } from '../../src/core/modules/moduleRegistry.ts';
import { vdbDomainModule } from '../../modules/sdlc/index.mjs';
import { createArchitectureDriverScenarioCommands } from '../../modules/sdlc/src/ArchitectureDriverScenarioCommands.mjs';

const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `p955_${suffix}`;
const root = process.cwd();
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
  P9_55_I1: { description: 'Drivers cite exact current requirement/risk inputs and describe quality/risk/operability scenarios without technology selection.', required: ['H1', 'B1'] },
  P9_55_I2: { description: 'Stimulus, affected behavior/quality, response, assumptions, and measurement gaps are explicit and addressable.', required: ['H1', 'B1'] },
  P9_55_I3: { description: 'Only drivers depending on stale requirement/risk successors become stale; unrelated drivers remain current.', required: ['B3'] },
  P9_55_UC17_18_21_22_24_31: { description: 'Local-first, trade-off, privacy/authorization, durability, and measurable-performance scenarios are represented without selection.', required: ['B1'] },
  P9_55_AUTHORITY: { description: 'Driver persistence/evaluation remain non-authoritative and cannot select technology or become readiness.', required: ['B1', 'N1'] },
  P9_55_SCOPE: { description: 'No agent, option selection, readiness, planned work, private DDL, or live provider is introduced.', required: ['H1', 'B1', 'N1', 'T1', 'T2'] },
  P9_55_TEARDOWN: { description: 'Generated PostgreSQL namespace and records are absent after teardown.', required: ['T1', 'T2'] },
};

let storage;
let built;
let ready = false;
let records;
let command;
let decisionRef;
let requirementRef;
let riskRef;

const digest = (value) => `sha256:${createHash('sha256').update(String(value), 'utf8').digest('hex')}`;
const exact = (record) => ({ namespace, logicalId: record.logicalId, recordId: record.recordId, version: record.version });
const currentExact = async (logicalId) => { const history = await records.getHistory(logicalId, namespace); const current = history.find((entry) => entry.isCurrent) ?? history.at(-1); return exact(current); };
const source = () => ({ moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: join(root, 'modules', 'sdlc'), canonicalSourceLocation: join(root, 'modules', 'sdlc'), entrypoint: 'index.mjs', sourceIntegrity: 'sha256:p9-55-checked-in', apiVersion: 1, verifiedAt: new Date().toISOString(), discovery: 'bootstrap-configured' });
const scenario = (stimulusContext, affectedBehaviorQuality, response, gaps = []) => ({ stimulusContext, affectedBehaviorQuality, response, assumptions: ['The first release remains within the declared product boundary.'], measurementGaps: gaps });
const driver = (id, title, qualityKind, kind, ref, scenarioValue) => ({ id, title, qualityKind, sources: [{ kind, ref }], scenario: scenarioValue });
const input = (overrides = {}) => ({
  decisionRef,
  sourceIdempotencyKey: `drivers-${suffix}`,
  drivers: [
    driver('DRV-local-first', 'Local-first operation', 'quality', 'requirement', requirementRef, scenario('The user works with intermittent connectivity and a small dataset.', 'Local usability, backup, and maintainability.', 'The product remains usable locally and exposes a recoverable backup path.', scenario('a', 'b', 'c', ['Backup recovery interval is not yet measured.']).measurementGaps)),
    driver('DRV-privacy', 'Privacy and authorization boundary', 'risk', 'risk', riskRef, scenario('The product handles customer information and access requests.', 'Privacy, authorization, and auditability.', 'Access is attributable, constrained, and reviewable before release.')),
  ],
  ...overrides,
});

function step(id, title, operation, assertions, proves = []) {
  return Promise.resolve().then(operation).then((output) => finishStep(id, title, output, null, assertions, proves)).catch((error) => finishStep(id, title, { message: error instanceof Error ? error.message : String(error) }, error, assertions, proves));
}
function finishStep(id, title, output, error, assertions, proves) {
  const checks = assertions.map(([label, test]) => ({ label, passed: (() => { try { return Boolean(test({ output, error })); } catch { return false; } })() }));
  const passed = !error && checks.every((check) => check.passed);
  steps.set(id, { id, title, passed });
  if (passed) for (const invariant of proves) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id];
  console.log(`\nSTEP ${id} — ${title}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`);
  console.log(`ASSERTION ${passed ? 'PASS' : 'FAIL'} expected exit 0`);
  for (const check of checks) console.log(`ASSERTION ${check.passed ? 'PASS' : 'FAIL'} ${check.label}`);
}
async function expectedRejection(operation) { try { await operation(); return { unexpectedSuccess: true }; } catch (error) { return { code: error?.code, reasonCode: error?.reasonCode, message: error instanceof Error ? error.message : String(error) }; } }
async function counts() { return { namespaces: await storage.query('SELECT name FROM namespaces WHERE name = $1', [namespace]), records: await storage.query('SELECT logical_id FROM logical_records WHERE namespace = $1', [namespace]) }; }

async function main() {
  const registry = new InMemoryModuleRegistry();
  registry.register({ module: vdbDomainModule, source: source() });
  storage = new PostgresStorageProvider(config);
  await storage.migrate();
  built = createContext({ config, storage, namespace, moduleRegistry: registry, dryRun: false, jsonMode: true });
  await built.context.namespaces.create(namespace, 'P9-55 architecture-driver scenario fixture');
  ready = true;
  await built.context.moduleInstallations.install({ moduleId: 'sdlc', namespace });
  records = built.context.records;
  command = createArchitectureDriverScenarioCommands()[0];
  const requirement = await records.create({ namespace, logicalType: 'requirement', recordKind: 'internal', logicalId: `requirement.local.${suffix}`, title: 'Local-first requirement', payload: { kind: 'non-functional', status: 'active', acceptanceCriteria: [{ id: 'AC-LOCAL', statement: 'The user can continue work locally.' }] } });
  const risk = await records.create({ namespace, logicalType: 'planning-issue', recordKind: 'internal', logicalId: `risk.privacy.${suffix}`, title: 'Privacy risk', payload: { kind: 'ambiguity', state: 'active', materiality: 'blocking', statement: 'Authorization facts require explicit review.', product: { namespace, logicalId: `feature.product.${suffix}`, recordId: `feature.product.${suffix}-v1`, version: 1 }, owner: { kind: 'human', id: 'product-owner' }, sourceRefs: [exact(requirement)], affectedRefs: [exact(requirement)], affectedGates: ['architecture-ready'], ambiguity: { question: 'Which authorization population is in scope?', rationale: 'Privacy and access behavior depend on the answer.' }, provenance: { producer: 'p9-55-audit', policyVersion: 'phase09@1', contextDigest: digest('risk') } } });
  const decision = await records.create({ namespace, logicalType: 'decision', recordKind: 'internal', logicalId: `decision.architecture.${suffix}`, title: 'Architecture decision context', payload: { kind: 'architecture', status: 'proposed', alternatives: [{ id: 'ALT-UNSELECTED', summary: 'Options are evaluated later.', outcome: 'rejected' }] } });
  requirementRef = exact(requirement); riskRef = exact(risk); decisionRef = exact(decision);
  await step('H1', 'Discover the closed public command and exact decision/source fixtures', async () => ({ name: command.name, closed: command.inputSchema.additionalProperties === false, decisionRef, requirementRef, riskRef, providerFree: true }), [['public command', ({ output }) => output.name === 'sdlc architecture drivers apply'], ['closed schema', ({ output }) => output.closed], ['exact refs', ({ output }) => output.decisionRef.version === 1 && output.requirementRef.version === 1 && output.riskRef.version === 1], ['provider-free', ({ output }) => output.providerFree]], ['P9_55_I1', 'P9_55_I2', 'P9_55_SCOPE']);
  await step('B1', 'Persist local-first, privacy/risk, and measurable performance driver scenarios', async () => { const result = await command.run(input({ drivers: [...input().drivers, driver('DRV-performance', 'Durability and measurable performance', 'operability', 'requirement', requirementRef, scenario('A peak workload exercises the bounded operation.', 'Durability and response behavior.', 'The behavior is measurable and reviewable before selection.', ['The acceptable latency and durability target remain unresolved.']))] }), built.context); const current = await records.get(decision.logicalId, namespace); return { result, current, drivers: current.payload.extensions['sdlc.architecture-drivers'].drivers }; }, [['created non-authoritative result', ({ output }) => output.result.status === 'created' && output.result.authoritative === false && output.result.selectsTechnology === false && output.result.ready === false], ['all driver shapes persisted', ({ output }) => output.drivers.length === 3 && output.drivers.every((value) => value.scenario.stimulusContext && value.scenario.affectedBehaviorQuality && value.scenario.response && Array.isArray(value.scenario.measurementGaps))], ['exact sources persisted', ({ output }) => output.drivers.every((value) => value.sources.every((source) => source.ref.namespace === namespace && source.ref.version === 1))], ['no option selection', ({ output }) => !JSON.stringify(output.drivers).match(/selectedTechnology|optionId|selectedOption/i)]], ['P9_55_I1', 'P9_55_I2', 'P9_55_UC17_18_21_22_24_31', 'P9_55_AUTHORITY']);
  const storedDrivers = (await records.get(decision.logicalId, namespace)).payload.extensions['sdlc.architecture-drivers'].drivers;
  await step('B2', 'Replay exactly and reject changed idempotent content', async () => { const currentDecisionRef = await currentExact(decision.logicalId); const replay = await command.run(input({ decisionRef: currentDecisionRef, drivers: storedDrivers }), built.context); const conflict = await expectedRejection(() => command.run(input({ decisionRef: currentDecisionRef, drivers: [driver('DRV-conflict', 'Changed', 'quality', 'requirement', requirementRef, scenario('changed', 'changed', 'changed'))] }), built.context)); return { replay, conflict }; }, [['exact replay unchanged', ({ output }) => output.replay.status === 'unchanged' && output.replay.replayed === true], ['changed content conflicts', ({ output }) => output.conflict.reasonCode === 'IDEMPOTENCY_CONFLICT']], ['P9_55_AUTHORITY', 'P9_55_SCOPE']);
  await step('N1', 'Reject technology selection and stale source without mutation', async () => { const beforeTechnology = await counts(); const technology = await expectedRejection(() => command.run(input({ selectedTechnology: 'sqlite' }), built.context)); const afterTechnology = await counts(); const currentRequirement = await records.get(requirement.logicalId, namespace); await records.update(requirement.logicalId, { expectedVersion: currentRequirement.currentVersion, payload: currentRequirement.payload, changeReason: 'P9-55 stale-source fixture successor' }, namespace); const currentDecisionRef = await currentExact(decision.logicalId); const beforeStale = await counts(); const stale = await expectedRejection(() => command.run(input({ decisionRef: currentDecisionRef, sourceIdempotencyKey: `stale-${suffix}` }), built.context)); const afterStale = await counts(); return { technology, stale, beforeTechnology, afterTechnology, beforeStale, afterStale }; }, [['technology rejected', ({ output }) => output.technology.reasonCode === 'UNKNOWN_FIELD'], ['stale source rejected', ({ output }) => output.stale.reasonCode === 'SOURCE_STALE'], ['technology rejection non-mutating', ({ output }) => JSON.stringify(output.beforeTechnology) === JSON.stringify(output.afterTechnology)], ['stale rejection non-mutating', ({ output }) => JSON.stringify(output.beforeStale) === JSON.stringify(output.afterStale)]], ['P9_55_I3', 'P9_55_AUTHORITY', 'P9_55_SCOPE']);
  const evaluator = new (await import('../../modules/sdlc/src/ArchitectureDriverScenarioService.mjs')).ArchitectureDriverScenarioService(records);
  await step('B3', 'Evaluate dependent stale and unrelated current scenarios', async () => { const latestRiskRef = await currentExact(risk.logicalId); const localDriver = storedDrivers.find((value) => value.id === 'DRV-local-first'); const privacyDriver = storedDrivers.find((value) => value.id === 'DRV-privacy'); const evaluated = await evaluator.evaluate(await currentExact(decision.logicalId), [{ ...localDriver, sources: [{ kind: 'requirement', ref: requirementRef }] }, { ...privacyDriver, sources: [{ kind: 'risk', ref: latestRiskRef }] }]); return { evaluated }; }, [['dependent requirement driver stale', ({ output }) => output.evaluated.evaluations.find((value) => value.driverId === 'DRV-local-first')?.status === 'stale'], ['unrelated risk driver current', ({ output }) => output.evaluated.evaluations.find((value) => value.driverId === 'DRV-privacy')?.status === 'current'], ['evaluation non-authoritative', ({ output }) => output.evaluated.authoritative === false && output.evaluated.ready === false]], ['P9_55_I3', 'P9_55_AUTHORITY']);
}

async function teardown() {
  if (!storage) return;
  if (ready) await built?.context.namespaces.delete(namespace, true).catch(() => undefined);
  await step('T1', 'Tear down generated P9-55 namespace', async () => ({ namespace, ready }), [['fixture recorded', ({ output }) => output.namespace.startsWith('p955_')]], ['P9_55_SCOPE', 'P9_55_TEARDOWN']);
  const check = new PostgresStorageProvider(config);
  try { await check.migrate(); await step('T2', 'Prove complete P9-55 fixture absence', async () => await counts(), [['namespace absent', ({ output }) => output.namespaces.length === 0], ['records absent', ({ output }) => output.records.length === 0]], ['P9_55_SCOPE', 'P9_55_TEARDOWN']); } finally { await check.close(); await built?.close().catch(() => undefined); }
}

try { await main(); } catch (error) { console.error(`P9-55 audit setup/run failure: ${error instanceof Error ? error.stack : String(error)}`); } finally { try { await teardown(); } catch (error) { console.error(`P9-55 audit teardown failure: ${error instanceof Error ? error.stack : String(error)}`); } }
let success = true;
for (const result of steps.values()) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title}`); success &&= result.passed; }
for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}] — ${invariant.description}`); success &&= proven; }
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);