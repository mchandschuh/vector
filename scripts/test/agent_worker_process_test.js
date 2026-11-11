#!/usr/bin/env node

import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { AgentWorkerProcess } from '../../src/runner/AgentWorkerProcess.ts';

const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const steps = new Map();
const invariants = {
  BOUNDED_ATTEMPT_LIFECYCLE: { required: ['H1', 'B1', 'B2', 'T1'] },
  REPLACEABLE_GENERATION: { required: ['N1'] },
  NO_LOCAL_AUTHORITY: { required: ['N2'] },
};

function safe(value) { if (value instanceof Error) return { code: value.code, message: value.message }; return value; }
async function step(id, title, purpose, operation, checks, proves = []) {
  let output; let error; let exit = 0;
  try { output = await operation(); } catch (caught) { exit = 1; error = caught; output = safe(caught); }
  const assertions = checks.map(([label, check]) => { let passed = false; try { passed = Boolean(check({ output, error, exit })); } catch {} return { label, passed }; });
  const passed = exit === 0 && assertions.every((assertion) => assertion.passed);
  steps.set(id, { passed });
  for (const invariant of proves) if (passed) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id];
  console.log(`\nSTEP ${id}: ${title}\nPurpose: ${purpose}\nExpected exit: 0 | Actual exit: ${exit}\nSafe result: ${JSON.stringify(safe(output))}\nASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`);
  assertions.forEach((assertion) => console.log(`ASSERTION ${assertion.passed ? 'PASS' : 'FAIL'} ${assertion.label}`));
  return output;
}

function fakeProtocol({ failAttempt = false } = {}) {
  let claimCount = 0;
  let stopped = false;
  const capability = { attemptId: `attempt-${suffix}`, leaseId: `lease-${suffix}`, claimToken: `token-${suffix}`, workerInstance: `worker-${suffix}`, expiresAt: '2099-01-01T00:00:00.000Z' };
  const manifest = { attemptId: capability.attemptId, profileId: 'profile', profileDeclarationVersion: 1, expiresAt: capability.expiresAt };
  return {
    register: async (request) => ({ status: 'created', registration: { workerInstance: request.workerInstance, registrationGeneration: request.registrationGeneration, lifecycle: 'active' } }),
    renew: async () => undefined,
    claim: async () => claimCount++ === 0 ? ({ claim: { status: 'created', attempt: { attemptId: capability.attemptId, state: 'leased', workerInstance: capability.workerInstance, sourceIdempotencyKey: 'claim', claimedAt: new Date().toISOString() }, capability }, manifest }) : null,
    heartbeat: async (request) => request.capability,
    complete: async () => { if (failAttempt) throw new Error('unexpected complete'); return { state: 'completed' }; },
    fail: async () => ({ state: 'failed' }),
    release: async () => ({ state: 'released' }),
    markExecutedNotRecorded: async () => ({ state: 'executed-not-recorded' }),
    attemptStatus: async () => null,
    get stopped() { return stopped; },
  };
}

console.log(`B0053-C11 agent worker process audit mode=${strict ? 'strict' : 'report'} suffix=${suffix}`);
console.log('Scope: fake-SDK bounded session lifecycle, remote protocol fencing, cleanup, generation replacement, and source authority boundaries.');
console.log('Non-goals: live provider execution, fresh PostgreSQL queue claim, and OS-level worker restart; C13 owns fresh process/recovery evidence.');

await step('H1', 'Verify worker source boundary', 'The worker process imports the remote protocol/runner boundary and does not import PostgreSQL or server composition.', async () => ({
  processSource: await readFile(new URL('../../src/runner/AgentWorkerProcess.ts', import.meta.url), 'utf8'),
}), [['no PostgreSQL import', ({ output }) => !output.processSource.includes("PostgresStorageProvider")], ['no server startup import', ({ output }) => !output.processSource.includes("startVectorServer")]], ['BOUNDED_ATTEMPT_LIFECYCLE']);
await step('H2', 'Verify worker has no local database configuration', 'The standalone worker entrypoint is remote-protocol configured and has no Vector database environment requirement.', async () => ({ entrypoint: await readFile(new URL('../../bin/vector-agent-worker.js', import.meta.url), 'utf8') }), [['no database environment', ({ output }) => !output.entrypoint.includes('VDB_DB_') && !output.entrypoint.includes('Postgres')]], ['NO_LOCAL_AUTHORITY']);

