#!/usr/bin/env node

import { randomUUID, createHash } from 'node:crypto';
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { PostgresWorkflowProfileRepository } from '../../src/core/workflow/PostgresWorkflowProfileRepository.ts';
import { WorkflowProfileService } from '../../src/core/workflow/WorkflowProfileService.ts';
import { PostgresWorkflowWorkerRepository } from '../../src/core/workflow/WorkflowWorkerRepository.ts';
import { WorkflowWorkerService } from '../../src/core/workflow/WorkflowWorkerService.ts';

const strict = process.argv.includes('--strict');
const db = auditDatabaseFromArgv(process.argv);
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const worker = `b0053-c10-worker-${suffix}`;
const authority = `b0053-c10-audit-${suffix}`;
const digest = (value) => `sha256:${createHash('sha256').update(value).digest('hex')}`;
const profileId = `b0053.c10.profile.${suffix}`;
const config = { provider: 'postgresql', database: { host: db.host, port: Number(db.port), database: db.database, user: db.user, password: db.password, ssl: db.ssl }, embedding: { provider: 'openrouter', model: 'audit', apiKey: 'audit', dimensions: 1536 }, logging: { level: 'error', format: 'text' }, modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] }, resolvedAt: new Date(), cwd: process.cwd() };
const steps = new Map();
const invariants = { REGISTRATION_FENCING: { required: ['H1', 'B1', 'B2', 'N1', 'N2'] }, SECRET_FREE_ADMISSION: { required: ['B1', 'N3'] }, FIXTURES_TORN_DOWN: { required: ['T1', 'T2'] } };
let storage;
function safe(value) { if (value instanceof Error) return { code: value.code, reasonCode: value.reasonCode, message: value.message }; return value; }
async function step(id, title, purpose, operation, checks, proves = []) { let output; let error; let exit = 0; try { output = await operation(); } catch (caught) { exit = 1; error = caught; output = safe(caught); } const assertions = checks.map(([label, test]) => { let passed = false; try { passed = Boolean(test({ output, error, exit })); } catch {} return { label, passed }; }); const passed = exit === 0 && assertions.every((assertion) => assertion.passed); steps.set(id, { passed }); for (const invariant of proves) if (passed) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id]; console.log(`\nSTEP ${id}: ${title}\nPurpose: ${purpose}\nExpected exit: 0 | Actual exit: ${exit}\nSafe result: ${JSON.stringify(safe(output))}\nASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`); assertions.forEach((assertion) => console.log(`ASSERTION ${assertion.passed ? 'PASS' : 'FAIL'} ${assertion.label}`)); return output; }
async function expectedFailure(operation) { try { await operation(); return { unexpectedSuccess: true }; } catch (error) { return safe(error); } }
function profile() { return { profileId, declarationVersion: 1, roleId: 'b0053.c10.worker', capabilityIds: ['cap.read'], allowedToolOperationIds: [], agentSettings: { systemPrompt: 'Bounded worker audit profile.', modelChain: [{ provider: 'audit', model: 'audit' }] }, runnerConstraints: {}, filesystemPosture: 'none', networkPosture: 'none', outputContractId: 'b0053.c10.output', moduleId: 'synthetic-agent-work', moduleVersion: '1.0.0', sourceAuthority: authority, sourceIdempotencyKey: `${authority}:profile` }; }
function registration(overrides = {}) { return { workerInstance: worker, profileReferences: [{ profileId, declarationVersion: 1 }], grantedCapabilityIds: ['cap.read'], safeMetadata: { runnerVersion: 'audit', hostClass: 'test' }, sourceAuthority: authority, sourceIdempotencyKey: `${authority}:worker`, expiresInMs: 60_000, ...overrides }; }

