import { afterEach, describe, expect, it, vi } from 'vitest';
import { request } from 'node:http';
import { createVectorHttpServer, listenVectorHttpServer, type StartedVectorHttpServer } from '../../../src/server/httpServer.js';
import { DurableOperationService } from '../../../src/core/operations/DurableOperationService.js';
import type { DurableOperationRepository, DurableOperationRecord } from '../../../src/core/operations/contracts.js';
import type { WorkerControlProtocol } from '../../../src/server/workerControlProtocol.js';

const servers: StartedVectorHttpServer[] = [];
afterEach(async () => { await Promise.all(servers.splice(0).map((server) => server.close())); });

async function start(executeCommandFile = vi.fn(async () => [{ command: 'help', result: { ok: true } }]), maxBodyBytes?: number) {
  const server = createVectorHttpServer({ executeCommandFile, maxBodyBytes });
  const started = await listenVectorHttpServer(server, '127.0.0.1', 0);
  servers.push(started);
  const address = started.address;
  if (!address || typeof address === 'string') throw new Error('Expected TCP address');
  return { executeCommandFile, port: address.port };
}

async function call(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; body: unknown }>((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = request({ hostname: '127.0.0.1', port, path, method, headers: { ...(payload ? { 'content-type': 'application/json' } : {}), ...headers } }, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }));
    });
    req.once('error', reject);
    if (payload) req.end(payload); else req.end();
  });
}

