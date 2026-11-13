import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { DefaultErrorMapper } from '../core/contracts/ErrorMapper.js';
import { parseCommandFileDocument, type CommandFileRunResult } from '../core/cli/commandFileRunner.js';
import { DurableOperationConflictError, DurableOperationService, DurableOperationValidationError } from '../core/operations/index.js';
import type { WorkerControlProtocol } from './workerControlProtocol.js';
import { COMMAND_AUTHORITY_CLASSES, type CommandAuthorityClass } from '../core/cli/commandAuthority.js';

export const DEFAULT_HTTP_MAX_BODY_BYTES = 1024 * 1024;

export interface VectorHttpCommandFileOptions {
  readonly dryRun?: boolean;
  readonly namespace?: string;
}

export interface VectorHttpServerOptions {
  readonly executeCommandFile: (document: unknown, authorityClass: CommandAuthorityClass, options?: VectorHttpCommandFileOptions) => Promise<CommandFileRunResult[]>;
  readonly executeCli?: (args: readonly string[], authorityClass: CommandAuthorityClass) => Promise<{ stdout: string; stderr: string; exitCode: number }>;
  readonly operations?: DurableOperationService;
  readonly operationSourceAuthority?: string;
  readonly workerProtocol?: WorkerControlProtocol;
  readonly health?: () => Record<string, unknown>;
  readonly readiness?: () => { readonly ready: boolean; readonly body?: Record<string, unknown> };
  readonly maxBodyBytes?: number;
  readonly allowedAuthorityClasses?: readonly CommandAuthorityClass[];
  readonly enqueue?: <T>(operation: () => Promise<T>) => Promise<T>;
}

export interface StartedVectorHttpServer {
  readonly server: Server;
  readonly address: string | { address: string; family: string; port: number } | null;
  close(): Promise<void>;
}

class HttpRequestError extends Error {
  constructor(readonly statusCode: number, readonly code: string, message: string) {
    super(message);
    this.name = 'HttpRequestError';
  }
}

function writeJson(response: ServerResponse, statusCode: number, body: unknown): void {
  const serialized = JSON.stringify(body);
  response.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(serialized),
    'cache-control': 'no-store',
  });
  response.end(serialized);
}

function requestPath(request: IncomingMessage): string {
  return new URL(request.url ?? '/', 'http://vector.local').pathname;
}

async function readJsonBody(request: IncomingMessage, maxBodyBytes: number): Promise<unknown> {
  const contentLength = request.headers['content-length'];
  if (contentLength !== undefined && Number(contentLength) > maxBodyBytes) {
    request.resume();
    throw new HttpRequestError(413, 'REQUEST_TOO_LARGE', `Request body exceeds the ${maxBodyBytes}-byte limit.`);
  }

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maxBodyBytes) throw new HttpRequestError(413, 'REQUEST_TOO_LARGE', `Request body exceeds the ${maxBodyBytes}-byte limit.`);
    chunks.push(buffer);
  }
  if (chunks.length === 0) throw new HttpRequestError(400, 'INVALID_JSON', 'Request body must contain a JSON document.');
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new HttpRequestError(400, 'INVALID_JSON', 'Request body must contain valid JSON.');
  }
}

function mappedError(error: unknown): { statusCode: number; body: Record<string, unknown> } {
  if (error instanceof HttpRequestError) return { statusCode: error.statusCode, body: { error: error.code, message: error.message } };
  if (error instanceof DurableOperationConflictError) return { statusCode: 409, body: { error: error.code, message: error.message } };
  if (error instanceof DurableOperationValidationError) return { statusCode: 400, body: { error: error.code, message: error.message } };
  if (error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string' && (error as { code: string }).code.startsWith('WORKFLOW_')) {
    const typed = error as { code: string; message?: unknown; reasonCode?: unknown };
    const conflict = typed.code.includes('CONFLICT') || typed.code.includes('LEASE') || typed.code.includes('NOT_ACTIVE') || typed.code.includes('ALREADY_');
    return { statusCode: conflict ? 409 : 400, body: { error: typed.code, message: 'The worker request was rejected.', ...(typeof typed.reasonCode === 'string' ? { reasonCode: typed.reasonCode } : {}) } };
  }
  const mapper = new DefaultErrorMapper();
  const mapped = mapper.map(error);
  const statusCode = mapped.code === 'COMMAND_AUTHORITY_DENIED' ? 403 : mapped.code === 'COMMAND_NOT_FOUND' || mapped.code === 'COMMAND_SCHEMA_VALIDATION_FAILED' || mapped.code === 'COMMAND_ERROR' ? 400 : 500;
  return { statusCode, body: { error: mapped.code, message: mapper.getMessage(mapped.code), ...(mapped.details === undefined ? {} : { details: mapped.details }) } };
}

function requestContentType(request: IncomingMessage): string {
  return (request.headers['content-type'] ?? '').split(';', 1)[0]!.trim().toLowerCase();
}

function operationIdFromPath(path: string): string | null {
  const match = /^\/v1\/operations\/([^/]+)$/.exec(path);
  return match ? decodeURIComponent(match[1]!) : null;
}

