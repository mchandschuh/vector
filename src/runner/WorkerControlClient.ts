import type { WorkerControlProtocol } from '../server/workerControlProtocol.js';

/** HTTP-only worker protocol client; it never opens PostgreSQL or constructs Vector services. */
export class WorkerControlClient implements WorkerControlProtocol {
  constructor(private readonly endpoint: string, private readonly fetchImpl: typeof fetch = fetch) {
    if (!endpoint || !/^https?:\/\//.test(endpoint)) throw new Error('VECTOR_SERVER_ENDPOINT_INVALID');
  }

  private async post(action: string, body: unknown): Promise<any> {
    const response = await this.fetchImpl(`${this.endpoint.replace(/\/$/, '')}/v1/worker/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const payload = await response.json() as any;
    if (!response.ok) throw Object.assign(new Error('The Vector worker protocol rejected the request.'), { code: payload?.error ?? 'WORKER_PROTOCOL_FAILED', reasonCode: payload?.reasonCode });
    return payload;
  }
  async register(request: Parameters<WorkerControlProtocol['register']>[0]) { return (await this.post('register', request)).result; }
  async renew(request: Parameters<WorkerControlProtocol['renew']>[0]) { return (await this.post('renew', request)).result; }
  async revoke(request: Parameters<NonNullable<WorkerControlProtocol['revoke']>>[0]) { return (await this.post('revoke', request)).result; }
  async claim(request: Parameters<WorkerControlProtocol['claim']>[0]) { const value = await this.post('claim', request); return value.claim ? { claim: value.claim, manifest: value.manifest } : null; }
  async heartbeat(request: Parameters<WorkerControlProtocol['heartbeat']>[0]) { return (await this.post('heartbeat', request)).result; }
  async complete(request: Parameters<WorkerControlProtocol['complete']>[0]) { return (await this.post('complete', request)).result; }
  async fail(request: Parameters<WorkerControlProtocol['fail']>[0]) { return (await this.post('fail', request)).result; }
  async release(request: Parameters<WorkerControlProtocol['release']>[0]) { return (await this.post('release', request)).result; }
  async markExecutedNotRecorded(request: Parameters<WorkerControlProtocol['markExecutedNotRecorded']>[0]) { return (await this.post('mark-executed-not-recorded', request)).result; }
  async attemptStatus(request: Parameters<WorkerControlProtocol['attemptStatus']>[0]) { return (await this.post('attempt-status', request)).result; }
}