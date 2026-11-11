import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { validateLiveAuditEventLogDescriptor } from './live_audit_event_log.js';

export const LIVE_AUDIT_EVIDENCE_SCHEMA_VERSION = 1;

const RECEIPT_KEYS = new Set([
  'schemaVersion',
  'runId',
  'ownerId',
  'evidenceKind',
  'status',
  'providerBacked',
  'providerId',
  'modelId',
  'sessionId',
  'fixtureNamespace',
  'teardown',
  'generatedAt',
  'eventLog',
]);
const LEDGER_KEYS = new Set(['schemaVersion', 'runId', 'receipts']);
const EVIDENCE_KINDS = new Set(['p8-javascript-live', 'p8-python-live', 'p9-requirement-author-live', 'p9-architecture-proposal-live', 'p9-test-planner-live']);
const STATUSES = new Set(['passed', 'blocked', 'failed']);
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/_-]{0,159}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/**
 * Build and validate the only receipt shape permitted in a live aggregate ledger.
 * Provider credentials, prompts, transcripts, response bodies, and arbitrary detail
 * fields are intentionally not representable by this allowlisted schema.
 */
export function createLiveAuditReceipt(input) {
  assertPlainObject(input, 'receipt');
  assertExactKeys(input, RECEIPT_KEYS, 'receipt');
  const receipt = {
    schemaVersion: input.schemaVersion,
    runId: input.runId,
    ownerId: input.ownerId,
    evidenceKind: input.evidenceKind,
    status: input.status,
    providerBacked: input.providerBacked,
    providerId: input.providerId ?? null,
    modelId: input.modelId ?? null,
    sessionId: input.sessionId ?? null,
    fixtureNamespace: input.fixtureNamespace ?? null,
    teardown: input.teardown,
    generatedAt: input.generatedAt,
    eventLog: input.eventLog ?? null,
  };
  validateReceipt(receipt);
  return Object.freeze(receipt);
}

/**
 * Append one validated receipt to a current-run ledger using an atomic replacement.
 * The ledger and its parent directory are private by default (0700/0600).
 */
