import { createHash } from 'node:crypto';

const LOGICAL_TYPE = 'planning-issue';
const EXTENSION = 'sdlc.planning-issue-lifecycle';
const STATES = new Set(['active', 'review-required', 'expired', 'resolved', 'rejected', 'superseded']);
const KINDS = new Set(['assumption', 'ambiguity', 'contradiction']);
const TRIGGERS = new Set(['policy-superseded', 'applicability-input-superseded', 'expires-at', 'explicit-review', 'policy-conflict', 'contradiction-rejected', 'superseded']);

export class PlanningIssueLifecycleError extends Error {
  constructor(reasonCode, message) { super(message); this.name = 'PlanningIssueLifecycleError'; this.code = `SDLC_PLANNING_ISSUE_LIFECYCLE_${reasonCode}`; this.reasonCode = reasonCode; }
}

export class PlanningIssueLifecycleService {
  constructor(records) { if (!records || typeof records.get !== 'function') throw new PlanningIssueLifecycleError('RECORDS_FACADE_REQUIRED', 'Planning-issue lifecycle requires the generic records façade.'); this.records = records; }

  async transition(input, { namespace, dryRun = false } = {}) {
    const normalized = normalize(input, namespace);
    const current = await this.records.get(normalized.logicalId, namespace).catch((error) => { if (error?.code === 'NOT_FOUND') return null; throw error; });
    if (!current || current.logicalType !== LOGICAL_TYPE) throw new PlanningIssueLifecycleError('NOT_FOUND', 'The planning-issue record was not found.');
    const currentKind = current.payload?.kind;
    if (!KINDS.has(currentKind)) throw new PlanningIssueLifecycleError('KIND_INVALID', 'The planning-issue kind is not supported by the evolved lifecycle.');
    const currentVersion = current.currentVersion ?? current.version;
    const extension = current.payload?.extensions?.[EXTENSION];
    const requestDigest = digest({ logicalId: normalized.logicalId, expectedVersion: normalized.expectedVersion, nextState: normalized.nextState, trigger: normalized.trigger, authority: normalized.authority, rationale: normalized.rationale, expiresAt: normalized.expiresAt });
    if (extension?.requests?.[normalized.sourceIdempotencyKey]) {
      if (extension.requests[normalized.sourceIdempotencyKey].requestDigest !== requestDigest) throw new PlanningIssueLifecycleError('IDEMPOTENCY_CONFLICT', 'The lifecycle source key was already used for different transition content.');
      return Object.freeze({ status: 'unchanged', persisted: true, replayed: true, record: ref(current), requestDigest });
    }
    if (normalized.expectedVersion !== currentVersion) throw new PlanningIssueLifecycleError('VERSION_CONFLICT', 'The planning-issue version is stale.');
    if (!allowedTransition(current.payload.state, normalized.nextState, normalized.trigger)) throw new PlanningIssueLifecycleError('TRANSITION_INVALID', `Cannot transition planning issue from '${current.payload.state}' to '${normalized.nextState}' for trigger '${normalized.trigger}'.`);
    const payload = structuredClone(current.payload);
    payload.state = normalized.nextState;
    if (normalized.expiresAt) payload.review = { ...(payload.review ?? {}), expiresAt: normalized.expiresAt, triggers: [...new Set([...(payload.review?.triggers ?? []), 'expires-at'])].sort() };
    payload.extensions = { ...(payload.extensions ?? {}), [EXTENSION]: { ...(extension ?? {}), predecessor: ref(current), requests: { ...(extension?.requests ?? {}), [normalized.sourceIdempotencyKey]: { requestDigest, trigger: normalized.trigger, authority: normalized.authority, rationale: normalized.rationale } } } };
    if (dryRun) return Object.freeze({ status: 'planned', persisted: false, predecessor: ref(current), payload, requestDigest });
    let successor;
    try { successor = await this.records.update(normalized.logicalId, { expectedVersion: normalized.expectedVersion, payload, changeReason: `planning issue ${normalized.nextState}` }, namespace); }
    catch (error) { if (error?.code === 'VERSION_CONFLICT') throw new PlanningIssueLifecycleError('VERSION_CONFLICT', 'The planning-issue version is stale.'); throw error; }
    return Object.freeze({ status: 'created', persisted: true, predecessor: ref(current), record: ref(successor, namespace), requestDigest });
  }
}

function normalize(input, namespace) { if (!input || typeof input !== 'object' || Array.isArray(input)) fail('INPUT_INVALID', 'Planning-issue transition input must be an object.'); if (!nonEmpty(input.logicalId) || !Number.isInteger(input.expectedVersion) || input.expectedVersion < 1 || !nonEmpty(input.sourceIdempotencyKey) || !STATES.has(input.nextState) || !TRIGGERS.has(input.trigger)) fail('INPUT_INVALID', 'Transition requires logicalId, expectedVersion, source key, bounded nextState, and trigger.'); if (input.authority?.kind === 'agent' || !input.authority || !nonEmpty(input.authority.kind) || !nonEmpty(input.authority.id)) fail('AUTHORITY_INVALID', 'Lifecycle authority must be an attributed non-agent actor.'); if (namespace && input.namespace && namespace !== input.namespace) fail('NAMESPACE_MISMATCH', 'The transition namespace does not match the selected namespace.'); return { logicalId: input.logicalId.trim(), expectedVersion: input.expectedVersion, sourceIdempotencyKey: input.sourceIdempotencyKey.trim(), nextState: input.nextState, trigger: input.trigger, authority: { kind: input.authority.kind, id: input.authority.id.trim() }, rationale: input.rationale?.trim() || '', expiresAt: input.expiresAt }; }
function allowedTransition(current, next, trigger) { if (!STATES.has(current)) return false; if (current === next) return trigger === 'explicit-review'; if (current === 'active') return ['review-required', 'expired', 'resolved', 'rejected', 'superseded'].includes(next); if (current === 'review-required') return ['active', 'expired', 'resolved', 'rejected', 'superseded'].includes(next); return false; }
function ref(record, namespace) { return { namespace: record.namespace ?? namespace, logicalId: record.logicalId, recordId: record.currentRecordId ?? record.recordId, version: record.currentVersion ?? record.version }; }
function digest(value) { return `sha256:${createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex')}`; }
function canonicalJson(value) { if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value); if (typeof value === 'number') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function fail(code, message) { throw new PlanningIssueLifecycleError(code, message); }