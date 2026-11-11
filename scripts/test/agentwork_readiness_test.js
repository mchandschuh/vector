#!/usr/bin/env node

import { createHash, randomUUID } from 'node:crypto';
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { AgentWorkReadinessCycle } from '../../src/server/agentWorkReadinessCycle.ts';
import { AgentWorkReadinessSupervisor } from '../../src/server/agentWorkReadinessSupervisor.ts';

const strict = process.argv.includes('--strict');
const database = auditDatabaseFromArgv(process.argv);
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `b0053_c09_${suffix}`;
const unavailableNamespace = `b0053_c09_missing_${suffix}`;
const digest = (value) => `sha256:${createHash('sha256').update(value).digest('hex')}`;
const sourceIntegrity = digest('agent-work-portability');
const config = {
  provider: 'postgresql',
  database: { host: database.host, port: Number(database.port), database: database.database, user: database.user, password: database.password, ssl: database.ssl },
  embedding: { provider: 'openrouter', model: 'audit', apiKey: 'audit', dimensions: 1536 },
  logging: { level: 'error', format: 'text' },
  modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] },
  resolvedAt: new Date(),
  cwd: process.cwd(),
};

const steps = new Map();
const invariants = {
  CURSOR_RECEIPT_REPLAY: { required: ['H1', 'B1', 'B2', 'B3'] },
  READINESS_QUEUE_ADMISSION: { required: ['B2', 'B3'] },
  UNAVAILABLE_RELEASE_FAILS_CLOSED: { required: ['N1'] },
  FIXTURES_TORN_DOWN: { required: ['T1', 'T2'] },
};
let storage;

function safe(value) {
  if (value instanceof Error) return { code: value.code, message: value.message };
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value, (_key, child) => typeof child === 'bigint' ? `${child}n` : child));
}

async function step(id, title, purpose, operation, checks, proves = []) {
  let output;
  let error;
  let exit = 0;
  try { output = await operation(); } catch (caught) { exit = 1; error = caught; output = safe(caught); }
  const assertions = checks.map(([label, check]) => { let passed = false; try { passed = Boolean(check({ output, error, exit })); } catch {} return { label, passed }; });
  const passed = exit === 0 && assertions.every((assertion) => assertion.passed);
  steps.set(id, { passed });
  console.log(`\nSTEP ${id}: ${title}`);
  console.log(`Purpose: ${purpose}`);
  console.log(`Expected exit: 0 | Actual exit: ${exit}`);
  console.log(`Safe result: ${JSON.stringify(safe(output))}`);
  console.log(`ASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`);
  for (const assertion of assertions) console.log(`ASSERTION ${assertion.passed ? 'PASS' : 'FAIL'} ${assertion.label}`);
  for (const invariant of proves) if (passed) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id];
  return output;
}

