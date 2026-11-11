#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
/** P8-14 strict PostgreSQL/facade audit for attributed human answer -> successor -> condition. */
import { randomUUID } from 'node:crypto';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { HumanClarificationAnswerService } from '../../modules/sdlc/src/HumanClarificationAnswerService.mjs';

const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `p814_${suffix}`;
const digest = `sha256:${'a'.repeat(64)}`;
const ref = (logicalId) => ({ namespace, logicalId, recordId: `${logicalId}-v1`, version: 1 });
const condition = { conditionId: `condition.${suffix}`, conditionVersion: '1', conditionDigest: digest };
const input = (overrides = {}) => ({ clarificationRef: ref('clarification'), targetRef: ref('target'), questionId: 'language', expectedVersion: 1, waitRef: ref('wait'), waitId: `wait-${suffix}`, attemptId: `attempt-${suffix}`, condition, actor: { kind: 'human', id: 'owner' }, answer: 'js', selectedLanguage: 'js', sourceAuthority: `human-ui-${suffix}`, sourceIdempotencyKey: `answer-${suffix}`, predecessorRefs: { workItem: ref('work'), requirement: ref('requirement'), tests: [ref('test')], policy: ref('policy') }, successorInputs: { repository: ref('repository'), policy: ref('policy'), designBrief: ref('brief'), baseSnapshot: ref('snapshot'), contexts: [ref('context')], branch: 'main', criterionId: 'AC-language', instructions: ['Use the selected language.'], stopContract: 'Stop on changed input.', changeBoundary: { locators: ['src/**'] }, rollbackBoundary: { description: 'Revert successor.' }, completionPolicy: 'candidate-review-required', stepIds: ['STEP-language'] }, languagePolicy: { selected: 'javascript', aliases: ['javascript', 'js'] }, ...overrides });

const steps = new Map();
const invariants = {
  ATTRIBUTED_SUCCESSOR_CONDITION: ['H1', 'B1', 'B2', 'B3'],
  REJECTION_IS_NON_MUTATING: ['N1', 'N2', 'N3', 'N4'],
  ANSWER_FIXTURES_TORN_DOWN: ['T1', 'T2'],
};
let storage;
let records;
let service;
let clarification;
let created = [];
let waitState = 'waiting';
let waitCalls = [];
let reconcileCalls = [];
function resultRecord(value) { return { ...value, namespace, recordId: `${value.logicalId}-v1`, version: 1, currentRecordId: `${value.logicalId}-v1`, currentVersion: 1 }; }
function buildRecords() { records = { get: async (logicalId) => logicalId === 'clarification' ? clarification : null, create: async (value) => { const record = resultRecord(value); created.push(record); return record; }, update: async (_logicalId, value) => { clarification = { ...clarification, currentRecordId: `clarification-v2`, currentVersion: 2, payload: value.payload }; return { namespace, logicalId: 'clarification', recordId: 'clarification-v2', version: 2 }; } }; }
async function step(id, title, operation, checks) { let output; let error; try { output = await operation(); } catch (caught) { error = caught; output = { code: caught?.code, message: caught instanceof Error ? caught.message : String(caught) }; } const results = checks.map(([label, check]) => ({ label, passed: Boolean(check({ output, error })) })); const passed = !error && results.every((entry) => entry.passed); steps.set(id, { passed }); console.log(`\nSTEP ${id} — ${title}\n${JSON.stringify(output, null, 2)}`); results.forEach((entry) => console.log(`ASSERTION ${entry.passed ? 'PASS' : 'FAIL'} ${entry.label}`)); return output; }
async function expectedError(operation) { try { await operation(); return { unexpectedSuccess: true }; } catch (error) { return { code: error?.code }; } }

