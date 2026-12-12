import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer, type Server } from 'node:http';
import { DEFAULT_VECTOR_SERVER_ENDPOINT, resolveVectorServerEndpoint, VectorServerClient, VectorServerTransportError } from '../../../src/server/clientTransport.js';

const servers: Server[] = [];
afterEach(async () => { await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve())))); });

async function endpoint(handler: (body: unknown, headers: Record<string, string | string[] | undefined>, path: string) => { status?: number; body: unknown; contentType?: string }): Promise<string> {
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
    const result = handler(body, request.headers, request.url ?? '/');
    const serialized = JSON.stringify(result.body);
    response.writeHead(result.status ?? 200, { 'content-type': result.contentType ?? 'application/json', 'content-length': String(Buffer.byteLength(serialized)) });
    response.end(serialized);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  servers.push(server);
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected TCP address');
  return `http://127.0.0.1:${address.port}`;
}

describe('Vector server client transport', () => {
  it('uses the permanent local service endpoint when no endpoint or environment override is supplied', () => {
    const previous = process.env.VECTOR_SERVER_ENDPOINT;
    delete process.env.VECTOR_SERVER_ENDPOINT;
    try {
      expect(resolveVectorServerEndpoint().toString()).toBe(`${DEFAULT_VECTOR_SERVER_ENDPOINT}/`);
    } finally {
      if (previous === undefined) delete process.env.VECTOR_SERVER_ENDPOINT;
      else process.env.VECTOR_SERVER_ENDPOINT = previous;
    }
  });

  it('sends CLI arguments and validates the CLI response envelope', async () => {
    const seen = vi.fn();
    const url = await endpoint((body) => { seen(body); return { body: { action: 'cli', stdout: 'ok', stderr: '', exitCode: 0 } }; });
    await expect(new VectorServerClient({ endpoint: url }).cli(['search', 'needle'])).resolves.toMatchObject({ action: 'cli', stdout: 'ok', exitCode: 0 });
    expect(seen).toHaveBeenCalledWith({ args: ['search', 'needle'] });
  });

  it('reports an unavailable CLI server without a local fallback', async () => {
    await expect(new VectorServerClient({ endpoint: 'http://127.0.0.1:1', requestTimeoutMs: 20 }).cli(['search', 'needle'])).rejects.toMatchObject({ code: 'VECTOR_SERVER_UNAVAILABLE' });
  });
  it('requires explicit endpoint discovery and sends correlation/idempotency metadata', async () => {
    const seen = vi.fn();
    const url = await endpoint((body, headers) => { seen(body, headers); return { body: { action: 'command-file', results: [], total: 0, dryRun: false } }; });
    const response = await new VectorServerClient({ endpoint: url }).commandFile({ command: 'help', args: {} }, { correlationId: 'corr-1', idempotencyKey: 'idem-1' });
    expect(response.action).toBe('command-file');
    expect(seen).toHaveBeenCalledWith({ command: 'help', args: {} }, expect.objectContaining({ 'x-correlation-id': 'corr-1', 'idempotency-key': 'idem-1' }));
    expect(() => new VectorServerClient({ endpoint: '' })).toThrowError(VectorServerTransportError);
  });

  it('wraps command-file execution options only when requested', async () => {
    const seen = vi.fn();
    const url = await endpoint((body) => { seen(body); return { body: { action: 'command-file', results: [], total: 0, dryRun: true } }; });
    await new VectorServerClient({ endpoint: url }).commandFile({ command: 'help', args: {} }, {}, { dryRun: true, namespace: 'fixture' });
    expect(seen).toHaveBeenCalledWith({ document: { command: 'help', args: {} }, options: { dryRun: true, namespace: 'fixture' } });
  });

  it('targets maintenance and admin endpoints explicitly', async () => {
    const paths: string[] = [];
    const url = await endpoint((_body, _headers, path) => { paths.push(path); return { body: { action: 'cli', stdout: 'ok', stderr: '', exitCode: 0 } }; });
    const client = new VectorServerClient({ endpoint: url, controlEndpoint: url });
    await client.maintenanceCli(['doctor']);
    await client.adminCli(['module', 'install', 'fixture']);
    expect(paths).toEqual(['/v1/maintenance/cli', '/v1/admin/cli']);
  });

  it('maps unavailable, malformed, oversized, and sanitized server failures', async () => {
    await expect(new VectorServerClient({ endpoint: 'http://127.0.0.1:1', requestTimeoutMs: 20 }).commandFile({ command: 'help' })).rejects.toMatchObject({ code: 'VECTOR_SERVER_UNAVAILABLE' });
    const malformed = await endpoint(() => ({ body: 'not-json', contentType: 'text/plain' }));
    await expect(new VectorServerClient({ endpoint: malformed }).commandFile({ command: 'help' })).rejects.toMatchObject({ code: 'VECTOR_SERVER_INVALID_RESPONSE' });
    const failed = await endpoint(() => ({ status: 400, body: { error: 'COMMAND_ERROR', message: 'safe message', details: { command: 'missing' } } }));
    await expect(new VectorServerClient({ endpoint: failed }).commandFile({ command: 'missing' })).rejects.toMatchObject({ code: 'VECTOR_SERVER_REQUEST_FAILED', statusCode: 400, message: 'safe message' });
    const oversized = await endpoint(() => ({ body: { action: 'command-file', results: ['x'.repeat(100)], total: 1, dryRun: false } }));
    await expect(new VectorServerClient({ endpoint: oversized, maxResponseBytes: 10 }).commandFile({ command: 'help' })).rejects.toMatchObject({ code: 'VECTOR_SERVER_INVALID_RESPONSE' });
    await expect(new VectorServerClient({ endpoint: oversized, maxRequestBytes: 10 }).commandFile({ command: 'help', args: { value: 'too large' } })).rejects.toMatchObject({ code: 'VECTOR_SERVER_REQUEST_FAILED' });
  });

  it('retains the server error envelope on rejected command files and CLI requests', async () => {
    const envelope = { error: 'COMMAND_SCHEMA_VALIDATION_FAILED', message: 'Command schema validation failed', details: { command: 'custom echo' } };
    const rejected = await endpoint(() => ({ status: 400, body: envelope }));
    await expect(new VectorServerClient({ endpoint: rejected }).commandFile({ command: 'custom echo' })).rejects.toMatchObject({ code: 'VECTOR_SERVER_REQUEST_FAILED', serverError: envelope });
    await expect(new VectorServerClient({ endpoint: rejected }).cli(['custom', 'echo'])).rejects.toMatchObject({ code: 'VECTOR_SERVER_REQUEST_FAILED', serverError: envelope });
    const anonymous = await endpoint(() => ({ status: 500, body: { message: 'no code' } }));
    await expect(new VectorServerClient({ endpoint: anonymous }).commandFile({ command: 'help' })).rejects.toMatchObject({ code: 'VECTOR_SERVER_REQUEST_FAILED', serverError: undefined });
  });
});