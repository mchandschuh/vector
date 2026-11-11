import { appendFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';

const SECRET_KEY = /password|secret|token|api[_-]?key|credential|authorization|cookie|private[_-]?key|connection(?:string|url)?|databaseurl/i;
const SECRET_VALUE = /(?:sk-|sk-ant-|Bearer\s|postgres(?:ql)?:\/\/|(?:password|secret|token|api[_-]?key|credential|authorization)\s*[:=])/i;

/**
 * Private diagnostic JSONL for one completed Cline conversation. It deliberately
 * differs from promotion-safe audit logs: all completed prompt/message/tool data remain
 * available, while credentials and streaming noise never do.
 */
export class ClineConversationLogger {
  constructor({ runId, ownerId, path, metadataPath }) {
    if (!runId || !ownerId || !path) throw new Error('CLINE_CONVERSATION_LOG_CONTEXT_REQUIRED');
    this.runId = runId;
    this.ownerId = ownerId;
    this.path = path;
    this.metadataPath = metadataPath ?? `${path}.meta.json`;
    this.eventCount = 0;
    this.persistedEventCount = 0;
    this.redactions = 0;
    this.serializationErrors = 0;
    this.closed = false;
    mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 });
    writeFileSync(this.path, '', { encoding: 'utf8', mode: 0o600 });
  }

  record(event) {
    if (this.closed) return;
    this.eventCount += 1;
    if (!event || typeof event !== 'object') return;
    if (event.kind === 'stream' || event.event === 'chunk' || event.event === 'content_start' || event.event === 'content_update') return;
    const state = { redactions: 0 };
    try {
      const safe = sanitize({ runId: this.runId, ownerId: this.ownerId, ...event }, state, 0, new WeakSet());
      appendFileSync(this.path, `${JSON.stringify({ ts: new Date().toISOString(), event: safe })}\n`, { encoding: 'utf8', mode: 0o600 });
      this.persistedEventCount += 1;
      this.redactions += state.redactions;
    } catch {
      this.serializationErrors += 1;
    }
  }

  close(status = 'complete') {
    if (this.closed) return this.descriptor();
    this.closed = true;
    const metadata = {
      schemaVersion: 1,
      runId: this.runId,
      ownerId: this.ownerId,
      status: ['complete', 'partial', 'failed', 'aborted'].includes(status) ? status : 'partial',
      eventCount: this.eventCount,
      persistedEventCount: this.persistedEventCount,
      redactions: this.redactions,
      serializationErrors: this.serializationErrors,
      generatedAt: new Date().toISOString(),
    };
    mkdirSync(dirname(this.metadataPath), { recursive: true, mode: 0o700 });
    writeFileSync(this.metadataPath, `${JSON.stringify(metadata, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
    return this.descriptor();
  }

  descriptor() {
    const content = readFileSync(this.path, 'utf8');
    const metadata = statSync(this.metadataPath, { throwIfNoEntry: false }) ? readFileSync(this.metadataPath, 'utf8') : '';
    return {
      status: metadata ? JSON.parse(metadata).status : 'open',
      path: this.path,
      metadataPath: this.metadataPath,
      bytes: Buffer.byteLength(content, 'utf8'),
      sha256: createHash('sha256').update(content, 'utf8').digest('hex'),
      metadataSha256: metadata ? createHash('sha256').update(metadata, 'utf8').digest('hex') : null,
      eventCount: this.eventCount,
      persistedEventCount: this.persistedEventCount,
    };
  }
}

function sanitize(value, state, depth, seen) {
  if (typeof value === 'string') {
    if (SECRET_VALUE.test(value)) { state.redactions += 1; return '[REDACTED]'; }
    return value;
  }
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) { state.redactions += 1; return '[CIRCULAR]'; }
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => sanitize(item, state, depth + 1, seen));
  return Object.fromEntries(Object.entries(value).map(([key, child]) => {
    if (SECRET_KEY.test(key)) { state.redactions += 1; return [key, '[REDACTED]']; }
    return [key, sanitize(child, state, depth + 1, seen)];
  }));
}