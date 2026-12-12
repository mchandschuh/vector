import { request } from 'node:http';
import { request as requestHttps } from 'node:https';
import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';

export const DEFAULT_VECTOR_SERVER_RESPONSE_BYTES = 1024 * 1024;
export const DEFAULT_VECTOR_SERVER_ENDPOINT = 'http://127.0.0.1:10001';
export const DEFAULT_VECTOR_CONTROL_ENDPOINT = 'http://127.0.0.1:10002';

export interface VectorServerRequestMetadata {
  readonly correlationId?: string;
  readonly idempotencyKey?: string;
}

export interface VectorServerClientOptions {
  readonly endpoint?: string;
  readonly controlEndpoint?: string;
  readonly maxRequestBytes?: number;
  readonly maxResponseBytes?: number;
  readonly requestTimeoutMs?: number;
}

export interface VectorServerCommandFileResponse {
  readonly action: 'command-file';
  readonly results: readonly unknown[];
  readonly total: number;
  readonly dryRun: boolean;
  readonly exitCode?: number;
  readonly correlationId?: string;
}

export interface VectorServerCommandFileOptions {
  readonly dryRun?: boolean;
  readonly namespace?: string;
}

export interface VectorServerCliResponse {
  readonly action: 'cli';
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number;
}

export class VectorServerTransportError extends Error {
  constructor(
    readonly code: 'VECTOR_SERVER_ENDPOINT_MISSING' | 'VECTOR_SERVER_UNAVAILABLE' | 'VECTOR_SERVER_INVALID_RESPONSE' | 'VECTOR_SERVER_REQUEST_FAILED',
    message: string,
    readonly statusCode?: number,
    readonly details?: unknown,
    /** The structured error envelope the server returned, when it returned one. */
    readonly serverError?: { readonly error: string; readonly message?: string; readonly details?: unknown },
  ) {
    super(message);
    this.name = 'VectorServerTransportError';
  }
}

export function resolveVectorServerEndpoint(endpoint?: string): URL {
  const configured = endpoint ?? process.env.VECTOR_SERVER_ENDPOINT ?? DEFAULT_VECTOR_SERVER_ENDPOINT;
  let parsed: URL;
  try {
    parsed = new URL(configured);
  } catch {
    throw new VectorServerTransportError('VECTOR_SERVER_ENDPOINT_MISSING', 'VECTOR_SERVER_ENDPOINT must be a valid HTTP(S) URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new VectorServerTransportError('VECTOR_SERVER_ENDPOINT_MISSING', 'VECTOR_SERVER_ENDPOINT must use HTTP or HTTPS.');
  }
  return parsed;
}

export function resolveVectorControlEndpoint(endpoint?: string): URL {
  return resolveVectorServerEndpoint(endpoint ?? process.env.VECTOR_CONTROL_ENDPOINT ?? DEFAULT_VECTOR_CONTROL_ENDPOINT);
}

function responseContentType(headers: IncomingHttpHeaders): string {
  return (headers['content-type'] ?? '').split(';', 1)[0]!.trim().toLowerCase();
}

async function readResponse(response: IncomingMessage, maxResponseBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maxResponseBytes) {
      response.resume();
      throw new VectorServerTransportError('VECTOR_SERVER_INVALID_RESPONSE', 'Vector server response exceeded the configured size limit.');
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

function stableErrorBody(value: unknown): { error?: string; message?: string; details?: unknown } {
  if (!value || typeof value !== 'object') return {};
  const body = value as Record<string, unknown>;
  return {
    ...(typeof body.error === 'string' ? { error: body.error } : {}),
    ...(typeof body.message === 'string' ? { message: body.message } : {}),
    ...(body.details === undefined ? {} : { details: body.details }),
  };
}

function makeRequest(url: URL, body: string, headers: Record<string, string>, timeoutMs: number, maxResponseBytes: number): Promise<{ statusCode: number; headers: IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const requestFn = url.protocol === 'https:' ? requestHttps : request;
    const clientRequest = requestFn(url, { method: 'POST', headers }, (response) => {
      void readResponse(response, maxResponseBytes).then((responseBody) => resolve({ statusCode: response.statusCode ?? 0, headers: response.headers, body: responseBody }), reject);
    });
    clientRequest.setTimeout(timeoutMs, () => clientRequest.destroy(new Error('request timeout')));
    clientRequest.once('error', reject);
    clientRequest.end(body);
  });
}

