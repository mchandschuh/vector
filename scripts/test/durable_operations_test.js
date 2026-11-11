#!/usr/bin/env node

import { randomUUID } from 'node:crypto';
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { DurableOperationService } from '../../src/core/operations/DurableOperationService.ts';
import { PostgresDurableOperationRepository } from '../../src/core/operations/PostgresDurableOperationRepository.ts';

const strict = process.argv.includes('--strict');
const database = auditDatabaseFromArgv(process.argv);
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const sourceAuthority = `b0053-c07-audit-${suffix}`;
const workerId = `b0053-c07-worker-${suffix}`;
const recoveryWorkerId = `b0053-c07-recovery-${suffix}`;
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
  DURABLE_IDEMPOTENT_SUBMISSION: { description: 'Submission persists an operation and a same-payload retry returns the original identity.', requiredEvidence: ['H1', 'B1', 'B2', 'N1'], evidence: [] },
  LEASED_RECOVERY_AND_OUTCOMES: { description: 'A claimed operation has fenced completion/failure state and an expired lease is recoverable by another worker.', requiredEvidence: ['B3', 'B4', 'B5', 'N2'], evidence: [] },
  CANCELLATION_AND_TEARDOWN: { description: 'Queued work can be cancelled and all generated audit fixtures are absent after teardown.', requiredEvidence: ['B6', 'T1', 'T2'], evidence: [] },
};

let storage;
let repository;
let service;
let primary;
let stale;

function safe(value) {
  if (value instanceof Error) return { code: value.code, message: value.message };
  if (!value || typeof value !== 'object') return value;
  return JSON.parse(JSON.stringify(value, (_key, child) => child instanceof Date ? child.toISOString() : child));
}

async function step(id, title, purpose, operation, checks, proves = []) {
  let output;
  let error;
  let actualExit = 0;
  try { output = await operation(); } catch (caught) { actualExit = 1; error = caught; output = safe(caught); }
  const assertions = checks.map(([label, check]) => {
    let passed = false;
    try { passed = Boolean(check({ output, error, actualExit })); } catch { passed = false; }
    return { label, passed };
  });
  const passed = actualExit === 0 && assertions.every((assertion) => assertion.passed);
  steps.set(id, { passed, proves });
  for (const invariantId of proves) if (passed) invariants[invariantId].evidence.push(id);
  console.log(`\nSTEP ${id}: ${title}`);
  console.log(`Purpose: ${purpose}`);
  console.log(`Expected exit: 0 | Actual exit: ${actualExit}`);
  console.log(`Safe result: ${JSON.stringify(safe(output))}`);
  console.log(`ASSERTION ${actualExit === 0 ? 'PASS' : 'FAIL'} expected exit 0`);
  for (const assertion of assertions) console.log(`ASSERTION ${assertion.passed ? 'PASS' : 'FAIL'} ${assertion.label}`);
  return output;
}

async function expectedFailure(operation) {
  try { await operation(); return { unexpectedSuccess: true }; }
  catch (error) { return safe(error); }
}

console.log(`B0053-C07 durable operations audit mode=${strict ? 'strict' : 'report'} sourceAuthority=${sourceAuthority}`);
console.log('Scope: generic operation persistence, idempotent submission, bounded outcome state, lease claim/recovery, cancellation, and teardown.');
console.log('Non-goals: fresh vector-server process restart, provider-backed domain execution, embedding/workflow queue semantics, caller termination, and worker-process restart; those remain C13 or domain-specific evidence.');