function workerActionFromPath(path: string): string | null {
  const match = /^\/v1\/worker\/([a-z-]+)$/.exec(path);
  return match ? match[1]! : null;
}

function authorityEndpoint(path: string, suffix: 'cli' | 'command-file', allowed: ReadonlySet<CommandAuthorityClass>): CommandAuthorityClass | undefined {
  const authority = path === `/v1/${suffix}` ? 'user'
    : path === `/v1/maintenance/${suffix}` ? 'maintenance'
      : path === `/v1/admin/${suffix}` ? 'admin'
        : undefined;
  return authority && allowed.has(authority) ? authority : undefined;
}

function publicWorkerClaim(value: Awaited<ReturnType<WorkerControlProtocol['claim']>>): unknown {
  if (!value) return null;
  // The lease capability is intentionally returned to the worker because it is
  // the authority for subsequent fenced calls. The manifest itself has no token.
  return { claim: value.claim, manifest: value.manifest };
}

function publicOperation(operation: import('../core/operations/index.js').DurableOperationRecord): Record<string, unknown> {
  return {
    operationId: operation.operationId,
    kind: operation.kind,
    status: operation.status,
    result: operation.result,
    error: operation.error,
    createdAt: operation.createdAt,
    updatedAt: operation.updatedAt,
  };
}