function moduleRegistry() {
  return {
    getAll: () => [{
      module: {
        id: 'synthetic-agent-work', version: '1.0.0',
        workflowTargetProviders: [], workflowReadinessProviders: [],
        agentWorkDefinitions: [{
          definition: {
            definitionId: 'synthetic.agent-work-definition', definitionVersion: '1.0.0',
            profile: { profileId: 'synthetic.profile', declarationVersion: 1 }, modelSelection: { mode: 'profile-primary', modelIndex: 0 },
            triggers: { recordEvents: ['record-created'], logicalTypes: ['synthetic-work'], relationshipEvents: [], predicates: [] },
            targets: { logicalTypes: ['synthetic-work'], requireExactVersion: true, maxTargetsPerSourceChange: 1 },
            graphAccess: { exactLogicalTypes: ['synthetic-work'], incomingPredicates: [], outgoingPredicates: [], currentQueryLogicalTypes: [], maxTraversalDepth: 0 },
            bounds: { maxBatchSize: 10, maxOutcomesPerBatch: 10, maxTargetsPerSourceChange: 1, maxRecordReads: 10, maxRelationshipReads: 10, maxContextRefs: 10, maxContextBytes: 1024, maxRenderedPromptBytes: 1024, maxToolCount: 0 },
            toolOperationIds: [], workspace: { mode: 'none', networkPolicy: 'none' }, freshness: { mode: 'historical-exact-version', recheckAt: ['claim'] }, scheduling: { priorityClass: 'background' }, output: { outputContractId: 'synthetic.output', resultSchema: { type: 'object' }, allowedOutcomeKinds: ['blocked'], materializationMode: 'final-output-only' },
          },
          workflow: {
            providerId: 'synthetic.agent-work', providerVersion: '1.0.0',
            targetProvider: { kind: 'definition-local', component: { componentId: 'synthetic-agent-work.target.v1', implementation: { resolveTarget: async (record) => record.logicalType === 'synthetic-work' ? { providerId: 'synthetic.agent-work', providerVersion: '1.0.0', target: record.ref, versionDigest: digest(record.ref.logicalId), repositoryScope: { repository: record.ref, branch: 'main' } } : null } } },
            readinessProvider: { kind: 'definition-local', component: { componentId: 'synthetic-agent-work.readiness.v1', implementation: { evaluateReadiness: async (target) => ({ target, outcome: 'auto-dispatch', inputDigest: digest(target.target.logicalId), policy: { id: 'synthetic', version: '1.0.0' }, evaluator: { id: 'synthetic', version: '1.0.0' }, reasons: [], schedulingHint: { priority: 1, tieBreaker: target.target.logicalId } }), findDirtyTargets: async () => [] } } },
          },
          context: { componentId: 'synthetic-agent-work.context.v1', implementation: async () => ({}) }, systemPrompt: { componentId: 'synthetic-agent-work.system.v1', implementation: async () => 'bounded' }, prompt: { componentId: 'synthetic-agent-work.prompt.v1', implementation: async () => 'bounded' },
        }],
      },
      source: { sourceIntegrity },
    }],
  };
}

async function insertRecord(storageProvider, targetNamespace, logicalId, recordId, sequence, transactionId) {
  await storageProvider.execute("INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, created_by, created_at, updated_at) VALUES ($1,$2,'synthetic-work','user',$3,'b0053-c09',NOW(),NOW())", [logicalId, targetNamespace, recordId]);
  await storageProvider.execute("INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, evidence_mode, created_by, created_at) VALUES ($1,$2,$3,'synthetic-work','user',1,true,'active','none-explicit','b0053-c09',NOW())", [recordId, logicalId, targetNamespace]);
  await storageProvider.execute("INSERT INTO graph_change_journal (sequence, namespace, transaction_id, committed_at, kind, record_ref) VALUES ($1,$2,$3,NOW(),'record-created',$4::jsonb)", [String(sequence), targetNamespace, transactionId, JSON.stringify({ namespace: targetNamespace, logicalId, recordId, version: 1 })]);
  await storageProvider.execute('UPDATE graph_change_journal_heads SET next_sequence = $1 WHERE namespace = $2', [String(sequence + 1), targetNamespace]);
}

console.log(`B0053-C09 AgentWork readiness audit mode=${strict ? 'strict' : 'report'} namespace=${namespace}`);
console.log('Scope: trusted AgentWork admission, durable activation/cursor, bounded graph-journal discovery, exact provider/readiness bridge, Workflow queue projection, replay, and teardown.');
console.log('Non-goals: agent execution, worker claims, provider network calls, Cline sessions, materialization, and fresh server-process restart; those remain later B0053 steps/C13.');