/** A disposable, HTTP-only client. It never constructs a Vector runtime or database connection. */
export class VectorServerClient {
  private readonly endpoint: URL;
  private readonly controlEndpoint: URL;
  private readonly maxRequestBytes: number;
  private readonly maxResponseBytes: number;
  private readonly requestTimeoutMs: number;

  constructor(options: VectorServerClientOptions = {}) {
    this.endpoint = resolveVectorServerEndpoint(options.endpoint);
    this.controlEndpoint = resolveVectorControlEndpoint(options.controlEndpoint);
    this.maxRequestBytes = options.maxRequestBytes ?? DEFAULT_VECTOR_SERVER_RESPONSE_BYTES;
    this.maxResponseBytes = options.maxResponseBytes ?? DEFAULT_VECTOR_SERVER_RESPONSE_BYTES;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 10_000;
  }

  async commandFile(document: unknown, metadata: VectorServerRequestMetadata = {}, options: VectorServerCommandFileOptions = {}): Promise<VectorServerCommandFileResponse> {
    return this.commandFileAt('/v1/command-file', document, metadata, this.endpoint, options);
  }

  async maintenanceCommandFile(document: unknown, metadata: VectorServerRequestMetadata = {}, options: VectorServerCommandFileOptions = {}): Promise<VectorServerCommandFileResponse> {
    return this.commandFileAt('/v1/maintenance/command-file', document, metadata, this.controlEndpoint, options);
  }

  async adminCommandFile(document: unknown, metadata: VectorServerRequestMetadata = {}, options: VectorServerCommandFileOptions = {}): Promise<VectorServerCommandFileResponse> {
    return this.commandFileAt('/v1/admin/command-file', document, metadata, this.controlEndpoint, options);
  }

