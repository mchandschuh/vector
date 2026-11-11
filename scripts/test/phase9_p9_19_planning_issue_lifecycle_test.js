#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
/** Strict PostgreSQL/operator audit for P9-19 planning-issue lifecycle. */
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { createContext } from '../../src/core/cli/ContextFactory.js';
import { InMemoryModuleRegistry } from '../../src/core/modules/moduleRegistry.js';
import { vdbDomainModule } from '../../modules/sdlc/index.mjs';
import { createPlanningIssueLifecycleCommands } from '../../modules/sdlc/src/PlanningIssueLifecycleCommands.mjs';

const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `p919_${suffix}`;
const root = fileURLToPath(new URL('../..', import.meta.url));
const config = {
  provider: 'postgresql',
  database: {
    host: auditDatabase.host, port: Number(auditDatabase.port),
    database: auditDatabase.database, user: auditDatabase.user,
    password: auditDatabase.password, ssl: auditDatabase.ssl,
  },
  embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 },
  logging: { level: 'error', format: 'text' },
  modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] },
  resolvedAt: new Date(), cwd: root,
};

const steps = new Map();
const invariants = {
  P9_19_I1: { description: 'Each issue successor retains kind/materiality/owner/exact refs/gates/provenance.', required: ['H1', 'B1', 'B2'] },
  P9_19_I2: { description: 'Lifecycle transitions create immutable successors and stale/replay attempts do not rewrite history.', required: ['B1', 'B2', 'B4', 'N0', 'N1', 'N2', 'N2R'] },
  P9_19_I3: { description: 'Materiality remains scoped to explicit gates/dependents.', required: ['B1', 'B3'] },
  P9_19_UC05_15: { description: 'Blocking contradiction/policy conflict remains explicit.', required: ['B1'] },
  P9_19_UC16: { description: 'Stale/replayed transition cannot resolve a superseded issue.', required: ['N0', 'N1', 'N2'] },
  P9_19_UC40: { description: 'Expiry creates a bounded successor state.', required: ['B2'] },
  P9_19_UC41: { description: 'Rejected transition rationale remains historical and no rejected successor is written.', required: ['B4', 'N2R'] },
  P9_19_SCOPE: { description: 'No human-question selection, risk evaluation, global blocking, or new relationship storage is claimed.', required: ['H1', 'T1', 'T2'] },
};

let storage;
let built;
let command;
let issue;
let rejectedIssue;
let baseline;

function moduleSource() {
  return {
    moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path',
    sourceLocation: join(root, 'modules', 'sdlc'), canonicalSourceLocation: join(root, 'modules', 'sdlc'),
    entrypoint: 'index.mjs', sourceIntegrity: 'sha256:p9-19-checked-in', apiVersion: 1,
    verifiedAt: new Date().toISOString(), discovery: 'bootstrap-configured',
  };
}

function exact(logicalId, recordId) { return { namespace, logicalId, recordId, version: 1 }; }

function transitionInput(overrides = {}) {
  return {
    logicalId: issue.logicalId, expectedVersion: 1, sourceIdempotencyKey: `transition-${suffix}`,
    nextState: 'review-required', trigger: 'explicit-review',
    authority: { kind: 'service', id: 'p919-policy' }, rationale: 'A bounded review is required.', ...overrides,
  };
}

function safe(error) { return { code: error?.code, reasonCode: error?.reasonCode, message: error instanceof Error ? error.message : String(error) }; }

async function countState() {
  const count = async (sql, values) => (await storage.query(sql, values))[0]?.count ?? 0;
  return {
    records: await count('SELECT COUNT(*)::int AS count FROM logical_records WHERE namespace = $1', [namespace]),
    versions: await count('SELECT COUNT(*)::int AS count FROM record_versions WHERE namespace = $1 AND logical_type = $2', [namespace, 'planning-issue']),
    relationships: await count('SELECT COUNT(*)::int AS count FROM relationships WHERE namespace = $1', [namespace]),
  };
}