try {
  storage = new PostgresStorageProvider(config);
  repository = new PostgresDurableOperationRepository(storage);
  service = new DurableOperationService({ repository, workerId });

  await step('H1', 'Verify prepared operation persistence', 'Confirm the generic operation table exists in the explicitly selected database without exposing credentials.', async () => ({
    table: await storage.query("SELECT to_regclass('public.vector_operations') AS table_name"),
    database: database.database,
  }), [['operation table exists', ({ output }) => output.table[0]?.table_name === 'vector_operations']], ['DURABLE_IDEMPOTENT_SUBMISSION']);

  await step('B1', 'Submit one durable operation', 'Persist a queued operation envelope with a generated identity.', async () => {
    primary = await service.submit({ sourceAuthority, idempotencyKey: 'same-key', kind: 'audit-probe', payload: { b: 2, a: 1 } });
    return { operationId: primary.operation.operationId, status: primary.operation.status, replayed: primary.replayed };
  }, [['new operation is queued', ({ output }) => output.replayed === false && output.status === 'queued'], ['operation identity is present', ({ output }) => typeof output.operationId === 'string' && output.operationId.length > 0]], ['DURABLE_IDEMPOTENT_SUBMISSION']);

  await step('B2', 'Replay the same idempotent submission', 'A retry with semantically identical JSON returns the original durable identity.', async () => {
    const replay = await service.submit({ sourceAuthority, idempotencyKey: 'same-key', kind: 'audit-probe', payload: { a: 1, b: 2 } });
    return { operationId: replay.operation.operationId, replayed: replay.replayed };
  }, [['retry is marked replayed', ({ output }) => output.replayed === true], ['identity is unchanged', ({ output }) => output.operationId === primary.operation.operationId]], ['DURABLE_IDEMPOTENT_SUBMISSION']);

  await step('N1', 'Reject a conflicting idempotency payload', 'A reused idempotency key cannot change the durable request identity.', async () => expectedFailure(() => service.submit({ sourceAuthority, idempotencyKey: 'same-key', kind: 'audit-probe', payload: { changed: true } })), [['stable conflict code', ({ output }) => output.code === 'OPERATION_IDEMPOTENCY_CONFLICT'], ['no internal detail leaked', ({ output }) => !JSON.stringify(output).includes('vector_operations')]], ['DURABLE_IDEMPOTENT_SUBMISSION']);

  await step('B3', 'Claim and complete queued work', 'A worker claim creates a lease and completion persists a terminal result.', async () => {
    const claimed = await repository.claim(workerId, 5_000);
    const completed = claimed ? await repository.complete(claimed.operationId, workerId, { completed: true }) : false;
    const readback = claimed ? await service.get(claimed.operationId) : null;
    return { claimed: claimed ? { operationId: claimed.operationId, status: claimed.status, leaseOwner: claimed.leaseOwner } : null, completed, readback: readback ? { status: readback.status, result: readback.result } : null };
  }, [['claim is running and worker-fenced', ({ output }) => output.claimed?.status === 'running' && output.claimed.leaseOwner === workerId], ['completion persisted', ({ output }) => output.completed === true && output.readback?.status === 'completed' && output.readback.result?.completed === true]], ['LEASED_RECOVERY_AND_OUTCOMES']);

  await step('B4', 'Read completed status', 'Polling reads durable terminal state rather than an in-memory promise.', async () => {
    const readback = await service.get(primary.operation.operationId);
    return { operationId: primary.operation.operationId, status: readback?.status, result: readback?.result };
  }, [['completed state is durable', ({ output }) => output.status === 'completed' && output.result?.completed === true]], ['LEASED_RECOVERY_AND_OUTCOMES']);

  await step('B5', 'Recover an expired lease', 'A second worker can claim an operation whose first worker lease expired.', async () => {
    stale = await service.submit({ sourceAuthority, idempotencyKey: 'stale-key', kind: 'audit-probe', payload: {} });
    const claimed = await repository.claim(workerId, 20);
    await new Promise((resolve) => setTimeout(resolve, 40));
    const recovered = await repository.claim(recoveryWorkerId, 5_000);
    return { originalOwner: claimed?.leaseOwner, recoveredOwner: recovered?.leaseOwner, operationId: recovered?.operationId };
  }, [['expired lease is reassigned', ({ output }) => output.operationId === stale.operation.operationId && output.originalOwner === workerId && output.recoveredOwner === recoveryWorkerId]], ['LEASED_RECOVERY_AND_OUTCOMES']);

  await step('N2', 'Persist a sanitized failure', 'Failure state contains a stable safe message rather than provider/stack details.', async () => {
    const failed = await repository.fail(stale.operation.operationId, recoveryWorkerId, { code: 'AUDIT_PROVIDER_FAILED', message: 'The asynchronous operation failed.' });
    const readback = await service.get(stale.operation.operationId);
    return { failed, status: readback?.status, error: readback?.error };
  }, [['failure is terminal and safe', ({ output }) => output.failed === true && output.status === 'failed' && output.error?.code === 'AUDIT_PROVIDER_FAILED' && output.error?.message === 'The asynchronous operation failed.']], ['LEASED_RECOVERY_AND_OUTCOMES']);

  await step('B6', 'Cancel queued work', 'Cancellation transitions a queued operation to a durable terminal state.', async () => {
    const cancellable = await service.submit({ sourceAuthority, idempotencyKey: 'cancel-key', kind: 'audit-probe', payload: {} });
    const cancelled = await service.cancel(cancellable.operation.operationId);
    const readback = await service.get(cancellable.operation.operationId);
    return { cancelled, status: readback?.status, operationId: cancellable.operation.operationId };
  }, [['cancellation persists', ({ output }) => output.cancelled === true && output.status === 'cancelled']], ['CANCELLATION_AND_TEARDOWN']);
} finally {
  if (storage) {
    await step('T1', 'Tear down generated operation fixtures', 'Delete only rows created by this audit source authority.', async () => ({ deleted: await storage.execute('DELETE FROM vector_operations WHERE source_authority = $1', [sourceAuthority]), sourceAuthority }), [['source authority recorded', ({ output }) => output.sourceAuthority === sourceAuthority]], ['CANCELLATION_AND_TEARDOWN']);
    await step('T2', 'Prove operation fixture absence', 'Read back the generated source authority after teardown.', async () => ({ rows: await storage.query('SELECT operation_id FROM vector_operations WHERE source_authority = $1', [sourceAuthority]) }), [['all generated rows are absent', ({ output }) => output.rows.length === 0]], ['CANCELLATION_AND_TEARDOWN']);
    await storage.close();
  }
}

let success = true;
for (const [id, invariant] of Object.entries(invariants)) {
  const proven = invariant.requiredEvidence.every((stepId) => steps.get(stepId)?.passed);
  console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.requiredEvidence.join(', ')}]`);
  success &&= proven;
}
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);