import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';

import { previewPayload, redactSecrets } from '../activity_tracker.js';
import { shouldLogEvent } from '../session_runner.js';

const TERMINAL_STATUSES = new Set(['complete', 'partial', 'not-started', 'deterministic-bypass', 'logger-failed']);

function emptyUsage() {
  return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0 };
}

function sanitizeValue(value, state) {
  if (typeof value === 'string') {
    const sanitized = redactSecrets(value);
    if (sanitized !== value) state.redactions += 1;
    return sanitized;
  }
  if (Array.isArray(value)) return value.map((item) => sanitizeValue(item, state));
  if (value && typeof value === 'object') {
    const output = {};
    for (const [key, item] of Object.entries(value)) output[key] = sanitizeValue(item, state);
    return output;
  }
  return value;
}

function eventPayload(event) {
  return event?.payload?.event ?? event;
}

function eventSessionId(event) {
  return event?.payload?.sessionId ?? eventPayload(event)?.sessionId ?? null;
}

function usageFromEvent(event) {
  const inner = eventPayload(event);
  if (inner?.type !== 'usage') return null;
  return {
    input: inner.inputTokens ?? 0,
    output: inner.outputTokens ?? 0,
    cacheRead: inner.cacheReadTokens ?? 0,
    cacheWrite: inner.cacheWriteTokens ?? 0,
    costUsd: typeof inner.cost === 'number' ? inner.cost : 0,
  };
}

function safeEventForLog(event, state) {
  try {
    return sanitizeValue(event, state);
  } catch {
    state.serializationErrors += 1;
    return { type: 'event-serialization-error' };
  }
}

function assertRootContained(root, candidate, name) {
  const relative = candidate === root ? '' : candidate.startsWith(`${root}/`) ? candidate.slice(root.length + 1) : null;
  if (relative === null || relative.startsWith('../') || relative === '..') {
    throw new Error(`RoleEventLogger: ${name} must remain within the repository root.`);
  }
}

/**
 * Writes the filtered SDK conversation/event stream for one direct role.
 *
 * The JSONL envelope intentionally matches the retired step_iterator format:
 * { ts, event }. Token deltas and redundant wire chunks are omitted by the
 * shared legacy filter; complete content_end blocks, tool lifecycle events,
 * usage, errors, and session lifecycle events remain available.
 */
export class RoleEventLogger {
  constructor({ root, path, metadataPath, runId, role, stepId = null, packageId = null }) {
    this.root = resolve(root);
    this.path = resolve(path);
    this.metadataPath = resolve(metadataPath);
    assertRootContained(this.root, this.path, 'event path');
    assertRootContained(this.root, this.metadataPath, 'metadata path');
    this.runId = runId;
    this.role = role;
    this.stepId = stepId;
    this.packageId = packageId;
    this.eventCount = 0;
    this.filteredEventCount = 0;
    this.redactions = 0;
    this.serializationErrors = 0;
    this.sessionIds = new Set();
    this.usage = emptyUsage();
    this.firstEventAt = null;
    this.lastEventAt = null;
    this.status = 'not-started';
    this.unsubscribe = null;
    this.closed = false;
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, '', 'utf8');
  }

  attach(cline) {
    if (!cline?.subscribe) return;
    this.unsubscribe = cline.subscribe((event) => this.record(event));
  }

  record(event) {
    this.eventCount += 1;
    const sessionId = eventSessionId(event);
    if (sessionId) this.sessionIds.add(String(sessionId));
    const usage = usageFromEvent(event);
    if (usage) {
      for (const key of Object.keys(this.usage)) this.usage[key] += usage[key];
    }
    if (!shouldLogEvent(event)) return;
    const now = new Date().toISOString();
    this.firstEventAt ??= now;
    this.lastEventAt = now;
    const state = this;
    const safeEvent = safeEventForLog(event, state);
    try {
      appendFileSync(this.path, `${JSON.stringify({ ts: now, event: safeEvent })}\n`, 'utf8');
      this.filteredEventCount += 1;
    } catch {
      this.serializationErrors += 1;
    }
  }

  markDeterministicBypass() {
    this.status = 'deterministic-bypass';
  }

  close(status = this.status === 'not-started' ? 'complete' : this.status) {
    if (this.closed) return this.descriptor();
    this.closed = true;
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (!TERMINAL_STATUSES.has(status)) status = 'partial';
    this.status = status;
    const metadata = {
      schemaVersion: 1,
      runId: this.runId,
      role: this.role,
      ...(this.stepId ? { stepId: this.stepId } : {}),
      ...(this.packageId ? { packageId: this.packageId } : {}),
      path: this.path,
      status: this.status,
      eventCount: this.eventCount,
      filteredEventCount: this.filteredEventCount,
      firstEventAt: this.firstEventAt,
      lastEventAt: this.lastEventAt,
      sessionIds: [...this.sessionIds],
      usage: { ...this.usage },
      redactions: this.redactions,
      serializationErrors: this.serializationErrors,
      generatedAt: new Date().toISOString(),
    };
    mkdirSync(dirname(this.metadataPath), { recursive: true });
    const temporaryPath = `${this.metadataPath}.${process.pid}.${Date.now()}.tmp`;
    writeFileSync(temporaryPath, `${JSON.stringify(metadata, null, 2)}\n`, 'utf8');
    renameSync(temporaryPath, this.metadataPath);
    return this.descriptor();
  }

  descriptor() {
    const content = readFileSync(this.path, 'utf8');
    const metadata = this.closed && statSync(this.metadataPath, { throwIfNoEntry: false })
      ? JSON.parse(readFileSync(this.metadataPath, 'utf8'))
      : null;
    const metadataContent = metadata ? readFileSync(this.metadataPath, 'utf8') : null;
    return {
      path: this.path,
      utf8Bytes: Buffer.byteLength(content, 'utf8'),
      sha256: createHash('sha256').update(content, 'utf8').digest('hex'),
      ...(metadata ? {
        metadata: {
          path: this.metadataPath,
          utf8Bytes: Buffer.byteLength(metadataContent, 'utf8'),
          sha256: createHash('sha256').update(metadataContent, 'utf8').digest('hex'),
        },
        status: metadata.status,
        eventCount: metadata.eventCount,
        filteredEventCount: metadata.filteredEventCount,
      } : {}),
    };
  }
}

/** Creates a safe event logger path and metadata path under a role directory. */
export function roleEventLogPaths(roleDir, fileName = 'events.jsonl') {
  const path = resolve(roleDir, fileName);
  return { path, metadataPath: `${path}.meta.json` };
}

/** Safe preview helper retained for callers that need bounded event diagnostics. */
export function eventDiagnosticPreview(value, maxChars = 240) {
  return previewPayload(value, maxChars);
}