async function step(id, title, purpose, operation, assertions, proves = []) {
  let output;
  let error;
  let exit = 0;
  try { output = await operation(); } catch (caught) { exit = 1; error = caught; output = safe(caught); }
  const checks = assertions.map(([label, test]) => {
    let passed = false;
    try { passed = Boolean(test({ output, error, exit })); } catch { /* assertion failure is reported below */ }
    return { label, passed };
  });
  const passed = exit === 0 && checks.every((check) => check.passed);
  steps.set(id, { id, title, passed });
  if (passed) for (const invariantId of proves) invariants[invariantId].evidence = [...(invariants[invariantId].evidence || []), id];
  console.log(`\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nExpected exit: 0; actual exit: ${exit}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`);
  for (const check of checks) console.log(`ASSERTION ${check.passed ? 'PASS' : 'FAIL'} ${check.label}`);
  return output;
}

async function setup() {
  storage = new PostgresStorageProvider(config);
  await storage.migrate();
  const registry = new InMemoryModuleRegistry();
  registry.register({ module: vdbDomainModule, source: moduleSource() });
  built = createContext({ config, storage, namespace, moduleRegistry: registry, dryRun: false, jsonMode: true });
  await built.context.namespaces.create(namespace, 'P9-19 lifecycle audit fixture');
  await built.context.moduleInstallations.install({ moduleId: 'sdlc', namespace });
  command = createPlanningIssueLifecycleCommands()[0];
  issue = await built.context.records.create({
    namespace, logicalType: 'planning-issue', recordKind: 'system', logicalId: `issue.${suffix}`,
    title: 'Contradictory scope',
    payload: {
      kind: 'contradiction', state: 'active', materiality: 'blocking',
      statement: 'Offline-only conflicts with real-time synchronization.',
      product: exact('feature.reader', 'feature-v1'), owner: { kind: 'human', id: 'product-owner' },
      sourceRefs: [exact('idea.reader', 'idea-v1')], affectedRefs: [exact('feature.reader', 'feature-v1')],
      affectedGates: ['requirements-ready'],
      provenance: { producer: 'p919-seed', policyVersion: 'phase09-planning-issue@2.0.0', contextDigest: `sha256:${'1'.repeat(64)}` },
      contradiction: { claims: ['offline only', 'real-time sync'], resolutionRequired: true },
    },
  });
  rejectedIssue = await built.context.records.create({
    namespace, logicalType: 'planning-issue', recordKind: 'system', logicalId: `rejected-issue.${suffix}`,
    title: 'Rejected contradiction',
    payload: {
      kind: 'contradiction', state: 'active', materiality: 'non-blocking', statement: 'A bounded contradiction candidate.',
      product: exact('feature.reader', 'feature-v1'), owner: { kind: 'human', id: 'product-owner' },
      sourceRefs: [exact('idea.reader', 'idea-v1')], affectedRefs: [exact('feature.reader', 'feature-v1')], affectedGates: [],
      provenance: { producer: 'p919-seed', policyVersion: 'phase09-planning-issue@2.0.0', contextDigest: `sha256:${'2'.repeat(64)}` },
      contradiction: { claims: ['candidate', 'rejected'], resolutionRequired: true },
    },
  });
  baseline = await countState();
}

