import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';

const MAX_STRING_LENGTH = 512;
const MAX_DEPTH = 6;
const MAX_ARRAY_ITEMS = 32;
const SENSITIVE_KEY = /password|secret|token|api[_-]?key|credential|authorization|cookie|private[_-]?key|prompt|content|context|transcript|rationale|question/i;
const SENSITIVE_VALUE = /(?:sk-|sk-ant-|Bearer\s|postgres(?:ql)?:\/\/|(?:password|secret|token|api[_-]?key|credential|authorization)\s*[:=])/i;
const HASH_PATTERN = /^[a-f0-9]{64}$/;

export function createLiveAuditEventLog({ runId, ownerId, eventPath, metadataPath }) {
  if (!runId || !ownerId) throw new Error('LIVE_AUDIT_EVENT_LOG_CONTEXT_REQUIRED');
  const path = eventPath || `/tmp/${safeFilePart(runId)}-${safeFilePart(ownerId)}-events.jsonl`;
  const metaPath = metadataPath || `${path}.meta.json`;
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, '', { encoding: 'utf8', mode: 0o600 });
  let eventCount = 0;
  let filteredEventCount = 0;
  let redactions = 0;
  let serializationErrors = 0;
  let closed = false;

  const logger = {
    record(event) {
      if (closed) return;
      eventCount += 1;
      try {
        const state = { redactions: 0 };
        const safeEvent = sanitize(event, state, 0);
        redactions += state.redactions;
        appendFileSync(path, `${JSON.stringify({ ts: new Date().toISOString(), event: safeEvent })}\n`, 'utf8');
        filteredEventCount += 1;
      } catch {
        serializationErrors += 1;
      }
    },
    close() {
      if (closed) return descriptor();
      closed = true;
      writeFileSync(metaPath, `${JSON.stringify({ schemaVersion: 1, runId, ownerId, eventCount, filteredEventCount, redactions, serializationErrors, generatedAt: new Date().toISOString() }, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
      return descriptor();
    },
    descriptor,
  };

  function descriptor() {
    const content = readFileSync(path, 'utf8');
    const metadataContent = readFileSync(metaPath, 'utf8');
    return {
      status: closed ? 'closed' : 'open',
      path,
      metadataPath: metaPath,
      sha256: createHash('sha256').update(content, 'utf8').digest('hex'),
      metadataSha256: createHash('sha256').update(metadataContent, 'utf8').digest('hex'),
      bytes: Buffer.byteLength(content, 'utf8'),
      eventCount,
      filteredEventCount,
    };
  }

  return logger;
}

export function validateLiveAuditEventLogDescriptor(descriptor, { runId, ownerId } = {}) {
  if (!descriptor || typeof descriptor !== 'object' || Array.isArray(descriptor)) throw new Error('LIVE_AUDIT_EVENT_LOG_DESCRIPTOR_REQUIRED');
  const required = ['status', 'path', 'metadataPath', 'sha256', 'metadataSha256', 'bytes', 'eventCount', 'filteredEventCount'];
  if (Object.keys(descriptor).some((key) => !required.includes(key)) || required.some((key) => !(key in descriptor))) throw new Error('LIVE_AUDIT_EVENT_LOG_DESCRIPTOR_KEYS');
  if (descriptor.status !== 'closed' || typeof descriptor.path !== 'string' || !descriptor.path.startsWith('/') || typeof descriptor.metadataPath !== 'string' || !descriptor.metadataPath.startsWith('/')) throw new Error('LIVE_AUDIT_EVENT_LOG_DESCRIPTOR_PATH');
  for (const [name, value] of [['sha256', descriptor.sha256], ['metadataSha256', descriptor.metadataSha256]]) if (typeof value !== 'string' || !HASH_PATTERN.test(value)) throw new Error(`LIVE_AUDIT_EVENT_LOG_DESCRIPTOR_${name.toUpperCase()}`);
  for (const name of ['bytes', 'eventCount', 'filteredEventCount']) if (!Number.isSafeInteger(descriptor[name]) || descriptor[name] < 0) throw new Error(`LIVE_AUDIT_EVENT_LOG_DESCRIPTOR_${name.toUpperCase()}`);
  const metadata = JSON.parse(readFileSync(descriptor.metadataPath, 'utf8'));
  if (runId && metadata.runId !== runId) throw new Error('LIVE_AUDIT_EVENT_LOG_STALE_RUN');
  if (ownerId && metadata.ownerId !== ownerId) throw new Error('LIVE_AUDIT_EVENT_LOG_OWNER_MISMATCH');
  const content = readFileSync(descriptor.path, 'utf8');
  const metadataContent = readFileSync(descriptor.metadataPath, 'utf8');
  if (Buffer.byteLength(content, 'utf8') !== descriptor.bytes || createHash('sha256').update(content, 'utf8').digest('hex') !== descriptor.sha256 || createHash('sha256').update(metadataContent, 'utf8').digest('hex') !== descriptor.metadataSha256) throw new Error('LIVE_AUDIT_EVENT_LOG_DESCRIPTOR_DIGEST_MISMATCH');
  if (content.length > 0 && content.split('\n').filter(Boolean).some((line) => SENSITIVE_VALUE.test(line) || /"(?:prompt|content|context|transcript|question)"\s*:\s*"(?!\[REDACTED\])/i.test(line))) throw new Error('LIVE_AUDIT_EVENT_LOG_UNSAFE_CONTENT');
  return descriptor;
}

function sanitize(value, state, depth) {
  if (depth > MAX_DEPTH) { state.redactions += 1; return '[REDACTED_DEPTH]'; }
  if (typeof value === 'string') {
    if (SENSITIVE_VALUE.test(value)) { state.redactions += 1; return '[REDACTED]'; }
    return value.length > MAX_STRING_LENGTH ? `${value.slice(0, MAX_STRING_LENGTH)}…` : value;
  }
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.slice(0, MAX_ARRAY_ITEMS).map((item) => sanitize(item, state, depth + 1));
  return Object.fromEntries(Object.entries(value).slice(0, 64).map(([key, child]) => {
    if (SENSITIVE_KEY.test(key)) { state.redactions += 1; return [key, '[REDACTED]']; }
    return [key, sanitize(child, state, depth + 1)];
  }));
}

function safeFilePart(value) { return String(value).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120); }