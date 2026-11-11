import { createHash } from 'node:crypto';

const EXTENSION = 'sdlc.planning-issue-assumption-lifecycle';
const LOGICAL_TYPE = 'planning-issue';
const KIND = 'assumption';
const REVIEW_TRIGGERS = new Set(['policy-superseded', 'applicability-input-superseded', 'expires-at', 'explicit-review']);
const STATES = new Set(['active', 'review-required', 'expired', 'resolved']);
const MATERIALITIES = new Set(['non-blocking', 'blocking']);

export class PlanningIssueAssumptionError extends Error {
  constructor(reasonCode, message, details = {}) {
    super(message);
    this.name = 'PlanningIssueAssumptionError';
    this.code = `SDLC_PLANNING_ISSUE_ASSUMPTION_${reasonCode}`;
    this.reasonCode = reasonCode;
    this.details = Object.freeze({ ...details });
  }
}

export class PlanningIssueAssumptionService {
  constructor(records) { this.records = records; }

  async create(input, { namespace } = {}) {
    validateCreateInput(input, namespace);
    const decision = input.applicabilityDecision;
    if (decision.outcome !== 'applied') throw new PlanningIssueAssumptionError('APPLICABILITY_BLOCKED', 'Only an applied low-risk default may be persisted as an assumption.');
    if (decision.policy.id !== input.policy.id || decision.policy.version !== input.policy.version || decision.policy.digest !== input.policy.digest) throw new PlanningIssueAssumptionError('POLICY_MISMATCH', 'Applicability policy provenance does not match the assumption policy.');
    const payload = buildPayload(input);
    const digest = `sha256:${sha256(canonicalJson(payload))}`;
    const prior = await findSource(this.records, namespace, input.sourceIdempotencyKey);
    if (prior) {
      if (prior.payload?.extensions?.[EXTENSION]?.requestDigest !== digest) throw new PlanningIssueAssumptionError('IDEMPOTENCY_CONFLICT', 'The source idempotency key was already used for different assumption content.');
      return Object.freeze({ status: 'unchanged', persisted: true, record: ref(prior), requestDigest: digest });
    }
    const created = await this.records.create({
      namespace, logicalType: LOGICAL_TYPE, recordKind: 'system', title: input.title ?? `Policy assumption: ${input.defaultId}`,
      summary: input.statement, payload: withLifecycleExtension(payload, { sourceIdempotencyKey: input.sourceIdempotencyKey, requestDigest: digest, appliedBy: input.appliedBy }),
    });
    return Object.freeze({ status: 'created', persisted: true, record: ref(created, namespace), requestDigest: digest });
  }

  async review(input, { namespace } = {}) {
    validateReviewInput(input, namespace);
    const current = await this.records.get(input.logicalId, namespace).catch((error) => { if (error?.code === 'NOT_FOUND') return null; throw error; });
    if (!current) throw new PlanningIssueAssumptionError('NOT_FOUND', 'The planning-issue assumption was not found.');
    if (current.logicalType !== LOGICAL_TYPE || current.payload?.kind !== KIND) throw new PlanningIssueAssumptionError('TYPE_INVALID', 'Assumption review requires a planning-issue assumption record.');
    const currentVersion = current.currentVersion ?? current.version;
    const expectedVersion = input.expectedVersion;
    const existingRequest = current.payload?.extensions?.[EXTENSION]?.reviewRequests?.[input.sourceIdempotencyKey];
    const requestDigest = `sha256:${sha256(canonicalJson({ logicalId: input.logicalId, nextState: input.nextState, trigger: input.trigger }))}`;
    if (existingRequest) {
      if (existingRequest.requestDigest !== requestDigest) throw new PlanningIssueAssumptionError('IDEMPOTENCY_CONFLICT', 'The review idempotency key was already used for different review content.');
      return Object.freeze({ status: 'unchanged', persisted: true, record: ref(current), requestDigest });
    }
    if (expectedVersion !== currentVersion) throw new PlanningIssueAssumptionError('VERSION_CONFLICT', 'The planning-issue assumption version is stale.');
    const currentState = current.payload.state;
    if (!['active', 'review-required'].includes(currentState)) throw new PlanningIssueAssumptionError('STATE_INVALID', 'Only active or review-required assumptions may create a review successor.');
    if (!REVIEW_TRIGGERS.has(input.trigger)) throw new PlanningIssueAssumptionError('TRIGGER_INVALID', 'The assumption review trigger is not supported.');
    if (!STATES.has(input.nextState) || input.nextState === 'active' && input.trigger !== 'explicit-review') throw new PlanningIssueAssumptionError('TRANSITION_INVALID', 'The requested assumption review successor state is not allowed.');
    const payload = structuredClone(current.payload);
    payload.state = input.nextState;
    payload.review = { ...payload.review, triggers: [...new Set([...(payload.review?.triggers ?? []), input.trigger])].sort(), ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}) };
    const requests = { ...(payload.extensions?.[EXTENSION]?.reviewRequests ?? {}), [input.sourceIdempotencyKey]: { requestDigest } };
    payload.extensions = { ...(payload.extensions ?? {}), [EXTENSION]: { ...(payload.extensions?.[EXTENSION] ?? {}), reviewRequests: requests, predecessor: ref(current) } };
    if (input.dryRun) return Object.freeze({ status: 'planned', persisted: false, predecessor: ref(current), payload });
    let updated;
    try { updated = await this.records.update(input.logicalId, { expectedVersion, payload, changeReason: `planning issue assumption ${input.nextState}` }, namespace); }
    catch (error) { if (error?.code === 'VERSION_CONFLICT') throw new PlanningIssueAssumptionError('VERSION_CONFLICT', 'The planning-issue assumption version is stale.'); throw error; }
    const successorRef = ref(updated, namespace);
    return Object.freeze({ status: 'created', persisted: true, predecessor: ref(current), record: successorRef, requestDigest });
  }
}