async function main() {
  console.log(`Phase 09 P9-19 Planning Issue Lifecycle Audit namespace=${namespace} mode=${strict ? 'strict' : 'report'}`);
  console.log('Scope: public lifecycle transition, same-family immutable successors, expected-version CAS, deterministic replay/conflict, expiry, scoped materiality, rejection readback, and teardown absence.');
  console.log('Non-goals: human-question selection, architecture, risk evaluation, global project blocking, new relationship storage, live providers, module-private DDL, and private transactions.');
  await setup();

  await step('H1', 'Discover lifecycle command and scope', 'Confirm the supported closed command and the lifecycle boundary.', async () => ({
    name: command.name, supportsCommandFile: command.supportsCommandFile,
    closed: command.inputSchema.additionalProperties === false,
    authorityKinds: command.inputSchema.properties.authority.properties.kind.enum,
  }), [
    ['exact command', ({ output }) => output.name === 'sdlc planning issue transition'],
    ['closed command', ({ output }) => output.supportsCommandFile && output.closed],
    ['agents excluded from authority schema', ({ output }) => !output.authorityKinds.includes('agent')],
  ], ['P9_19_I1', 'P9_19_SCOPE']);

  await step('B1', 'Create review-required contradiction successor', 'Use generic immutable records/CAS while retaining exact kind, materiality, provenance, and scoped gate.', async () => ({
    result: await command.run(transitionInput(), built.context),
    history: await built.context.records.getHistory(issue.logicalId, namespace),
    counts: await countState(),
  }), [
    ['successor created', ({ output }) => output.result.status === 'created' && output.result.persisted],
    ['two immutable versions', ({ output }) => output.history.length === 2 && output.history.find((record) => record.isCurrent)?.version === 2 && output.history.find((record) => !record.isCurrent)?.version === 1],
    ['kind/materiality retained', ({ output }) => output.history.find((record) => record.isCurrent).payload.kind === 'contradiction' && output.history.find((record) => record.isCurrent).payload.materiality === 'blocking'],
    ['exact owner/source/affected refs retained', ({ output }) => output.history.find((record) => record.isCurrent).payload.owner.id === 'product-owner' && output.history.find((record) => record.isCurrent).payload.sourceRefs[0].recordId === 'idea-v1' && output.history.find((record) => record.isCurrent).payload.affectedRefs[0].recordId === 'feature-v1'],
    ['scoped gate retained', ({ output }) => output.history.find((record) => record.isCurrent).payload.affectedGates.includes('requirements-ready')],
    ['predecessor provenance retained', ({ output }) => output.history.find((record) => record.isCurrent).payload.extensions['sdlc.planning-issue-lifecycle'].predecessor.version === 1],
  ], ['P9_19_I1', 'P9_19_I2', 'P9_19_I3', 'P9_19_UC05_15']);

  const afterFirstSuccessor = await countState();
  await step('N0', 'Replay exact transition and reject changed replay', 'Retry the accepted source key against the newer current version, then reuse it with changed content; neither request may create another successor.', async () => {
    const replay = await command.run(transitionInput({ expectedVersion: 1 }), built.context);
    let conflict;
    try { await command.run(transitionInput({ expectedVersion: 1, rationale: 'Changed replay content.' }), built.context); }
    catch (error) { conflict = safe(error); }
    return { replay, conflict, counts: await countState() };
  }, [
    ['exact replay unchanged', ({ output }) => output.replay.status === 'unchanged' && output.replay.replayed === true && output.replay.record.version === 2],
    ['changed replay conflict', ({ output }) => output.conflict.reasonCode === 'IDEMPOTENCY_CONFLICT'],
    ['replay state unchanged', ({ output }) => JSON.stringify(output.counts) === JSON.stringify(afterFirstSuccessor)],
  ], ['P9_19_I2', 'P9_19_UC16']);

  await step('B2', 'Create bounded expiry successor', 'Expire the current issue with an explicit trigger and preserve immutable history.', async () => ({
    result: await command.run(transitionInput({ expectedVersion: 2, sourceIdempotencyKey: `expire-${suffix}`, nextState: 'expired', trigger: 'expires-at', expiresAt: '2026-12-01T00:00:00Z' }), built.context),
    history: await built.context.records.getHistory(issue.logicalId, namespace),
  }), [
    ['expired successor', ({ output }) => output.result.status === 'created' && output.history.find((record) => record.isCurrent).payload.state === 'expired'],
    ['three versions retained', ({ output }) => output.history.length === 3],
    ['expiry trigger retained', ({ output }) => output.history.find((record) => record.isCurrent).payload.review.expiresAt === '2026-12-01T00:00:00Z' && output.history.find((record) => record.isCurrent).payload.review.triggers.includes('expires-at')],
  ], ['P9_19_I1', 'P9_19_I2', 'P9_19_UC40']);

  await step('B4', 'Create rejected successor with rationale', 'Persist an attributed rejection as an immutable successor and retain its rationale in lifecycle provenance.', async () => ({
    result: await command.run({
      logicalId: rejectedIssue.logicalId, expectedVersion: 1, sourceIdempotencyKey: `reject-${suffix}`,
      nextState: 'rejected', trigger: 'contradiction-rejected', authority: { kind: 'service', id: 'p919-policy' },
      rationale: 'The contradiction was rejected by the product owner.',
    }, built.context),
    history: await built.context.records.getHistory(rejectedIssue.logicalId, namespace),
  }), [
    ['rejected successor', ({ output }) => output.result.status === 'created' && output.history.find((record) => record.isCurrent).payload.state === 'rejected'],
    ['rejection rationale retained', ({ output }) => output.history.find((record) => record.isCurrent).payload.extensions['sdlc.planning-issue-lifecycle'].requests[`reject-${suffix}`].rationale === 'The contradiction was rejected by the product owner.'],
  ], ['P9_19_I1', 'P9_19_I2', 'P9_19_UC41']);

  await step('B3', 'Verify materiality remains scoped', 'Read the current issue and require explicit gates without global blocking metadata.', async () => ({ current: await built.context.records.get(issue.logicalId, namespace) }), [
    ['explicit affected gate', ({ output }) => output.current.payload.affectedGates.length === 1 && output.current.payload.affectedGates[0] === 'requirements-ready'],
    ['no global block flag', ({ output }) => output.current.payload.globalBlock === undefined],
  ], ['P9_19_I3']);

  const beforeRejections = await countState();
  await step('N1', 'Reject stale lifecycle transition', 'Submit the original version after successors exist and prove no mutation.', async () => {
    try { await command.run(transitionInput({ expectedVersion: 1, sourceIdempotencyKey: `stale-${suffix}`, nextState: 'resolved' }), built.context); return { unexpectedSuccess: true }; }
    catch (error) { return { rejection: safe(error), before: beforeRejections, after: await countState() }; }
  }, [
    ['stale rejection', ({ output }) => output.rejection.reasonCode === 'VERSION_CONFLICT'],
    ['unchanged state', ({ output }) => JSON.stringify(output.before) === JSON.stringify(output.after)],
  ], ['P9_19_I2', 'P9_19_UC16']);

  await step('N2', 'Reject agent authority', 'Reject an agent attempt to resolve the issue before any persistence.', async () => {
    try { await command.run(transitionInput({ expectedVersion: 3, nextState: 'resolved', authority: { kind: 'agent', id: 'planner' }, sourceIdempotencyKey: `agent-${suffix}` }), built.context); return { unexpectedSuccess: true }; }
    catch (error) { return { rejection: safe(error) }; }
  }, [['agent authority rejection', ({ output }) => output.rejection.reasonCode === 'AUTHORITY_INVALID']], ['P9_19_I2', 'P9_19_UC16']);

  await step('N2R', 'Read after lifecycle rejections', 'Require rejected transitions to leave only the three accepted immutable versions and no relationship writes.', async () => ({
    counts: await countState(), history: await built.context.records.getHistory(issue.logicalId, namespace),
  }), [
    ['accepted history only', ({ output }) => output.history.length === 3 && output.history.every((record) => ['active', 'review-required', 'expired'].includes(record.payload.state))],
    ['no rejected side effect beyond accepted successors', ({ output }) => output.counts.versions === baseline.versions + 3 && output.counts.relationships === baseline.relationships + 3],
  ], ['P9_19_I2', 'P9_19_UC41']);
}