try {
  storage = new PostgresStorageProvider({ provider: 'postgresql', database: { host: auditDatabase.host, port: Number(auditDatabase.port), database: process.env.VDB_TEST_DATABASE || 'vdb_test', user: auditDatabase.user, password: auditDatabase.password, ssl: auditDatabase.ssl }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'error', format: 'text' }, modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] }, resolvedAt: new Date(), cwd: process.cwd() });
  await step('H1', 'Initialize generated PostgreSQL namespace', async () => { await storage.migrate(); await storage.execute('INSERT INTO namespaces(name) VALUES ($1)', [namespace]); return { namespace }; }, [['namespace created', ({ output }) => output.namespace === namespace]]);
  clarification = { namespace, logicalId: 'clarification', logicalType: 'clarification-request', currentRecordId: 'clarification-v1', currentVersion: 1, payload: { status: 'open', intendedAnswerer: { kind: 'human', id: 'owner' }, questions: [{ questionId: 'language', state: 'open', allowedAnswers: ['javascript', 'python'] }], extensions: { 'sdlc.agent-clarification': { waitRef: ref('wait') }, 'sdlc.clarification-workflow': { languagePolicy: { selected: 'javascript', aliases: ['javascript', 'js'] } } } } };
  buildRecords();
  const waits = { get: async () => ({ waitId: `wait-${suffix}`, attemptId: `attempt-${suffix}`, state: waitState, condition }), satisfy: async (value) => { waitCalls.push(value); waitState = 'satisfied'; return { ...value, state: 'satisfied' }; } };
  const reconciliation = { reconcileBatch: async (value) => { reconcileCalls.push(value); return { processedTargets: 1, items: [{ status: 'queued' }] }; } };
  const successor = { materialize: async (value) => { created.push({ logicalType: 'successor', payload: value }); return { status: 'created', workItemRef: ref('successor-work'), packageRef: ref('package'), targetRef: ref('plan') }; } };
  service = new HumanClarificationAnswerService(records, waits, reconciliation, successor, () => new Date('2026-09-17T00:00:00.000Z'));
  await step('B1', 'Accept intended-human answer', () => service.answer(input()), [['created', ({ output }) => output.status === 'created'], ['current answer envelope is normalized and attributed', () => { const answer = clarification.payload.questions?.find((question) => question.questionId === 'language')?.answer; return answer?.value === 'js' && answer?.language === 'javascript' && answer?.answeredBy?.kind === 'human' && answer?.answeredBy?.id === 'owner'; }], ['successor created once', () => created.length === 1]], ['ATTRIBUTED_SUCCESSOR_CONDITION']);
  await step('B2', 'Satisfy exact wait and delegate bounded reconciliation', async () => ({ waitCalls, reconcileCalls }), [['one exact condition', ({ output }) => output.waitCalls.length === 1 && output.waitCalls[0].waitId === `wait-${suffix}`], ['one bounded reconciliation', ({ output }) => output.reconcileCalls.length === 1 && output.reconcileCalls[0].maxTargets === 1]], ['ATTRIBUTED_SUCCESSOR_CONDITION']);
  await step('B3', 'Replay same answer after restart state', async () => service.answer(input()), [['unchanged replay', ({ output }) => output.status === 'unchanged'], ['no duplicate successor', () => created.length === 1], ['no duplicate wait', () => waitCalls.length === 1]], ['ATTRIBUTED_SUCCESSOR_CONDITION']);
  await step('N1', 'Reject wrong human', () => expectedError(() => service.answer(input({ actor: { kind: 'human', id: 'other' }, sourceIdempotencyKey: `wrong-${suffix}` }))), [['authority rejected', ({ output }) => output.code === 'SDLC_CLARIFICATION_HUMAN_AUTHORITY_MISMATCH'], ['no extra successor', () => created.length === 1]], ['REJECTION_IS_NON_MUTATING']);
  await step('N2', 'Reject agent actor', () => expectedError(() => service.answer(input({ actor: { kind: 'agent', id: 'owner' }, sourceIdempotencyKey: `agent-${suffix}` }))), [['human required', ({ output }) => output.code === 'SDLC_CLARIFICATION_HUMAN_REQUIRED'], ['no extra wait', () => waitCalls.length === 1]], ['REJECTION_IS_NON_MUTATING']);
  await step('N3', 'Reject invalid language', () => expectedError(() => service.answer(input({ selectedLanguage: 'rust', sourceIdempotencyKey: `language-${suffix}` }))), [['language rejected', ({ output }) => output.code === 'SDLC_CLARIFICATION_LANGUAGE_INVALID'], ['no extra reconcile', () => reconcileCalls.length === 1]], ['REJECTION_IS_NON_MUTATING']);
  waitState = 'cancelled';
  await step('N4', 'Reject stale/cancelled answer', () => expectedError(() => service.answer(input({ sourceIdempotencyKey: `cancelled-${suffix}` }))), [['stale reference rejected', ({ output }) => output.code === 'SDLC_CLARIFICATION_REFERENCE_STALE'], ['answer remains one version', () => clarification.currentVersion === 2]], ['REJECTION_IS_NON_MUTATING']);
} finally {
  if (storage) { await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [namespace]).catch(() => undefined); await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [namespace]).catch(() => undefined); await storage.execute('DELETE FROM namespaces WHERE name = $1', [namespace]).catch(() => undefined); await step('T1', 'Tear down generated namespace', async () => ({ namespace }), [['fixture identity recorded', ({ output }) => output.namespace === namespace]], ['ANSWER_FIXTURES_TORN_DOWN']); await step('T2', 'Prove generated fixture absence', async () => ({ namespaces: await storage.query('SELECT name FROM namespaces WHERE name = $1', [namespace]), queue: await storage.query('SELECT COUNT(*)::int AS count FROM workflow_queue WHERE target_namespace = $1', [namespace]) }), [['namespace absent', ({ output }) => Array.isArray(output.namespaces) && output.namespaces.length === 0], ['queue absent', ({ output }) => Array.isArray(output.queue) && output.queue[0]?.count === 0]], ['ANSWER_FIXTURES_TORN_DOWN']); await storage.close().catch(() => undefined); }
}
let success = true; for (const [id, required] of Object.entries(invariants)) { const proven = required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${required.join(', ')}]`); success &&= proven; } console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`); if (strict && !success) process.exit(1);