/** Create the local Vector HTTP transport around an already-authorized command runtime. */
export function createVectorHttpServer(options: VectorHttpServerOptions): Server {
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_HTTP_MAX_BODY_BYTES;
  const allowedAuthorityClasses = new Set(options.allowedAuthorityClasses ?? COMMAND_AUTHORITY_CLASSES);
  let queue = Promise.resolve();
  const localEnqueue = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = queue.then(operation, operation);
    queue = result.then(() => undefined, () => undefined);
    return result;
  };
  const enqueue = options.enqueue ?? localEnqueue;

  return createServer(async (request, response) => {
    const path = requestPath(request);
    try {
      if (request.method === 'GET' && path === '/healthz') {
        writeJson(response, 200, { status: 'ok', live: true, ...(options.health?.() ?? {}) });
        return;
      }
      if (request.method === 'GET' && path === '/readyz') {
        const readiness = options.readiness?.() ?? { ready: true };
        writeJson(response, readiness.ready ? 200 : 503, { status: readiness.ready ? 'ok' : 'not-ready', ...readiness.body, ready: readiness.ready });
        return;
      }
      const operationId = operationIdFromPath(path);
      if (request.method === 'GET' && operationId !== null) {
        if (!options.operations) { writeJson(response, 404, { error: 'NOT_FOUND', message: 'The requested endpoint was not found.' }); return; }
        const operation = await options.operations.get(operationId);
        if (!operation) { writeJson(response, 404, { error: 'OPERATION_NOT_FOUND', message: 'The requested operation was not found.' }); return; }
        writeJson(response, 200, { action: 'operation-status', operation: publicOperation(operation) });
        return;
      }
      if (request.method === 'DELETE' && operationId !== null) {
        if (!options.operations) { writeJson(response, 404, { error: 'NOT_FOUND', message: 'The requested endpoint was not found.' }); return; }
        if (!(await options.operations.cancel(operationId))) { writeJson(response, 409, { error: 'OPERATION_NOT_CANCELLABLE', message: 'The operation is not queued or running.' }); return; }
        writeJson(response, 202, { action: 'operation-cancelled', operationId });
        return;
      }
      const workerAction = workerActionFromPath(path);
      if (request.method === 'POST' && workerAction !== null) {
        if (!options.workerProtocol) { writeJson(response, 404, { error: 'NOT_FOUND', message: 'The requested endpoint was not found.' }); return; }
        if (requestContentType(request) !== 'application/json') throw new HttpRequestError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json.');
        const payload = await readJsonBody(request, maxBodyBytes);
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new HttpRequestError(400, 'INVALID_WORKER_REQUEST', 'Worker requests must be JSON objects.');
        if (!['register', 'renew', 'revoke', 'claim', 'heartbeat', 'complete', 'fail', 'release', 'mark-executed-not-recorded', 'attempt-status'].includes(workerAction)) {
          writeJson(response, 404, { error: 'NOT_FOUND', message: 'The requested endpoint was not found.' });
          return;
        }
        let result: unknown;
        if (workerAction === 'register') result = await options.workerProtocol.register(payload as never);
        else if (workerAction === 'renew') result = await options.workerProtocol.renew(payload as never);
        else if (workerAction === 'revoke') { if (!options.workerProtocol.revoke) throw new HttpRequestError(404, 'NOT_FOUND', 'Worker revocation is unavailable.'); result = await options.workerProtocol.revoke(payload as never); }
        else if (workerAction === 'claim') result = await options.workerProtocol.claim(payload as never);
        else if (workerAction === 'heartbeat') result = await options.workerProtocol.heartbeat(payload as never);
        else if (workerAction === 'complete') result = await options.workerProtocol.complete(payload as never);
        else if (workerAction === 'fail') result = await options.workerProtocol.fail(payload as never);
        else if (workerAction === 'release') result = await options.workerProtocol.release(payload as never);
        else if (workerAction === 'mark-executed-not-recorded') result = await options.workerProtocol.markExecutedNotRecorded(payload as never);
        else result = await options.workerProtocol.attemptStatus(payload as never);
        writeJson(response, 200, workerAction === 'claim' ? publicWorkerClaim(result as Awaited<ReturnType<WorkerControlProtocol['claim']>>) : { action: `worker-${workerAction}`, result });
        return;
      }
      if (request.method === 'POST' && path === '/v1/operations') {
        if (!options.operations) { writeJson(response, 404, { error: 'NOT_FOUND', message: 'The requested endpoint was not found.' }); return; }
        if (requestContentType(request) !== 'application/json') throw new HttpRequestError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json.');
        const idempotencyKey = request.headers['idempotency-key'];
        if (typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) throw new HttpRequestError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'The Idempotency-Key header is required.');
        const payload = await readJsonBody(request, maxBodyBytes);
        if (!payload || typeof payload !== 'object' || typeof (payload as { kind?: unknown }).kind !== 'string' || !('payload' in payload)) throw new HttpRequestError(400, 'INVALID_OPERATION_REQUEST', 'Operation requests require string kind and payload fields.');
        const operationRequest = payload as { kind: string; payload: unknown };
        const submitted = await options.operations.submit({ sourceAuthority: options.operationSourceAuthority ?? 'vector-server', idempotencyKey, kind: operationRequest.kind, payload: operationRequest.payload });
        writeJson(response, submitted.replayed ? 200 : 202, { action: 'operation-submitted', operationId: submitted.operation.operationId, statusUrl: `/v1/operations/${encodeURIComponent(submitted.operation.operationId)}`, replayed: submitted.replayed, operation: publicOperation(submitted.operation) });
        return;
      }
      const cliAuthority = request.method === 'POST' ? authorityEndpoint(path, 'cli', allowedAuthorityClasses) : undefined;
      if (request.method === 'POST' && cliAuthority !== undefined && options.executeCli) {
        if (requestContentType(request) !== 'application/json') throw new HttpRequestError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json.');
        const payload = await readJsonBody(request, maxBodyBytes);
        if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { args?: unknown }).args) || !(payload as { args: unknown[] }).args.every((arg) => typeof arg === 'string')) throw new HttpRequestError(400, 'INVALID_CLI_REQUEST', 'CLI request args must be an array of strings.');
        const result = await enqueue(() => options.executeCli!((payload as { args: string[] }).args, cliAuthority));
        writeJson(response, 200, { action: 'cli', ...result });
        return;
      }
      const commandFileAuthority = request.method === 'POST' ? authorityEndpoint(path, 'command-file', allowedAuthorityClasses) : undefined;
      if (request.method !== 'POST' || commandFileAuthority === undefined) {
        request.resume();
        writeJson(response, 404, { error: 'NOT_FOUND', message: 'The requested endpoint was not found.' });
        return;
      }
      if (requestContentType(request) !== 'application/json') {
        request.resume();
        throw new HttpRequestError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json.');
      }
      const requestDocument = await readJsonBody(request, maxBodyBytes);
      const wrapped = requestDocument && typeof requestDocument === 'object' && 'document' in requestDocument && 'options' in requestDocument
        ? requestDocument as { document: unknown; options: VectorHttpCommandFileOptions }
        : undefined;
      const document = wrapped?.document ?? requestDocument;
      const executionOptions = wrapped?.options ?? {};
      if (typeof executionOptions !== 'object' || executionOptions === null ||
        (executionOptions.namespace !== undefined && typeof executionOptions.namespace !== 'string') ||
        (executionOptions.dryRun !== undefined && typeof executionOptions.dryRun !== 'boolean')) {
        throw new HttpRequestError(400, 'INVALID_COMMAND_FILE_OPTIONS', 'Command-file options must contain a string namespace and boolean dryRun.');
      }
      parseCommandFileDocument(document);
      const results = wrapped
        ? await enqueue(() => options.executeCommandFile(document, commandFileAuthority, executionOptions))
        : await enqueue(() => options.executeCommandFile(document, commandFileAuthority));
      const exitCode = results.find((result) => result.exitCode !== undefined)?.exitCode;
      writeJson(response, 200, { action: 'command-file', results, total: results.length, dryRun: executionOptions.dryRun ?? false, ...(exitCode === undefined ? {} : { exitCode }) });
    } catch (error) {
      const mapped = mappedError(error);
      writeJson(response, mapped.statusCode, mapped.body);
    }
  });
}

export async function listenVectorHttpServer(server: Server, host: string, port: number): Promise<StartedVectorHttpServer> {
  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => { server.off('listening', onListening); reject(error); };
    const onListening = () => { server.off('error', onError); resolve(); };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
  const rawAddress = server.address();
  const address = typeof rawAddress === 'string' || rawAddress === null ? rawAddress : { address: rawAddress.address, family: String(rawAddress.family), port: rawAddress.port };
  return { server, address, close: () => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())) };
}