async function findSource(records, namespace, sourceIdempotencyKey) {
  if (typeof records.list !== 'function') throw new PlanningIssueAssumptionError('CONTEXT_INVALID', 'Assumption lifecycle requires the generic records.list façade for idempotency lookup.');
  const result = await records.list({ namespace, logicalType: LOGICAL_TYPE, limit: 1000 });
  return (result.records ?? result ?? []).find((record) => record.payload?.extensions?.[EXTENSION]?.sourceIdempotencyKey === sourceIdempotencyKey) ?? null;
}

function validateCreateInput(input, namespace) {
  if (!input || typeof input !== 'object' || !nonEmpty(namespace) || !nonEmpty(input.sourceIdempotencyKey) || !nonEmpty(input.statement) || !nonEmpty(input.defaultId)) throw new PlanningIssueAssumptionError('INPUT_INVALID', 'Assumption creation requires namespace, source idempotency key, statement, and defaultId.');
  if (!validRef(input.product) || !Array.isArray(input.sourceRefs) || !input.sourceRefs.every(validRef) || !Array.isArray(input.affectedRefs) || !input.affectedRefs.every(validRef)) throw new PlanningIssueAssumptionError('REF_INVALID', 'Assumption creation requires exact product, source, and affected references.');
  if (!MATERIALITIES.has(input.materiality) || !input.owner || !validActor(input.owner) || !validActor(input.appliedBy) || !['service', 'system'].includes(input.appliedBy.kind)) throw new PlanningIssueAssumptionError('AUTHORITY_INVALID', 'Only a deterministic service or system actor may materialize an assumption.');
  if (!input.policy || !nonEmpty(input.policy.id) || !nonEmpty(input.policy.version) || !/^sha256:[0-9a-f]{64}$/u.test(input.policy.digest)) throw new PlanningIssueAssumptionError('POLICY_INVALID', 'Assumption policy provenance is invalid.');
  if (!input.applicability || !Array.isArray(input.applicability.inputRefs) || !input.applicability.inputRefs.every(validRef) || input.applicability.result !== 'eligible-low-risk') throw new PlanningIssueAssumptionError('APPLICABILITY_INVALID', 'Assumption applicability must contain exact input refs and eligible-low-risk result.');
  if (!input.review || !Array.isArray(input.review.triggers) || input.review.triggers.length === 0 || !input.review.triggers.every((trigger) => REVIEW_TRIGGERS.has(trigger))) throw new PlanningIssueAssumptionError('REVIEW_INVALID', 'Assumption review triggers are invalid.');
}
function validateReviewInput(input, namespace) { if (!input || typeof input !== 'object' || !nonEmpty(namespace) || !nonEmpty(input.logicalId) || !Number.isInteger(input.expectedVersion) || input.expectedVersion < 1 || !nonEmpty(input.sourceIdempotencyKey) || !nonEmpty(input.trigger) || !nonEmpty(input.nextState)) throw new PlanningIssueAssumptionError('INPUT_INVALID', 'Assumption review requires namespace, logicalId, expectedVersion, source key, trigger, and nextState.'); }
function buildPayload(input) { return { kind: KIND, state: 'active', materiality: input.materiality, statement: input.statement, product: structuredClone(input.product), owner: structuredClone(input.owner), sourceRefs: structuredClone(input.sourceRefs), affectedRefs: structuredClone(input.affectedRefs), affectedGates: [...(input.affectedGates ?? [])].sort(), assumption: { origin: 'policy-default', defaultId: input.defaultId, appliedValue: structuredClone(input.appliedValue), appliedValueDigest: input.appliedValueDigest, policy: structuredClone(input.policy), applicability: structuredClone(input.applicability), appliedBy: structuredClone(input.appliedBy) }, review: structuredClone(input.review) }; }
function withLifecycleExtension(payload, lifecycle) { return { ...payload, extensions: { [EXTENSION]: structuredClone(lifecycle) } }; }
function ref(record, namespace) { return { namespace: record.namespace ?? namespace, logicalId: record.logicalId, recordId: record.currentRecordId ?? record.recordId, version: record.currentVersion ?? record.version }; }
function validRef(value) { return value && typeof value === 'object' && nonEmpty(value.namespace) && nonEmpty(value.logicalId) && nonEmpty(value.recordId) && Number.isInteger(value.version) && value.version > 0; }
function validActor(value) { return value && typeof value === 'object' && nonEmpty(value.kind) && nonEmpty(value.id); }
function nonEmpty(value) { return typeof value === 'string' && value.trim().length > 0; }
function sha256(value) { return createHash('sha256').update(value, 'utf8').digest('hex'); }
function canonicalJson(value) { if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value); if (typeof value === 'number') { if (!Number.isFinite(value)) throw new PlanningIssueAssumptionError('INPUT_INVALID', 'Assumption input contains a non-finite number.'); return JSON.stringify(value); } if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`; if (typeof value === 'object') return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`; throw new PlanningIssueAssumptionError('INPUT_INVALID', 'Assumption input must be JSON-compatible.'); }