export function appendLiveAuditReceipt(filePath, receiptInput) {
  const receipt = createLiveAuditReceipt(receiptInput);
  const ledger = readLedgerIfPresent(filePath, receipt.runId);
  if (ledger.receipts.some((existing) => existing.ownerId === receipt.ownerId)) {
    throw new Error(`LIVE_AUDIT_EVIDENCE_DUPLICATE_OWNER:${receipt.ownerId}`);
  }
  const next = {
    schemaVersion: LIVE_AUDIT_EVIDENCE_SCHEMA_VERSION,
    runId: receipt.runId,
    receipts: [...ledger.receipts, receipt],
  };
  validateLedger(next);
  mkdirSync(dirname(filePath), { recursive: true, mode: 0o700 });
  const temporaryPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(temporaryPath, `${JSON.stringify(next, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  renameSync(temporaryPath, filePath);
  return next;
}

/** Read and validate a ledger, binding it to the caller's current aggregate run. */
export function readLiveAuditLedger(filePath, expectedRunId) {
  if (!existsSync(filePath)) throw new Error('LIVE_AUDIT_EVIDENCE_LEDGER_MISSING');
  let parsed;
  try { parsed = JSON.parse(readFileSync(filePath, 'utf8')); } catch (error) { throw new Error(`LIVE_AUDIT_EVIDENCE_LEDGER_INVALID:${error.message}`); }
  validateLedger(parsed);
  if (expectedRunId !== undefined && parsed.runId !== expectedRunId) throw new Error('LIVE_AUDIT_EVIDENCE_STALE_RUN');
  return parsed;
}

/**
 * Require one passing, provider-backed, current-run receipt per requested owner.
 * Exact owner-set validation is the default. Aggregate gates that share one
 * current-run ledger may explicitly validate a required subset while still
 * rejecting missing, duplicate, malformed, stale, or non-passing receipts.
 */
export function validateCurrentLiveEvidence(filePath, { runId, requiredOwners, allowAdditionalOwners = false }) {
  if (!Array.isArray(requiredOwners) || requiredOwners.length === 0) throw new Error('LIVE_AUDIT_EVIDENCE_REQUIRED_OWNERS');
  const ledger = readLiveAuditLedger(filePath, runId);
  const required = new Set(requiredOwners);
  if (required.size !== requiredOwners.length) throw new Error('LIVE_AUDIT_EVIDENCE_DUPLICATE_REQUIRED_OWNER');
  if (!allowAdditionalOwners && ledger.receipts.length !== required.size) throw new Error('LIVE_AUDIT_EVIDENCE_OWNER_SET_MISMATCH');
  const receipts = allowAdditionalOwners ? ledger.receipts.filter((receipt) => required.has(receipt.ownerId)) : ledger.receipts;
  if (receipts.length !== required.size) throw new Error('LIVE_AUDIT_EVIDENCE_REQUIRED_OWNER_MISSING');
  for (const receipt of receipts) {
    if (!required.has(receipt.ownerId)) throw new Error(`LIVE_AUDIT_EVIDENCE_UNEXPECTED_OWNER:${receipt.ownerId}`);
    if (receipt.status !== 'passed' || receipt.providerBacked !== true) throw new Error(`LIVE_AUDIT_EVIDENCE_OWNER_NOT_PASSED:${receipt.ownerId}`);
  }
  return allowAdditionalOwners ? { ...ledger, receipts } : ledger;
}

function readLedgerIfPresent(filePath, expectedRunId) {
  if (!existsSync(filePath)) return { schemaVersion: LIVE_AUDIT_EVIDENCE_SCHEMA_VERSION, runId: expectedRunId, receipts: [] };
  return readLiveAuditLedger(filePath, expectedRunId);
}

function validateLedger(ledger) {
  assertPlainObject(ledger, 'ledger');
  assertExactKeys(ledger, LEDGER_KEYS, 'ledger');
  if (ledger.schemaVersion !== LIVE_AUDIT_EVIDENCE_SCHEMA_VERSION) throw new Error('LIVE_AUDIT_EVIDENCE_SCHEMA_VERSION');
  assertId(ledger.runId, 'ledger.runId');
  if (!Array.isArray(ledger.receipts)) throw new Error('LIVE_AUDIT_EVIDENCE_RECEIPTS_REQUIRED');
  const owners = new Set();
  for (const receipt of ledger.receipts) {
    validateReceipt(receipt);
    if (receipt.runId !== ledger.runId) throw new Error('LIVE_AUDIT_EVIDENCE_RECEIPT_RUN_MISMATCH');
    if (owners.has(receipt.ownerId)) throw new Error(`LIVE_AUDIT_EVIDENCE_DUPLICATE_OWNER:${receipt.ownerId}`);
    owners.add(receipt.ownerId);
  }
}

function validateReceipt(receipt) {
  if (receipt.schemaVersion !== LIVE_AUDIT_EVIDENCE_SCHEMA_VERSION) throw new Error('LIVE_AUDIT_EVIDENCE_SCHEMA_VERSION');
  assertId(receipt.runId, 'receipt.runId');
  assertId(receipt.ownerId, 'receipt.ownerId');
  if (!EVIDENCE_KINDS.has(receipt.evidenceKind)) throw new Error('LIVE_AUDIT_EVIDENCE_KIND');
  if (!STATUSES.has(receipt.status)) throw new Error('LIVE_AUDIT_EVIDENCE_STATUS');
  if (typeof receipt.providerBacked !== 'boolean') throw new Error('LIVE_AUDIT_EVIDENCE_PROVIDER_FLAG');
  for (const [name, value] of [['providerId', receipt.providerId], ['modelId', receipt.modelId], ['sessionId', receipt.sessionId], ['fixtureNamespace', receipt.fixtureNamespace]]) {
    if (value !== null) assertId(value, `receipt.${name}`);
  }
  if (receipt.status === 'passed' && (!receipt.providerBacked || !receipt.providerId || !receipt.modelId || !receipt.sessionId || (receipt.evidenceKind.startsWith('p8-') && !receipt.eventLog))) throw new Error('LIVE_AUDIT_EVIDENCE_PASS_REQUIRES_PROVIDER_SESSION_AND_EVENT_LOG');
  if (receipt.status !== 'passed' && receipt.providerBacked === true && (!receipt.providerId || !receipt.modelId)) throw new Error('LIVE_AUDIT_EVIDENCE_CONFIG_PROVENANCE_REQUIRED');
  validateTeardown(receipt.teardown);
  if (receipt.eventLog !== null) validateLiveAuditEventLogDescriptor(receipt.eventLog, { runId: receipt.runId, ownerId: receipt.ownerId });
  if (typeof receipt.generatedAt !== 'string' || !ISO_DATE_PATTERN.test(receipt.generatedAt)) throw new Error('LIVE_AUDIT_EVIDENCE_TIMESTAMP');
}

function validateTeardown(teardown) {
  assertPlainObject(teardown, 'receipt.teardown');
  assertExactKeys(teardown, new Set(['status', 'repositoryAbsent', 'telemetryAbsent', 'aggregateFixtureManagedByRunner']), 'receipt.teardown');
  if (teardown.status !== 'verified') throw new Error('LIVE_AUDIT_EVIDENCE_TEARDOWN_STATUS');
  for (const name of ['repositoryAbsent', 'telemetryAbsent', 'aggregateFixtureManagedByRunner']) if (teardown[name] !== true) throw new Error(`LIVE_AUDIT_EVIDENCE_TEARDOWN_${name.toUpperCase()}`);
}

function assertPlainObject(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`LIVE_AUDIT_EVIDENCE_${name.toUpperCase()}_OBJECT_REQUIRED`);
}

function assertExactKeys(value, allowed, name) {
  for (const key of Object.keys(value)) if (!allowed.has(key)) throw new Error(`LIVE_AUDIT_EVIDENCE_UNSAFE_FIELD:${name}.${key}`);
  for (const key of allowed) if (!(key in value)) throw new Error(`LIVE_AUDIT_EVIDENCE_MISSING_FIELD:${name}.${key}`);
}

function assertId(value, name) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) throw new Error(`LIVE_AUDIT_EVIDENCE_INVALID_ID:${name}`);
}