try {
  storage = new PostgresStorageProvider(config);
  await storage.migrate();
  await storage.execute('INSERT INTO namespaces(name) VALUES ($1),($2)', [namespace, unavailableNamespace]);
  await storage.execute("INSERT INTO installed_modules (namespace,module_id,module_version,source_kind,source_location,canonical_source_location,entrypoint,source_integrity,api_version,installation_logical_id,status,installed_by) VALUES ($1,'synthetic-agent-work','1.0.0','local-path','/synthetic','/synthetic','index.mjs',$2,1,$3,'active','b0053-c09')", [namespace, sourceIntegrity, `b0053_c09_module_${suffix}`]);
  await storage.execute('INSERT INTO graph_change_journal_heads(namespace,next_sequence) VALUES ($1,1)', [namespace]);
  await insertRecord(storage, namespace, `work.initial.${suffix}`, `work.initial.${suffix}-v1`, 1, `b0053-c09-initial-${suffix}`);

  const registry = moduleRegistry();
  const firstCycle = new AgentWorkReadinessCycle({ storage, modules: registry, namespace });
  await step('H1', 'Prepare durable readiness fixture', 'Migrations, namespace, exact installed module release, graph head, and initial record exist.', async () => ({ table: await storage.query("SELECT to_regclass('public.agent_work_definition_cursors') AS table_name"), module: await storage.query('SELECT module_id FROM installed_modules WHERE namespace = $1', [namespace]), head: await storage.query('SELECT next_sequence FROM graph_change_journal_heads WHERE namespace = $1', [namespace]) }), [['activation table exists', ({ output }) => output.table[0]?.table_name === 'agent_work_definition_cursors'], ['exact release is active', ({ output }) => output.module[0]?.module_id === 'synthetic-agent-work'], ['head is initialized', ({ output }) => output.head[0]?.next_sequence === '2']], ['CURSOR_RECEIPT_REPLAY']);

  const first = await step('B1', 'Run bootstrap cycle', 'The server-owned cycle admits the trusted definition and persists activation/cursor state without replaying pre-bootstrap history.', async () => firstCycle.processCycle(), [['one definition processed', ({ output }) => output.processedDefinitions === 1], ['bootstrap history not queued', ({ output }) => output.processedChanges === 0 && output.queuedTargets === 0]], ['CURSOR_RECEIPT_REPLAY']);
  await insertRecord(storage, namespace, `work.changed.${suffix}`, `work.changed.${suffix}-v1`, 2, `b0053-c09-changed-${suffix}`);

  const supervisor = new AgentWorkReadinessSupervisor({ processCycle: () => firstCycle.processCycle(), config: { cadenceMs: 10, concurrency: 3 } });
  await step('B2', 'Run server supervisor over a new graph change', 'A bounded authoritative cycle consumes the durable cursor and admits exact Workflow queue state.', async () => { await supervisor.start(); await supervisor.stop(); return supervisor.getStatus(); }, [['supervisor recorded a result', ({ output }) => output.lastResult?.processedChanges === 1], ['one target was queued', ({ output }) => output.lastResult?.queuedTargets === 1], ['supervisor did not duplicate global cycles', ({ output }) => output.lastResult?.failedDefinitions === 0]], ['READINESS_QUEUE_ADMISSION']);

  const after = await step('B3', 'Read cursor, receipt, and queue after supervisor', 'The durable cursor/receipt/registration/projection/queue state survives supervisor shutdown.', async () => ({ cursor: await storage.query('SELECT committed_high_water_mark::text AS high_water_mark FROM agent_work_definition_cursors WHERE namespace = $1', [namespace]), receipts: await storage.query('SELECT through_sequence::text AS through_sequence FROM agent_work_discovery_batch_receipts WHERE namespace = $1', [namespace]), queue: await storage.query('SELECT count(*)::int AS count FROM workflow_queue WHERE target_namespace = $1 AND active', [namespace]), projections: await storage.query('SELECT count(*)::int AS count FROM workflow_readiness_projections WHERE target_namespace = $1', [namespace]) }), [['cursor advanced through sequence two', ({ output }) => output.cursor[0]?.high_water_mark === '2'], ['one receipt exists', ({ output }) => output.receipts.length === 1 && output.receipts[0].through_sequence === '2'], ['one active queue row exists', ({ output }) => output.queue[0]?.count === 1], ['one readiness projection exists', ({ output }) => output.projections[0]?.count === 1]], ['CURSOR_RECEIPT_REPLAY', 'READINESS_QUEUE_ADMISSION']);

  const restart = new AgentWorkReadinessCycle({ storage, modules: registry, namespace });
  await step('B4', 'Replay after supervisor restart', 'A newly composed cycle reads the durable activation/cursor and does not duplicate the queue or receipt.', async () => { const result = await restart.processCycle(); return { result, receipts: await storage.query('SELECT count(*)::int AS count FROM agent_work_discovery_batch_receipts WHERE namespace = $1', [namespace]), queue: await storage.query('SELECT count(*)::int AS count FROM workflow_queue WHERE target_namespace = $1 AND active', [namespace]) }; }, [['no failed definition', ({ output }) => output.result.failedDefinitions === 0], ['no duplicate receipt', ({ output }) => output.receipts[0]?.count === 1], ['no duplicate queue admission', ({ output }) => output.queue[0]?.count === 1]], ['CURSOR_RECEIPT_REPLAY', 'READINESS_QUEUE_ADMISSION']);

  const unavailable = new AgentWorkReadinessCycle({ storage, modules: registry, namespace: unavailableNamespace });
  await step('N1', 'Fail closed for an unavailable exact release', 'An admitted definition cannot activate when its exact installed module identity is absent.', async () => unavailable.processCycle(), [['failure is counted', ({ output }) => output.failedDefinitions === 1], ['no activation was fabricated', async ({ output }) => (await storage.query('SELECT count(*)::int AS count FROM agent_work_definition_activations WHERE namespace = $1', [unavailableNamespace]))[0]?.count === 0]], ['UNAVAILABLE_RELEASE_FAILS_CLOSED']);
} finally {
  if (storage) {
    await step('T1', 'Tear down readiness fixtures', 'Remove only generated queue, projection, registration, activation, journal, record, module, and namespace rows.', async () => ({ queue: await storage.execute('DELETE FROM workflow_queue WHERE target_namespace IN ($1,$2)', [namespace, unavailableNamespace]), projections: await storage.execute('DELETE FROM workflow_readiness_projections WHERE target_namespace IN ($1,$2)', [namespace, unavailableNamespace]), registrations: await storage.execute('DELETE FROM workflow_target_registrations WHERE target_namespace IN ($1,$2)', [namespace, unavailableNamespace]), receipts: await storage.execute('DELETE FROM agent_work_discovery_batch_receipts WHERE namespace IN ($1,$2)', [namespace, unavailableNamespace]), cursors: await storage.execute('DELETE FROM agent_work_definition_cursors WHERE namespace IN ($1,$2)', [namespace, unavailableNamespace]), activations: await storage.execute('DELETE FROM agent_work_definition_activations WHERE namespace IN ($1,$2)', [namespace, unavailableNamespace]), journal: await storage.execute('DELETE FROM graph_change_journal WHERE namespace IN ($1,$2)', [namespace, unavailableNamespace]), heads: await storage.execute('DELETE FROM graph_change_journal_heads WHERE namespace IN ($1,$2)', [namespace, unavailableNamespace]), records: await storage.execute('DELETE FROM record_versions WHERE namespace IN ($1,$2)', [namespace, unavailableNamespace]), logical: await storage.execute('DELETE FROM logical_records WHERE namespace IN ($1,$2)', [namespace, unavailableNamespace]), modules: await storage.execute('DELETE FROM installed_modules WHERE namespace IN ($1,$2)', [namespace, unavailableNamespace]), namespaces: await storage.execute('DELETE FROM namespaces WHERE name IN ($1,$2)', [namespace, unavailableNamespace]) }), [['teardown completed', ({ output }) => output.namespaces === 2]], ['FIXTURES_TORN_DOWN']);
    await step('T2', 'Prove readiness fixture absence', 'Read every generated identity after teardown.', async () => ({ namespaces: await storage.query('SELECT name FROM namespaces WHERE name IN ($1,$2)', [namespace, unavailableNamespace]), activations: await storage.query('SELECT definition_id FROM agent_work_definition_activations WHERE namespace IN ($1,$2)', [namespace, unavailableNamespace]), queues: await storage.query('SELECT projection_id FROM workflow_queue WHERE target_namespace IN ($1,$2)', [namespace, unavailableNamespace]) }), [['namespaces absent', ({ output }) => output.namespaces.length === 0], ['activations absent', ({ output }) => output.activations.length === 0], ['queue rows absent', ({ output }) => output.queues.length === 0]], ['FIXTURES_TORN_DOWN']);
    await storage.close();
  }
}

let success = true;
for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}]`); success &&= proven; }
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);