  private async commandFileAt(path: string, document: unknown, metadata: VectorServerRequestMetadata, endpoint = this.endpoint, options: VectorServerCommandFileOptions = {}): Promise<VectorServerCommandFileResponse> {
    const requestDocument = Object.keys(options).length === 0 ? document : { document, options };
    const body = JSON.stringify(requestDocument);
    if (body === undefined) throw new VectorServerTransportError('VECTOR_SERVER_REQUEST_FAILED', 'Command document must be JSON-serializable.');
    if (Buffer.byteLength(body) > this.maxRequestBytes) {
      throw new VectorServerTransportError('VECTOR_SERVER_REQUEST_FAILED', 'Command document exceeds the configured request size limit.');
    }
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'content-length': String(Buffer.byteLength(body)),
      ...(metadata.correlationId ? { 'x-correlation-id': metadata.correlationId } : {}),
      ...(metadata.idempotencyKey ? { 'idempotency-key': metadata.idempotencyKey } : {}),
    };
    let response: { statusCode: number; headers: IncomingHttpHeaders; body: Buffer };
    try {
      response = await makeRequest(this.endpointFor(path, endpoint), body, headers, this.requestTimeoutMs, this.maxResponseBytes);
    } catch (error) {
      if (error instanceof VectorServerTransportError) throw error;
      throw new VectorServerTransportError('VECTOR_SERVER_UNAVAILABLE', 'The Vector server could not be reached.');
    }
    if (responseContentType(response.headers) !== 'application/json') {
      throw new VectorServerTransportError('VECTOR_SERVER_INVALID_RESPONSE', 'The Vector server returned a non-JSON response.', response.statusCode);
    }
    let parsed: unknown;
    try { parsed = JSON.parse(response.body.toString('utf8')) as unknown; } catch {
      throw new VectorServerTransportError('VECTOR_SERVER_INVALID_RESPONSE', 'The Vector server returned malformed JSON.', response.statusCode);
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      const errorBody = stableErrorBody(parsed);
      throw new VectorServerTransportError('VECTOR_SERVER_REQUEST_FAILED', errorBody.message ?? 'The Vector server rejected the request.', response.statusCode, errorBody.details ?? errorBody.error, errorBody.error === undefined ? undefined : { ...errorBody, error: errorBody.error });
    }
    if (!parsed || typeof parsed !== 'object' || (parsed as Record<string, unknown>).action !== 'command-file' || !Array.isArray((parsed as Record<string, unknown>).results)) {
      throw new VectorServerTransportError('VECTOR_SERVER_INVALID_RESPONSE', 'The Vector server returned an invalid command response.', response.statusCode);
    }
    return parsed as VectorServerCommandFileResponse;
  }

  async cli(args: readonly string[], metadata: VectorServerRequestMetadata = {}): Promise<VectorServerCliResponse> {
    return this.cliAt('/v1/cli', args, metadata);
  }

  async maintenanceCli(args: readonly string[], metadata: VectorServerRequestMetadata = {}): Promise<VectorServerCliResponse> {
    return this.cliAt('/v1/maintenance/cli', args, metadata, this.controlEndpoint);
  }

  async adminCli(args: readonly string[], metadata: VectorServerRequestMetadata = {}): Promise<VectorServerCliResponse> {
    return this.cliAt('/v1/admin/cli', args, metadata, this.controlEndpoint);
  }

  private async cliAt(path: string, args: readonly string[], metadata: VectorServerRequestMetadata, endpoint = this.endpoint): Promise<VectorServerCliResponse> {
    const body = JSON.stringify({ args });
    if (Buffer.byteLength(body) > this.maxRequestBytes) {
      throw new VectorServerTransportError('VECTOR_SERVER_REQUEST_FAILED', 'CLI arguments exceed the configured request size limit.');
    }
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'content-length': String(Buffer.byteLength(body)),
      ...(metadata.correlationId ? { 'x-correlation-id': metadata.correlationId } : {}),
      ...(metadata.idempotencyKey ? { 'idempotency-key': metadata.idempotencyKey } : {}),
    };
    let response: { statusCode: number; headers: IncomingHttpHeaders; body: Buffer };
    try {
      response = await makeRequest(this.endpointFor(path, endpoint), body, headers, this.requestTimeoutMs, this.maxResponseBytes);
    } catch (error) {
      if (error instanceof VectorServerTransportError) throw error;
      throw new VectorServerTransportError('VECTOR_SERVER_UNAVAILABLE', 'The Vector server could not be reached.');
    }
    if (responseContentType(response.headers) !== 'application/json') {
      throw new VectorServerTransportError('VECTOR_SERVER_INVALID_RESPONSE', 'The Vector server returned a non-JSON response.', response.statusCode);
    }
    let parsed: unknown;
    try { parsed = JSON.parse(response.body.toString('utf8')) as unknown; } catch {
      throw new VectorServerTransportError('VECTOR_SERVER_INVALID_RESPONSE', 'The Vector server returned malformed JSON.', response.statusCode);
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      const errorBody = stableErrorBody(parsed);
      throw new VectorServerTransportError('VECTOR_SERVER_REQUEST_FAILED', errorBody.message ?? 'The Vector server rejected the request.', response.statusCode, errorBody.details ?? errorBody.error, errorBody.error === undefined ? undefined : { ...errorBody, error: errorBody.error });
    }
    if (!parsed || typeof parsed !== 'object' || (parsed as Record<string, unknown>).action !== 'cli' || typeof (parsed as Record<string, unknown>).stdout !== 'string' || typeof (parsed as Record<string, unknown>).stderr !== 'string' || typeof (parsed as Record<string, unknown>).exitCode !== 'number') {
      throw new VectorServerTransportError('VECTOR_SERVER_INVALID_RESPONSE', 'The Vector server returned an invalid CLI response.', response.statusCode);
    }
    return parsed as VectorServerCliResponse;
  }

  private endpointFor(path: string, base = this.endpoint): URL {
    const endpoint = new URL(base.toString());
    endpoint.pathname = path;
    endpoint.search = '';
    return endpoint;
  }
}