describe('Vector command-file HTTP server', () => {
  it('exposes only bounded worker DTO routes and never serializes manifest host capability', async () => {
    const claim = {
      status: 'created' as const,
      attempt: { attemptId: 'attempt-1', state: 'leased', workerInstance: 'worker-1', sourceIdempotencyKey: 'claim-1', claimedAt: '2026-10-03T00:00:00.000Z' },
      capability: { attemptId: 'attempt-1', leaseId: 'lease-1', claimToken: 'secret-claim-token', workerInstance: 'worker-1', expiresAt: '2099-10-03T00:00:00.000Z' },
    };
    const manifest = { manifestApiVersion: 1, manifestId: 'manifest-1', manifestDigest: `sha256:${'a'.repeat(64)}`, createdAt: '2026-10-03T00:00:00.000Z', expiresAt: '2099-10-03T00:00:00.000Z', correlationId: 'workflow:attempt-1:claim-1', sessionRequestId: 'session-1', attemptId: 'attempt-1', lease: { attemptId: 'attempt-1', leaseId: 'lease-1', workerInstance: 'worker-1', expiresAt: '2099-10-03T00:00:00.000Z' }, workerInstance: 'worker-1', registrationGeneration: 1, registrationDigest: `sha256:${'b'.repeat(64)}`, profileId: 'profile-1', profileDeclarationVersion: 1, grantDigest: `sha256:${'c'.repeat(64)}`, target: {}, context: { status: 'compiled', redactions: [], omissions: [] }, tools: [] };
    const protocol: WorkerControlProtocol = {
      register: vi.fn(async (request) => ({ status: 'created', registration: { ...request, registrationGeneration: 1, registrationDigest: `sha256:${'d'.repeat(64)}`, grantDigest: `sha256:${'e'.repeat(64)}`, safeMetadata: request.safeMetadata ?? {}, lifecycle: 'active', registeredAt: '2026-10-03T00:00:00.000Z', lastSeenAt: '2026-10-03T00:00:00.000Z', expiresAt: '2099-10-03T00:00:00.000Z' } })),
      renew: vi.fn(async () => ({ workerInstance: 'worker-1', registrationGeneration: 1 })),
      revoke: vi.fn(async () => ({ workerInstance: 'worker-1', registrationGeneration: 1, lifecycle: 'revoked' })),
      claim: vi.fn(async () => ({ claim, manifest })),
      heartbeat: vi.fn(async (request) => request.capability),
      complete: vi.fn(async () => ({ ...claim.attempt, state: 'completed' })),
      fail: vi.fn(async () => ({ ...claim.attempt, state: 'failed' })),
      release: vi.fn(async () => ({ ...claim.attempt, state: 'released' })),
      markExecutedNotRecorded: vi.fn(async () => ({ ...claim.attempt, state: 'executed-not-recorded' })),
      attemptStatus: vi.fn(async () => claim.attempt),
    };
    const server = createVectorHttpServer({ executeCommandFile: vi.fn(), workerProtocol: protocol });
    const started = await listenVectorHttpServer(server, '127.0.0.1', 0);
    servers.push(started);
    const address = started.address;
    if (!address || typeof address === 'string') throw new Error('Expected TCP address');
    const registered = await call(address.port, 'POST', '/v1/worker/register', { workerInstance: 'worker-1', profileReferences: [{ profileId: 'profile-1', declarationVersion: 1 }], grantedCapabilityIds: ['cap.read'], sourceAuthority: 'worker', sourceIdempotencyKey: 'register-1', expiresInMs: 60000 });
    expect(registered.status).toBe(200);
    expect(protocol.register).toHaveBeenCalledOnce();
    const claimed = await call(address.port, 'POST', '/v1/worker/claim', { workerInstance: 'worker-1', registrationGeneration: 1, sourceIdempotencyKey: 'claim-1', leaseDurationMs: 60000 });
    expect(claimed.status).toBe(200);
    expect(claimed.body).toMatchObject({ claim: { capability: { claimToken: 'secret-claim-token' } }, manifest: { attemptId: 'attempt-1' } });
    expect(JSON.stringify(claimed.body?.manifest)).not.toContain('secret-claim-token');
    expect(await call(address.port, 'POST', '/v1/worker/heartbeat', { capability: claim.capability, sourceIdempotencyKey: 'heartbeat-1', leaseDurationMs: 60000 })).toMatchObject({ status: 200, body: { action: 'worker-heartbeat' } });
    expect(await call(address.port, 'POST', '/v1/worker/complete', { capability: claim.capability, sourceIdempotencyKey: 'complete-1' })).toMatchObject({ status: 200, body: { action: 'worker-complete', result: { state: 'completed' } } });
    expect(await call(address.port, 'POST', '/v1/worker/revoke', { workerInstance: 'worker-1', registrationGeneration: 1, sourceAuthority: 'worker', sourceIdempotencyKey: 'revoke-1' })).toMatchObject({ status: 200, body: { action: 'worker-revoke' } });
    expect(await call(address.port, 'POST', '/v1/worker/unknown', {})).toMatchObject({ status: 404, body: { error: 'NOT_FOUND' } });
  });

  it('maps fenced worker rejection without exposing internal causes', async () => {
    const protocol: WorkerControlProtocol = {
      register: vi.fn(), renew: vi.fn(), revoke: vi.fn(), claim: vi.fn(async () => { throw Object.assign(new Error('private lease row detail'), { code: 'WORKFLOW_LEASE_INVALID', reasonCode: 'WORKFLOW_LEASE_TOKEN_STALE' }); }), heartbeat: vi.fn(), complete: vi.fn(), fail: vi.fn(), release: vi.fn(), markExecutedNotRecorded: vi.fn(), attemptStatus: vi.fn(),
    };
    const server = createVectorHttpServer({ executeCommandFile: vi.fn(), workerProtocol: protocol });
    const started = await listenVectorHttpServer(server, '127.0.0.1', 0);
    servers.push(started);
    const address = started.address;
    if (!address || typeof address === 'string') throw new Error('Expected TCP address');
    const result = await call(address.port, 'POST', '/v1/worker/claim', { workerInstance: 'worker-1', registrationGeneration: 1, sourceIdempotencyKey: 'claim-1', leaseDurationMs: 60000 });
    expect(result).toMatchObject({ status: 409, body: { error: 'WORKFLOW_LEASE_INVALID', reasonCode: 'WORKFLOW_LEASE_TOKEN_STALE' } });
    expect(JSON.stringify(result.body)).not.toContain('private lease row detail');
  });

  it('submits durable operations with 202, supports polling, and does not echo payloads', async () => {
    const operation: DurableOperationRecord = { operationId: 'op-1', sourceAuthority: 'vector-server', idempotencyKey: 'key-1', kind: 'command-file', requestFingerprint: 'hash', payload: { secret: 'do-not-return' }, status: 'queued', result: null, error: null, leaseOwner: null, leaseExpiresAt: null, createdAt: '2026-10-03T00:00:00.000Z', updatedAt: '2026-10-03T00:00:00.000Z' };
    const repository: DurableOperationRepository = {
      submit: vi.fn(async () => ({ operation, replayed: false })), get: vi.fn(async () => operation), claim: vi.fn(async () => null), renew: vi.fn(async () => true), complete: vi.fn(async () => true), fail: vi.fn(async () => true), cancel: vi.fn(async () => true),
    };
    const operations = new DurableOperationService({ repository, execute: vi.fn(), workerId: 'test-worker' });
    const server = createVectorHttpServer({ executeCommandFile: vi.fn(), operations });
    const started = await listenVectorHttpServer(server, '127.0.0.1', 0);
    servers.push(started);
    const address = started.address;
    if (!address || typeof address === 'string') throw new Error('Expected TCP address');
    const submitted = await call(address.port, 'POST', '/v1/operations', { kind: 'command-file', payload: { secret: 'do-not-return' } }, { 'idempotency-key': 'key-1' });
    expect(submitted).toEqual({ status: 202, body: { action: 'operation-submitted', operationId: 'op-1', statusUrl: '/v1/operations/op-1', replayed: false, operation: { operationId: 'op-1', kind: 'command-file', status: 'queued', result: null, error: null, createdAt: '2026-10-03T00:00:00.000Z', updatedAt: '2026-10-03T00:00:00.000Z' } } });
    expect(JSON.stringify(submitted.body)).not.toContain('do-not-return');
    expect(await call(address.port, 'GET', '/v1/operations/op-1')).toEqual({ status: 200, body: { action: 'operation-status', operation: { operationId: 'op-1', kind: 'command-file', status: 'queued', result: null, error: null, createdAt: '2026-10-03T00:00:00.000Z', updatedAt: '2026-10-03T00:00:00.000Z' } } });
    expect(await call(address.port, 'DELETE', '/v1/operations/op-1')).toEqual({ status: 202, body: { action: 'operation-cancelled', operationId: 'op-1' } });
  });

  it('requires an idempotency key for operation submission', async () => {
    const operations = new DurableOperationService({ repository: { submit: vi.fn(), get: vi.fn(), claim: vi.fn(), renew: vi.fn(), complete: vi.fn(), fail: vi.fn(), cancel: vi.fn() }, execute: vi.fn(), workerId: 'test-worker' });
    const server = createVectorHttpServer({ executeCommandFile: vi.fn(), operations });
    const started = await listenVectorHttpServer(server, '127.0.0.1', 0);
    servers.push(started);
    const address = started.address;
    if (!address || typeof address === 'string') throw new Error('Expected TCP address');
    expect(await call(address.port, 'POST', '/v1/operations', { kind: 'command-file', payload: {} })).toMatchObject({ status: 400, body: { error: 'IDEMPOTENCY_KEY_REQUIRED' } });
  });

  it('routes bounded CLI arguments to the authoritative executor', async () => {
    const executeCli = vi.fn(async (args: readonly string[]) => ({ stdout: `handled ${args.join(' ')}`, stderr: '', exitCode: 0 }));
    const server = createVectorHttpServer({ executeCommandFile: vi.fn(), executeCli });
    const started = await listenVectorHttpServer(server, '127.0.0.1', 0);
    servers.push(started);
    const address = started.address;
    if (!address || typeof address === 'string') throw new Error('Expected TCP address');
    expect(await call(address.port, 'POST', '/v1/cli', { args: ['search', 'needle'] })).toEqual({ status: 200, body: { action: 'cli', stdout: 'handled search needle', stderr: '', exitCode: 0 } });
    expect(executeCli).toHaveBeenCalledWith(['search', 'needle'], 'user');
  });
  it('reports liveness and executes a JSON command document', async () => {
    const { port, executeCommandFile } = await start();
    expect(await call(port, 'GET', '/healthz')).toMatchObject({ status: 200, body: { status: 'ok', live: true } });
    expect(await call(port, 'GET', '/readyz')).toMatchObject({ status: 200, body: { status: 'ok', ready: true } });
    expect(await call(port, 'POST', '/v1/command-file', { command: 'help', args: {} })).toEqual({ status: 200, body: { action: 'command-file', results: [{ command: 'help', result: { ok: true } }], total: 1, dryRun: false } });
    expect(executeCommandFile).toHaveBeenCalledWith({ command: 'help', args: {} }, 'user');
  });

  it('passes managed command-file execution options without changing the raw document contract', async () => {
    const executeCommandFile = vi.fn(async (_document: unknown, _authority: string, options?: { dryRun?: boolean; namespace?: string }) => [{ command: 'help', result: options }]);
    const server = createVectorHttpServer({ executeCommandFile });
    const started = await listenVectorHttpServer(server, '127.0.0.1', 0);
    servers.push(started);
    const address = started.address;
    if (!address || typeof address === 'string') throw new Error('Expected TCP address');

    expect(await call(address.port, 'POST', '/v1/command-file', { document: { command: 'help', args: {} }, options: { dryRun: true, namespace: 'fixture' } })).toEqual({
      status: 200,
      body: { action: 'command-file', results: [{ command: 'help', result: { dryRun: true, namespace: 'fixture' } }], total: 1, dryRun: true },
    });
    expect(executeCommandFile).toHaveBeenCalledWith({ command: 'help', args: {} }, 'user', { dryRun: true, namespace: 'fixture' });
  });

  it('routes maintenance and admin CLI endpoints with distinct authority classes', async () => {
    const executeCli = vi.fn(async (args: readonly string[]) => ({ stdout: args.join(' '), stderr: '', exitCode: 0 }));
    const server = createVectorHttpServer({ executeCommandFile: vi.fn(), executeCli });
    const started = await listenVectorHttpServer(server, '127.0.0.1', 0);
    servers.push(started);
    const address = started.address;
    if (!address || typeof address === 'string') throw new Error('Expected TCP address');

    await call(address.port, 'POST', '/v1/maintenance/cli', { args: ['doctor'] });
    await call(address.port, 'POST', '/v1/admin/cli', { args: ['module', 'install', 'fixture'] });

    expect(executeCli).toHaveBeenNthCalledWith(1, ['doctor'], 'maintenance');
    expect(executeCli).toHaveBeenNthCalledWith(2, ['module', 'install', 'fixture'], 'admin');
  });

  it('rejects unsupported authority routes without invoking a runtime callback', async () => {
    const executeCli = vi.fn();
    const server = createVectorHttpServer({ executeCommandFile: vi.fn(), executeCli });
    const started = await listenVectorHttpServer(server, '127.0.0.1', 0);
    servers.push(started);
    const address = started.address;
    if (!address || typeof address === 'string') throw new Error('Expected TCP address');
    expect(await call(address.port, 'POST', '/v1/unknown/cli', { args: ['doctor'] })).toMatchObject({ status: 404, body: { error: 'NOT_FOUND' } });
    expect(executeCli).not.toHaveBeenCalled();
  });

  it('can restrict a listener to its configured authority classes', async () => {
    const executeCli = vi.fn();
    const server = createVectorHttpServer({ executeCommandFile: vi.fn(), executeCli, allowedAuthorityClasses: ['user'] });
    const started = await listenVectorHttpServer(server, '127.0.0.1', 0);
    servers.push(started);
    const address = started.address;
    if (!address || typeof address === 'string') throw new Error('Expected TCP address');
    expect(await call(address.port, 'POST', '/v1/maintenance/cli', { args: ['doctor'] })).toMatchObject({ status: 404, body: { error: 'NOT_FOUND' } });
    expect(executeCli).not.toHaveBeenCalled();
  });

  it('routes maintenance and admin command-file endpoints with distinct authority classes', async () => {
    const executeCommandFile = vi.fn(async (document: unknown) => [{ command: (document as { command: string }).command, result: { ok: true } }]);
    const server = createVectorHttpServer({ executeCommandFile });
    const started = await listenVectorHttpServer(server, '127.0.0.1', 0);
    servers.push(started);
    const address = started.address;
    if (!address || typeof address === 'string') throw new Error('Expected TCP address');

    await call(address.port, 'POST', '/v1/maintenance/command-file', { command: 'doctor', args: {} });
    await call(address.port, 'POST', '/v1/admin/command-file', { command: 'init', args: {} });

    expect(executeCommandFile).toHaveBeenNthCalledWith(1, { command: 'doctor', args: {} }, 'maintenance');
    expect(executeCommandFile).toHaveBeenNthCalledWith(2, { command: 'init', args: {} }, 'admin');
  });

  it('returns a failed readiness response without affecting liveness', async () => {
    const server = createVectorHttpServer({ executeCommandFile: vi.fn(), readiness: () => ({ ready: false, body: { degraded: true, facts: { workers: { state: 'not-configured' } } } }) });
    const started = await listenVectorHttpServer(server, '127.0.0.1', 0);
    servers.push(started);
    const address = started.address;
    if (!address || typeof address === 'string') throw new Error('Expected TCP address');
    expect(await call(address.port, 'GET', '/healthz')).toMatchObject({ status: 200, body: { live: true } });
    expect(await call(address.port, 'GET', '/readyz')).toEqual({ status: 503, body: { status: 'not-ready', degraded: true, facts: { workers: { state: 'not-configured' } }, ready: false } });
  });

  it('returns a result-aware non-zero exit status for incomplete command work', async () => {
    const { port } = await start(vi.fn(async () => [{ command: 'embeddings process', result: { retryQueued: 1 }, exitCode: 1 }]));
    expect(await call(port, 'POST', '/v1/command-file', { command: 'embeddings process', args: {} })).toEqual({
      status: 200,
      body: {
        action: 'command-file',
        results: [{ command: 'embeddings process', result: { retryQueued: 1 }, exitCode: 1 }],
        total: 1,
        dryRun: false,
        exitCode: 1,
      },
    });
  });

  it('rejects unsupported routes, media types, malformed JSON, and oversized bodies', async () => {
    const { port } = await start(vi.fn(), 32);
    expect(await call(port, 'GET', '/missing')).toMatchObject({ status: 404, body: { error: 'NOT_FOUND' } });
    expect(await call(port, 'POST', '/v1/command-file', { command: 'help' }, { 'content-type': 'text/plain' })).toMatchObject({ status: 415, body: { error: 'UNSUPPORTED_MEDIA_TYPE' } });
    expect(await call(port, 'POST', '/v1/command-file', undefined, { 'content-type': 'application/json' })).toMatchObject({ status: 400, body: { error: 'INVALID_JSON' } });
    expect(await call(port, 'POST', '/v1/command-file', { command: 'this body is too long' })).toMatchObject({ status: 413, body: { error: 'REQUEST_TOO_LARGE' } });
  });

  it('rejects an invalid command-file document before invoking the runtime', async () => {
    const execute = vi.fn();
    const { port } = await start(execute);
    expect(await call(port, 'POST', '/v1/command-file', { command: 7 })).toMatchObject({ status: 400, body: { error: 'COMMAND_ERROR' } });
    expect(execute).not.toHaveBeenCalled();
  });

  it('maps command failures without exposing causes', async () => {
    const execute = vi.fn(async () => { throw Object.assign(new Error('do not expose this'), { code: 'COMMAND_NOT_FOUND', details: { command: 'missing' } }); });
    const { port } = await start(execute);
    const result = await call(port, 'POST', '/v1/command-file', { command: 'missing', args: {} });
    expect(result).toEqual({ status: 400, body: { error: 'COMMAND_NOT_FOUND', message: 'The command was not found', details: { command: 'missing' } } });
    expect(JSON.stringify(result.body)).not.toContain('do not expose this');
  });

  it('serializes command-file executions against the shared runtime', async () => {
    let active = 0;
    let maximum = 0;
    const execute = vi.fn(async () => { active += 1; maximum = Math.max(maximum, active); await new Promise((resolve) => setTimeout(resolve, 10)); active -= 1; return []; });
    const { port } = await start(execute);
    await Promise.all([call(port, 'POST', '/v1/command-file', { command: 'one', args: {} }), call(port, 'POST', '/v1/command-file', { command: 'two', args: {} })]);
    expect(maximum).toBe(1);
  });
});