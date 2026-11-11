#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  appendLiveAuditReceipt,
  createLiveAuditReceipt,
  readLiveAuditLedger,
  validateCurrentLiveEvidence,
} from './live_audit_evidence.js';
import { createLiveAuditEventLog } from './live_audit_event_log.js';

const root = await mkdtemp(join(tmpdir(), 'vector-live-evidence-'));
const ledgerPath = join(root, 'private', 'evidence.json');
const runId = 'audit-live-test-001';
const teardown = { status: 'verified', repositoryAbsent: true, telemetryAbsent: true, aggregateFixtureManagedByRunner: true };
function eventLogFor(ownerId) {
  const eventLog = createLiveAuditEventLog({ runId, ownerId, eventPath: join(root, 'private', `${ownerId.replaceAll('.', '-')}.events.jsonl`), metadataPath: join(root, 'private', `${ownerId.replaceAll('.', '-')}.events.jsonl.meta.json`) });
  eventLog.record({ event: 'cline_sdk_tool_call', apiKey: 'secret', prompt: 'private prompt', operationId: 'tool.read', toolCalls: 1 });
  return eventLog.close();
}

function receipt(ownerId, evidenceKind, sessionId = `${ownerId}-session`) {
  return {
    schemaVersion: 1,
    runId,
    ownerId,
    evidenceKind,
    status: 'passed',
    providerBacked: true,
    providerId: 'test-provider',
    modelId: 'test/model',
    sessionId,
    fixtureNamespace: `${ownerId}-fixture`,
    teardown,
    generatedAt: '2026-09-24T00:00:00.000Z',
    eventLog: evidenceKind.startsWith('p8-') ? eventLogFor(ownerId) : null,
  };
}

try {
  const first = createLiveAuditReceipt(receipt('audit.phase8-real-agent-javascript', 'p8-javascript-live'));
  assert.equal(first.providerBacked, true);
  appendLiveAuditReceipt(ledgerPath, first);
  appendLiveAuditReceipt(ledgerPath, receipt('audit.phase8-real-agent-python', 'p8-python-live'));
  appendLiveAuditReceipt(ledgerPath, receipt('audit.phase9.requirement-author-live', 'p9-requirement-author-live'));

  const ledger = readLiveAuditLedger(ledgerPath, runId);
  assert.equal(ledger.receipts.length, 3);
  assert.equal(validateCurrentLiveEvidence(ledgerPath, { runId, requiredOwners: ledger.receipts.map((item) => item.ownerId) }).receipts.length, 3);
  assert.deepEqual(
    validateCurrentLiveEvidence(ledgerPath, {
      runId,
      requiredOwners: ['audit.phase8-real-agent-javascript', 'audit.phase8-real-agent-python'],
      allowAdditionalOwners: true,
    }).receipts.map((item) => item.ownerId),
    ['audit.phase8-real-agent-javascript', 'audit.phase8-real-agent-python'],
  );
  assert.throws(() => validateCurrentLiveEvidence(ledgerPath, { runId, requiredOwners: ['audit.phase8-real-agent-javascript'] }), /OWNER_SET_MISMATCH/);

  assert.throws(() => appendLiveAuditReceipt(ledgerPath, { ...ledger.receipts.find((item) => item.ownerId === 'audit.phase8-real-agent-python'), sessionId: 'duplicate-session' }), /DUPLICATE_OWNER/);
  assert.throws(() => readLiveAuditLedger(ledgerPath, 'audit-live-stale'), /STALE_RUN/);
  assert.throws(() => createLiveAuditReceipt({ ...receipt('audit.unsafe', 'p8-javascript-live'), prompt: 'must not be persisted' }), /UNSAFE_FIELD/);
  assert.throws(() => createLiveAuditReceipt({ ...receipt('audit.unsafe', 'p8-javascript-live'), sessionId: 'secret api key value' }), /INVALID_ID/);

  const persisted = await readFile(ledgerPath, 'utf8');
  assert.doesNotMatch(persisted, /prompt|transcript|api[_-]?key|password/i);
  console.log('Live audit evidence contract tests passed');
} finally {
  await rm(root, { recursive: true, force: true });
}