console.log(`B0053-C10 worker control audit mode=${strict ? 'strict' : 'report'} worker=${worker}`);
console.log('Scope: durable registration, exact profile/grant admission, renewal/replacement fencing, secret-free metadata, and teardown.');
console.log('Non-goals: fresh worker process, provider execution, claim of an actual queued agent attempt, and worker restart; those remain B0053-C11/C13.');
try {
  storage = new PostgresStorageProvider(config); await storage.migrate();
  const profiles = new WorkflowProfileService(new PostgresWorkflowProfileRepository(storage));
  const workers = new WorkflowWorkerService(profiles, new PostgresWorkflowWorkerRepository(storage));
  await step('H1', 'Verify worker-control tables', 'Fresh migration provides generic profile and worker registration persistence.', async () => ({ profiles: await storage.query("SELECT to_regclass('public.workflow_profile_declarations') AS table_name"), workers: await storage.query("SELECT to_regclass('public.workflow_worker_registrations') AS table_name") }), [['profile table exists', ({ output }) => output.profiles[0]?.table_name === 'workflow_profile_declarations'], ['worker table exists', ({ output }) => output.workers[0]?.table_name === 'workflow_worker_registrations']], ['REGISTRATION_FENCING']);
  await profiles.declare(profile());
  const first = await step('B1', 'Register exact worker generation', 'Registration resolves an exact enabled profile and persists only safe metadata.', async () => workers.register(registration()), [['created generation one', ({ output }) => output.status === 'created' && output.registration.registrationGeneration === 1], ['safe metadata retained', ({ output }) => output.registration.safeMetadata.hostClass === 'test']], ['REGISTRATION_FENCING', 'SECRET_FREE_ADMISSION']);
  await step('B2', 'Renew active worker generation', 'Renewal requires the active generation and extends its bounded expiry.', async () => workers.renew({ workerInstance: worker, registrationGeneration: first.registration.registrationGeneration, sourceAuthority: authority, sourceIdempotencyKey: `${authority}:renew`, expiresInMs: 60_000 }), [['renewed active generation', ({ output }) => output.registrationGeneration === 1 && output.lifecycle === 'active']], ['REGISTRATION_FENCING']);
  await step('N1', 'Reject second active generation without replacement', 'A competing worker generation cannot silently impersonate the active identity.', async () => expectedFailure(() => workers.register(registration({ registrationGeneration: 2, sourceIdempotencyKey: `${authority}:conflict` }))), [['stable active conflict', ({ output }) => output.reasonCode === 'WORKFLOW_WORKER_ALREADY_ACTIVE']], ['REGISTRATION_FENCING']);
  await step('N2', 'Replace active generation explicitly', 'Replacement revokes the prior generation before admitting the new exact identity.', async () => { const replaced = await workers.register(registration({ registrationGeneration: 2, sourceIdempotencyKey: `${authority}:replacement`, replaceActive: true })); return { replaced: replaced.registration.registrationGeneration, old: await storage.query("SELECT lifecycle FROM workflow_worker_registrations WHERE worker_instance = $1 AND registration_generation = 1", [worker]) }; }, [['generation two active', ({ output }) => output.replaced === 2], ['generation one replaced', ({ output }) => output.old[0]?.lifecycle === 'replaced']], ['REGISTRATION_FENCING']);
  await step('N3', 'Reject secret-like metadata', 'Admission rejects credentials and token-like fields before persistence.', async () => expectedFailure(() => workers.register(registration({ registrationGeneration: 3, sourceIdempotencyKey: `${authority}:secret`, safeMetadata: { apiKey: 'should-not-persist' } }))), [['secret metadata rejected', ({ output }) => output.reasonCode === 'WORKFLOW_WORKER_SECRET_METADATA']], ['SECRET_FREE_ADMISSION']);
} finally {
  if (storage) {
    await step('T1', 'Tear down worker fixtures', 'Delete generated worker registrations and profile declaration.', async () => ({ workers: await storage.execute('DELETE FROM workflow_worker_registrations WHERE worker_instance = $1', [worker]), profiles: await storage.execute('DELETE FROM workflow_profile_declarations WHERE profile_id = $1', [profileId]) }), [['worker/profile rows deleted', ({ output }) => output.workers >= 2 && output.profiles === 1]], ['FIXTURES_TORN_DOWN']);
    await step('T2', 'Prove worker fixture absence', 'Read back generated worker/profile identities after teardown.', async () => ({ workers: await storage.query('SELECT worker_instance FROM workflow_worker_registrations WHERE worker_instance = $1', [worker]), profiles: await storage.query('SELECT profile_id FROM workflow_profile_declarations WHERE profile_id = $1', [profileId]) }), [['worker rows absent', ({ output }) => output.workers.length === 0], ['profile rows absent', ({ output }) => output.profiles.length === 0]], ['FIXTURES_TORN_DOWN']);
    await storage.close();
  }
}
let success = true; for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}]`); success &&= proven; } console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`); if (strict && !success) process.exit(1);