const completedProtocol = fakeProtocol();
const completedWorker = new AgentWorkerProcess({ protocol: completedProtocol, sdk: { create: async () => { throw new Error('SDK should be supplied by the injected test adapter'); } }, createAdapter: () => ({ run: async () => ({ rawCompletion: { status: 'completed' } }), cleanup: async () => true }), resolveRuntime: async () => ({ profileId: 'profile', declarationVersion: 1, roleId: 'role', agentSettings: { systemPrompt: 'safe', modelChain: [{ provider: 'audit', model: 'audit' }] } }), workerInstance: `worker-${suffix}`, registrationGeneration: 1, registerRequest: { profileReferences: [{ profileId: 'profile', declarationVersion: 1 }], grantedCapabilityIds: ['cap.read'], sourceAuthority: 'audit', sourceIdempotencyKey: 'registration-1', expiresInMs: 60_000 }, sleep: async () => new Promise((resolve) => setTimeout(resolve, 0)) });
const completedRun = completedWorker.start();
await step('B1', 'Complete one bounded fake attempt', 'The process registers, receives one remote claim, runs one adapter attempt, and submits one structured completion.', async () => { await new Promise((resolve) => setTimeout(resolve, 20)); await completedWorker.stop(); await completedRun; return completedWorker.getStatus(); }, [['one attempt completed', ({ output }) => output.completedAttempts === 1 && output.activeAttemptId === null], ['worker stopped cleanly', ({ output }) => output.running === false]], ['BOUNDED_ATTEMPT_LIFECYCLE']);

let cleaned = false;
const failingProtocol = fakeProtocol({ failAttempt: true });
const failingWorker = new AgentWorkerProcess({ protocol: failingProtocol, sdk: { create: async () => { throw new Error('unused'); } }, createAdapter: () => ({ run: async () => { throw new Error('provider secret=redacted'); }, cleanup: async () => { cleaned = true; return true; } }), resolveRuntime: async () => ({ profileId: 'profile', declarationVersion: 1, roleId: 'role', agentSettings: { systemPrompt: 'safe', modelChain: [{ provider: 'audit', model: 'audit' }] } }), workerInstance: `worker-${suffix}`, registrationGeneration: 1, registerRequest: { profileReferences: [{ profileId: 'profile', declarationVersion: 1 }], grantedCapabilityIds: ['cap.read'], sourceAuthority: 'audit', sourceIdempotencyKey: 'registration-fail', expiresInMs: 60_000 }, sleep: async () => new Promise((resolve) => setTimeout(resolve, 0)) });
const failingRun = failingWorker.start();
await step('B2', 'Fail and clean up an attempt', 'Provider/runtime failure is converted to a fenced failure and adapter cleanup remains bounded.', async () => { await new Promise((resolve) => setTimeout(resolve, 20)); await failingWorker.stop(); await failingRun; return { status: failingWorker.getStatus(), cleaned }; }, [['failure counted', ({ output }) => output.status.failedAttempts === 1], ['cleanup invoked', ({ output }) => output.cleaned === true], ['secret excluded', ({ output }) => !String(output.status.lastError).includes('redacted')]], ['BOUNDED_ATTEMPT_LIFECYCLE']);

const replacementProtocol = fakeProtocol();
const replacementWorker = new AgentWorkerProcess({ protocol: replacementProtocol, sdk: { create: async () => { throw new Error('unused'); } }, createAdapter: () => ({ run: async () => ({ rawCompletion: { status: 'completed' } }), cleanup: async () => true }), resolveRuntime: async () => ({ profileId: 'profile', declarationVersion: 1, roleId: 'role', agentSettings: { systemPrompt: 'safe', modelChain: [{ provider: 'audit', model: 'audit' }] } }), workerInstance: `worker-${suffix}`, registrationGeneration: 2, registerRequest: { profileReferences: [{ profileId: 'profile', declarationVersion: 1 }], grantedCapabilityIds: ['cap.read'], sourceAuthority: 'audit', sourceIdempotencyKey: 'registration-2', expiresInMs: 60_000 }, sleep: async () => new Promise((resolve) => setTimeout(resolve, 0)) });
const replacementRun = replacementWorker.start();
await step('N1', 'Start a replacement generation', 'A restartable replacement uses a new registration generation while retaining the same bounded loop.', async () => { await new Promise((resolve) => setTimeout(resolve, 20)); await replacementWorker.stop(); await replacementRun; return replacementWorker.getStatus(); }, [['generation is replaced', ({ output }) => output.registrationGeneration === 2], ['replacement completes', ({ output }) => output.completedAttempts === 1]], ['REPLACEABLE_GENERATION']);

await step('N2', 'Prove no local authority boundary', 'The worker process requires its protocol and injected runtime/SDK; the source contains no database or queue owner.', async () => ({ source: await readFile(new URL('../../src/runner/AgentWorkerProcess.ts', import.meta.url), 'utf8') }), [['no storage capability', ({ output }) => !/StorageProvider|Postgres|workflow_queue/.test(output.source)], ['protocol is injected', ({ output }) => output.source.includes('protocol: WorkerControlProtocol')]], ['NO_LOCAL_AUTHORITY']);
await step('T1', 'Close fake worker fixtures', 'All worker loops stop and no process-local attempt remains active.', async () => ({ completed: completedWorker.getStatus(), failed: failingWorker.getStatus(), replacement: replacementWorker.getStatus() }), [['all loops stopped', ({ output }) => !output.completed.running && !output.failed.running && !output.replacement.running], ['no active attempts', ({ output }) => !output.completed.activeAttemptId && !output.failed.activeAttemptId && !output.replacement.activeAttemptId]], ['BOUNDED_ATTEMPT_LIFECYCLE']);

let success = true;
for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}]`); success &&= proven; }
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);