async function teardown() {
  if (built) await built.context.namespaces.delete(namespace, true).catch(() => undefined);
  if (built) await built.close().catch(() => undefined);
  const check = new PostgresStorageProvider(config);
  try {
    await check.migrate();
    await step('T1', 'Tear down lifecycle fixture', 'Delete only the generated P9-19 namespace.', async () => ({ namespace }), [
      ['generated namespace', ({ output }) => output.namespace.startsWith('p919_')],
    ], ['P9_19_SCOPE']);
    await step('T2', 'Prove lifecycle fixture absence', 'Require namespace, records, relationships, and versions to be absent after teardown.', async () => ({
      namespaces: await check.query('SELECT name FROM namespaces WHERE name = $1', [namespace]),
      records: await check.query('SELECT logical_id FROM logical_records WHERE namespace = $1', [namespace]),
      versions: await check.query('SELECT record_id FROM record_versions WHERE namespace = $1', [namespace]),
      relationships: await check.query('SELECT relationship_id FROM relationships WHERE namespace = $1', [namespace]),
    }), [['all state absent', ({ output }) => Object.values(output).every((rows) => rows.length === 0)]], ['P9_19_SCOPE']);
  } finally { await check.close(); }
}

try { await main(); }
catch (error) { console.error(`P9-19 audit setup/run failure: ${error instanceof Error ? error.stack : String(error)}`); }
finally { try { await teardown(); } catch (error) { console.error(`P9-19 audit teardown failure: ${error instanceof Error ? error.stack : String(error)}`); } }

let success = true;
for (const result of steps.values()) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title}`); success &&= result.passed; }
for (const [id, invariant] of Object.entries(invariants)) {
  const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed);
  console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}] — ${invariant.description}`);
  success &&= proven;
}
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);